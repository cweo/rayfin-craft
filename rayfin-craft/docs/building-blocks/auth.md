# Authentication & tokens

How Rayfin Craft authenticates players, and **which token is used for what**.
Every claim here is grounded in the code that implements it — file references are
inline.

## TL;DR — three principals, four token flows

The app is **stateless**: there is no game server. Everything that needs
authorization is one of three *principals* talking to a Fabric surface:

| # | Principal | Who it is | Where it lives |
|---|---|---|---|
| 1 | **Player** | A Microsoft Entra ID user, signed in via Fabric SSO | The browser |
| 2 | **App** | The Rayfin App itself, identified by its *publishable key* | The browser (baked into the client) |
| 3 | **Owner / relay** | The workspace notebook's own Fabric identity | Fabric workspace jobs |

Those three drive **four** distinct token flows:

| Flow | Caller → target | Identity | Token audience / resource | Mechanism |
|---|---|---|---|---|
| **A. Data plane** | Browser → Rayfin GraphQL API | **Player** (+ app key) | Rayfin backend (user session bearer) | `RayfinClient`: `X-Publishable-Key` header + stored user session |
| **B. Live DAX** | Browser (portal-embedded) → semantic model | **Player** | `analysis.windows.net/powerbi/api` (Power BI) | `@microsoft/fabric-app-data*` postMessage proxy (`executeDax` only) |
| **C. Agent relay** | Notebook → Game SQL DB + data agents | **Owner** | `database.windows.net/` (DB); SDK-managed (agent) | `notebookutils.credentials.getToken` + `pyodbc`; `FabricOpenAI` |
| **D. Provisioning** | Scripts → Fabric control plane / OneLake | **Deployer** (`az login`) | `api.fabric.microsoft.com`, `storage.azure.com` | `az account get-access-token` |

> **The short version of "which token for what":**
> - **Sign in the player and authorize every game read/write** → *Player session
>   bearer + app publishable key* (Flow A, GraphQL, RLS-enforced).
> - **Query live analytics as that player** → *portal DAX proxy token*, audience
>   Power BI (Flow B).
> - **Run the AI data agents and write live snapshots** → *notebook owner token*,
>   audience `database.windows.net` for the DB; the agent SDK manages its own
>   (Flow C).
> - **Provision the Fabric items in the first place** → *deployer `az` token*,
>   audience `api.fabric.microsoft.com` / `storage.azure.com` (Flow D).

---

## Choosing the auth service (`bootstrap.ts`)

At startup, [`src/services/bootstrap.ts`](../../src/services/bootstrap.ts) reads
`VITE_*` env vars and picks one of two `IAuthService`
([`src/services/IAuthService.ts`](../../src/services/IAuthService.ts))
implementations by looking at the **API URL hostname**:

- **`localhost` / `127.0.0.1`** → [`MockAuthService`](../../src/services/MockAuthService.ts).
  Signs into the bundled local backend with a fixture email/password
  (`dev@contoso.com`), and falls back to a fully **offline dev identity** when no
  backend is reachable (the local sandbox needs no backend). `fabricAuthEnabled = false`.
  No Fabric/Entra tokens are ever involved.
- **anything else** → [`RayfinAuthService`](../../src/services/RayfinAuthService.ts).
  Wraps the Fabric brokered auth SDK (`@microsoft/rayfin-auth-provider-fabric`).
  Requires `VITE_FABRIC_WORKSPACE_ID`, `VITE_FABRIC_ITEM_ID`, and
  `VITE_FABRIC_PORTAL_URL`. `fabricAuthEnabled = true`.

The `RayfinClient` itself is created once in
[`src/services/rayfinClient.ts`](../../src/services/rayfinClient.ts) with
`baseUrl`, `publishableKey`, and `authStorage: true` (so the acquired user
session is persisted between reloads).

### Startup handshake (`AuthContext.tsx`)

[`src/hooks/AuthContext.tsx`](../../src/hooks/AuthContext.tsx) gates the whole app
behind an initial auth check. On mount it calls, in order:

1. `initEmbeddedAuth()` — the **silent, no-UI** Fabric iframe flow. Returns a
   user when the app is embedded in the Fabric portal; returns `null` otherwise
   (and always `null` in local-dev).
2. If that yields nothing, `getCurrentUser()` — restores a previously stored
   session.

`signIn()` (interactive, must run from a user gesture) is only used when neither
of the above produced a session. The provider exposes `{ user, loading,
isAuthenticated, fabricAuthEnabled, signIn, signOut }` via `useAuth()`.

