# Security posture — avoiding the browser control-plane token trap

> **Use this when** you build a Rayfin/Fabric app and want to be sure you are
> **not** shipping a Fabric *control-plane* token to the browser — the most
> common and most dangerous Rayfin auth mistake. This doc is both the reusable
> pattern and the point-in-time security review for Rayfin Craft.

## The anti-pattern (what NOT to do)

A widely shared community walkthrough
([blog.nebloc.com/posts/rayfin_api](https://blog.nebloc.com/posts/rayfin_api/))
gets a Rayfin app talking to Fabric by having **the browser** acquire a Fabric
**control-plane** token — `@azure/msal-browser`, audience
`https://api.fabric.microsoft.com`, scopes like `Item.ReadWrite.All` /
`Item.Execute.All` — and caching it in `localStorage`.

Why that is dangerous:

- A control-plane token can **create, modify, delete, and execute arbitrary
  Fabric items** the user can reach — far beyond "read my game data".
- In the browser it is **exfiltratable**: any XSS, malicious dependency, or
  browser extension can read `localStorage` and replay the token.
- Its blast radius is the **user's whole Fabric tenant footprint**, not one app.

It works in a demo, but it hands a broad, long-lived, tenant-wide credential to
the least trusted tier. Treat it as a red flag in any review.

## What Rayfin Craft does instead

The browser never holds a Fabric control-plane token. It holds only two
narrowly-scoped, data-plane credentials, and everything privileged happens
server-side. The four flows are specified in [auth.md](auth.md); this is the
security-relevant summary:

| In the browser? | Credential | Audience / scope | Blast radius |
|---|---|---|---|
| ✅ yes | Rayfin **player session bearer** + **publishable key** | Rayfin data plane only | RLS-gated to the caller's own rows |
| ✅ yes (portal only) | **DAX proxy token** via portal `postMessage` | `analysis.windows.net/powerbi/api`, **read-only** `executeDax` | one semantic model, read-only, as the player |
| ❌ no | notebook **owner token** | `database.windows.net` / agent SDK | server-side (workspace job) |
| ❌ no | deployer **`az` token** | `api.fabric.microsoft.com`, `storage.azure.com` | build/deploy only, never shipped |

The control-plane token (the dangerous one) exists **only** in Flow D —
provisioning scripts run by a human with `az login` — and never touches the
client. This is strictly more conservative than the blog.

## Evidence (grep the source yourself)

These are the checks a reviewer should run; all currently pass:

```bash
# 1. No control-plane audience, no browser MSAL, no broad Item scopes in the client:
rg -n "api\.fabric\.microsoft\.com|msal-browser|Item\.(ReadWrite|Execute)|acquireToken" rayfin-craft/src
#   -> no matches

# 2. @azure/msal-browser is NOT a direct dependency (only a build-time transitive
#    of @microsoft/rayfin-auth-provider-fabric; no control-plane code path uses it):
node -e "console.log(!!require('./rayfin-craft/package.json').dependencies['@azure/msal-browser'])"
#   -> false
```

The only Fabric SDKs the client depends on are the **data-embed** proxy family
(`@microsoft/fabric-app-data*`) and the **brokered auth provider**
(`@microsoft/rayfin-auth-provider-fabric`) — none of which expose a
control-plane token to app code.

## The three defenses that make this safe

1. **Row-level security is the real authority.** Every write entity carries a
   `@role('authenticated', 'create'|'update', { policy: (claims,item) =>
   claims.sub.eq(item.user_id) })` decorator, so the backend rejects any insert
   or update whose `user_id` ≠ the caller's `claims.sub`
   ([BlockEvent.ts](../../rayfin/data/BlockEvent.ts),
   [AgentExchange.ts](../../rayfin/data/AgentExchange.ts),
   [ShowcaseSnapshot.ts](../../rayfin/data/ShowcaseSnapshot.ts) is read-only from
   the app). See [data-model-and-rls.md](data-model-and-rls.md). A stolen
   publishable key or session still can't forge another player's history.

2. **The publishable key is not a secret.** It identifies the *app*, is meant to
   ship in the client, is not a bearer token, and grants no data access on its
   own — authorization always additionally requires the player's signed-in
   session + RLS (auth.md FAQ).

3. **Privilege lives server-side.** Data-agent and DB-write work runs in a
   workspace notebook under the **owner** identity (the relay, Flow C), reached
   only indirectly: the player writes an RLS-gated `AgentExchange` request row,
   the notebook polls and answers. No agent or DB-admin token is ever handed to
   the browser. See [data-agent-relay.md](data-agent-relay.md).

## Residual risks & recommendations

From the review (accepted as low-risk for a demo; listed for honesty):

- **Relay prompt-injection (LOW).** Free-text agent questions execute under the
  owner identity, so a crafted question is a bounded prompt-injection vector.
  Mitigations already in place: data agents are read-only over curated gold /
  ontology, and RLS still applies to the agent. Keep agent instructions
  defensive; don't grant the relay write scopes.
- **`password.enabled: true` in `rayfin.yml`.** Convenient for local dev; for a
  public deployment prefer Fabric SSO only (disable password auth) and set a
  real `allowedRedirectUris` (currently a `YOUR-APP-URL` placeholder).
- **Unpinned `-U` pip installs in notebooks.** Reproducibility/supply-chain
  nit — pin versions for a hardened deploy.
- **Before going public, scrub git history** of any previously committed app
  URL (`git gc --prune=now` after the URL-removal commit; verify with
  `git log -p -S '<old-url>'`).

## See also

- [auth.md](auth.md) — the full four-flow token model this review is grounded in.
- [data-model-and-rls.md](data-model-and-rls.md) — the RLS policies that are the
  real authorization boundary.
- [data-agent-relay.md](data-agent-relay.md) — why agent access is server-side.