```mermaid
sequenceDiagram
    participant U as Player (browser)
    participant App as AuthProvider
    participant SDK as rayfin-auth-provider-fabric
    participant Entra as Microsoft Entra ID / Fabric portal

    App->>SDK: initEmbeddedAuth()  (silent, iframe)
    alt Embedded in Fabric portal
        SDK->>Entra: brokered token (no UI)
        Entra-->>SDK: session (user + bearer)
        SDK-->>App: AuthUser
    else Standalone / no session
        SDK-->>App: null
        App->>SDK: getCurrentUser() (restore stored session)
        alt none stored
            U->>App: click "Sign in"
            App->>SDK: signIn()  (broker popup, user gesture)
            SDK->>Entra: interactive auth
            Entra-->>SDK: session
            SDK-->>App: AuthUser
        end
    end
    Note over App: renders once loading == false
```

---

## Flow A — Browser → Rayfin GraphQL data plane (the Player token)

This is the **only** backend the game writes to. Every gameplay row goes through
the Rayfin-generated GraphQL API via the typed `RayfinClient`.

**What authorizes the call:** two things travel together —

1. The **app publishable key** (`X-Publishable-Key`, from
   `VITE_RAYFIN_PUBLISHABLE_KEY`) — identifies *the app*.
2. The **player's session bearer** — acquired at sign-in (Flow above) and stored
   by the client (`authStorage: true`) — identifies *the user* (`claims.sub`).

**What it enforces:** row-level security declared on the entities with `@role`
decorators. The player's `claims.sub` is matched against the row's `user_id`:

- [`BlockEvent.ts`](../../rayfin/data/BlockEvent.ts): `read = authenticated`,
  `create` only where `claims.sub.eq(item.user_id)` → you can see the shared
  world, but can only append events **as yourself**.
- [`AgentExchange.ts`](../../rayfin/data/AgentExchange.ts): same create-own pattern —
  a player can only file agent questions under their own id.
- [`ShowcaseSnapshot.ts`](../../rayfin/data/ShowcaseSnapshot.ts): `read` only. Rows
  are produced at the database level by the notebook (Flow C), **never** through
  the app API.
- `Player` / `PlayerWorldState` / `QuestProgress`: read = all authenticated
  (leaderboard/presence), create/update = own rows only.

So the game history is genuinely "attached to the user": the append-only
`BlockEvent` log *is* the per-user history, and RLS makes it impossible to write
someone else's rows.

---

## Flow B — Browser → semantic model DAX (the Player, live analytics)

Used by the in-game **live screens** (mirror terminal, medallion dashboard) in
[`src/services/fabricLive.ts`](../../src/services/fabricLive.ts). It runs a real DAX
query against the `isle_gold_model` semantic model (Direct Lake over the
medallion lakehouse + the SQL DB's OneLake replica) **under the player's own
identity** — Fabric authorizes the *player*, not the app.

**How the token is obtained:** there is no explicit token in our code. When the
app is embedded in the Fabric portal, `getLiveClient()` builds:

```ts
const proxy = new EmbedFabricApiProxy(new SemanticModelMessageClient());
fabricClient = new FabricClient({ proxy, semanticModels: { gold: {…} } });
```

`SemanticModelMessageClient` (`@microsoft/fabric-app-data-embed-client`) does a
**postMessage handshake with the host portal frame**, which mints a token for the
signed-in user, audience `https://analysis.windows.net/powerbi/api`. The proxy
then forwards `executeDax` calls. This is why:

- It is **portal-embedded only.** `getLiveClient()` returns `null` when
  `isRunningInFabric()` is false — a standalone window has no parent frame to
  hand out the token.
- Only **DAX reads** are available (`executeDax`); there is no create/update path
  and no GraphQL/agent path over this channel.

**Graceful degradation.** `liveMode()` decides per-load:

| `liveMode()` | Condition | Analytics screens read from |
|---|---|---|
| `local` | `isLocalBackend()` (localhost) | canned sandbox samples |
| `live` | `isRunningInFabric()` | **DAX as the player** (Flow B) |
| `snapshot` | deployed but standalone window | notebook-written `ShowcaseSnapshot` rows (Flow C) |

Each live function tries DAX first and silently falls through to the snapshot,
so the screens always show *real* results — the provenance string tells the
player which identity produced them (e.g. *"LIVE — DAX … executed as YOU"* vs
*"REAL result from the workspace notebook"*).

---

## Flow C — Data agents via the relay (the Owner token)

**Why a relay exists:** Fabric **data agents have no browser-callable SDK and no
user-token path.** The browser cannot call them directly at all. So agent Q&A is
mediated through the database:

1. The game inserts an `AgentExchange` row with `status: 'pending'`, stamped with
   the **player's** `user_id`, via GraphQL (Flow A, RLS create-own) —
   `askAgentLive()` in [`fabricLive.ts`](../../src/services/fabricLive.ts).
2. The [`showcase_refresh`](../../../fabric/notebooks/showcase_refresh.py) notebook
   loop polls for pending rows over **T-SQL** (`pyodbc`), authenticating to the
   game SQL DB with a token it fetches for itself:
   ```python
   token = notebookutils.credentials.getToken("https://database.windows.net/")
   ```
   That token is the **notebook's own (owner) identity** — *not* the player's.
3. The notebook calls the real agent with
   `FabricOpenAI(artifact_name=agent_name)` (the assistants-style consumption
   API), again under the **owner** identity, and writes the answer + a heartbeat
   row back into the DB.
4. The game polls the same `AgentExchange` row until `status` is `done`/`error`.

Because step 3 runs as the owner, the UI is explicit about it: the provenance
label reads *"request by you, executed by the workspace relay"*, and
`relayAlive()` (a heartbeat check) disables the question chips until the relay is
actually running.

```mermaid
sequenceDiagram
    participant U as Player (browser)
    participant GQL as Rayfin GraphQL (Flow A)
    participant DB as Game SQL DB
    participant NB as showcase_refresh notebook (Owner)
    participant DA as Fabric data agent

    U->>GQL: create AgentExchange {status: pending, user_id: me}
    GQL->>DB: insert (RLS: create-own)
    loop every ~2.5s
        U->>GQL: poll AgentExchange status
    end
    NB->>DB: getToken(database.windows.net) + poll pending  (Owner identity)
    NB->>DA: FabricOpenAI(agent).ask(question)  (Owner identity)
    DA-->>NB: answer
    NB->>DB: update row {status: done, answer}
    U->>GQL: poll → done → render (labeled "executed by relay")
```

> **Snapshot fallback.** The same notebook also writes pre-computed **real**
> agent answers and medallion/mirror results into `ShowcaseSnapshot`. When the
> live paths aren't available, the screens replay those. `fetchAgentSamples()`
> and the `snapshot()` reader in `fabricLive.ts` cover this.

---

## Flow D — Provisioning scripts (the Deployer token)

The Fabric items behind the game (lakehouse, semantic model, ontology, graph,
agents) are created **from code, zero portal clicks**. Those scripts run as the
**deployer** (whoever ran `az login`) and acquire tokens explicitly:

- Control plane, e.g.
  [`push-ontology.ps1`](../../../fabric/scripts/push-ontology.ps1) /
  [`push-graph.ps1`](../../../fabric/scripts/push-graph.ps1):
  ```powershell
  az account get-access-token --resource https://api.fabric.microsoft.com
  ```
- OneLake / storage access uses the `https://storage.azure.com` audience.

These tokens never reach the browser and are unrelated to gameplay — they exist
only for build/deploy. See [`fabric/README.md`](../../../fabric/README.md) for the
full provisioning runbook.

---

## Frequently asked

**Q. Does the player's identity reach the data agents?**
No. The player identity is *recorded* on the `AgentExchange` request, but the
agent itself executes under the **owner** (notebook) identity via the relay,
because there is no browser/user-token path to agents. The UI labels this.

**Q. Does the player's identity reach the semantic model?**
Yes — but only when the app is **embedded in the Fabric portal** (Flow B). DAX
runs as the player, audience Power BI. In a standalone window this degrades to
owner-produced snapshots (Flow C).

**Q. What stops a player from writing another player's history?**
Row-level security. Every write entity uses `@role('authenticated', 'create',
{ policy: (claims, item) => claims.sub.eq(item.user_id) })`, so the backend
rejects any insert whose `user_id` ≠ the caller's `claims.sub`.

**Q. What's the publishable key for — isn't that a secret?**
No. The publishable key identifies the *app* to the Rayfin data plane; it is
meant to ship in the client. Authorization of *data* still requires the player's
signed-in session and is enforced by RLS. It is not a bearer token and grants no
data access on its own.

**Q. How does local dev avoid Fabric entirely?**
`bootstrap.ts` selects `MockAuthService` for a `localhost` API URL. It signs in
with a fixture account (or an offline identity if no backend is up), and
`initEmbeddedAuth()` always returns `null`, so none of Flows B–D are exercised.
