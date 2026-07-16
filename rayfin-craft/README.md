# Rayfin Craft

A **multiplayer Minecraft-like voxel sandbox** running as a **Microsoft Fabric App (Rayfin)** —
a clean-room TypeScript port of the core loop of
[minetest_game](https://github.com/luanti-org/minetest_game) (walk, dig, place, co-build),
plus **Fabric Isle**: a gamified guided tour that teaches new users the value of
Microsoft Fabric.

The app is **standalone and stateless**: there is no game server. The attached
**Fabric SQL database is the only backend**, reached through the GraphQL API that
Rayfin generates from the TypeScript entities in `rayfin/data/`.

## Worlds

The lobby offers two curated worlds:

| World | Kind | What it is |
|---|---|---|
| **Sandbox Island** | sandbox | Free build — the classic co-op voxel sandbox |
| **Fabric Isle** | learning | A ~15-minute linear quest tour (7 quests, 825 XP) where the geography IS the Fabric architecture diagram |

### Fabric Isle — learn Fabric by playing

Eight islands around the central **OneLake**, 7 quests / 825 XP (linear
unlock, badges, lobby leaderboard, and a concept card with a Microsoft Learn
link after each quest). Every station shows a description card when
activated, and a Purview **sensitivity label** applied at ingestion visibly
inherits downstream across the whole tour:

1. **Welcome Plaza** — spawn + orientation.
2. **Mirror Bay — shortcuts, mirroring, and a real choice.** Unreachable
   source islets (SAP, Azure SQL Database, Amazon S3) across the water.
   The S3 obelisk creates a zero-copy **shortcut** (instant ghost hologram),
   the SQL DB obelisk **mirrors** (replica fills layer by layer), and SAP
   asks you to choose: classic mirroring vs **zero-copy share** (SAP BDC
   Connect, Delta Sharing). A **Purview labeling post** stamps the data
   Confidential at the door.
3. **Cold Path Isle — the Lakehouse medallion.** Lay the pipeline, watch
   scheduled batches land raw on bronze, refine silver and gold by hand,
   then define **OneLake security** on the result (the layered RBAC model).
4. **Hot Path Isle — Real-Time Intelligence.** Open the stream at the
   **Eventstream** pillar (IoT → Eventstream → **Eventhouse**) and inspect
   the Eventhouse's own medallion — bronze/silver/gold refined
   *automatically* by update policies. Batch clusters vs continuous packet
   trickle, side by side: hot vs cold is latency, never skipped quality.
5. **Engine Forge — compute engines.** Spark, SQL and KQL forges all fed by
   one shared hopper: many engines, one copy of data, one security model.
6. **The Vault — SaaS databases.** Fill the rigid SQL shelf grid (this very
   game runs on a Fabric SQL database), then meet **Cosmos DB**'s
   free-floating documents — provisioned in seconds, HA/autoscale built in,
   zero-ETL mirroring into OneLake.
7. **Intelligence Isle — the consumption layer.** Semantic model (with RLS),
   SQL analytics endpoint, custom GraphQL/REST endpoints (what this game
   uses), and a live dashboard lit by the hot path.
8. **Agent Observatory — data agents & ontologies.** Query the agent
   directly (it runs under *your* identity — governance applies to AI), then
   teach it business language by wiring the ontology pedestal.

Quest definitions and the island generator are **deterministic code** — no
database seeding. Only players' actions (`BlockEvent`), per-world state
(`PlayerWorldState`: pose, presence, XP) and `QuestProgress` rows persist.

## What it demonstrates

| Demo goal | How |
|---|---|
| **Fabric DB attached to the Fabric App** | World deltas (`BlockEvent`), presence (`Player`), and world metadata (`World`) are tables generated from TypeScript decorators. Open the app's child *SQL database* item in the Fabric portal and query `BlockEvent` live while someone builds. |
| **Fabric auth + per-user game history** | Fabric SSO (Microsoft Entra ID) signs players in; every event row is stamped with `claims.sub` and guarded by `@role` row-level security. The in-game "My history" panel reads back your own rows. **See [docs/building-blocks/auth.md](docs/building-blocks/auth.md) for the full auth model — the three principals and which token is used for what.** |
| **Multiplayer** | DB-mediated sync: clients append block events and heartbeat their position, and poll for changes every second. *The database is the multiplayer server.* |

## How the world stays stateless

Base terrain is regenerated **deterministically from `World.seed`** on every
client (value-noise heightmap + trees). Only player-made changes are stored, as
an append-only `BlockEvent` log — which doubles as the per-user game history.

```text
Browser (Three.js voxel client, static hosting)
   │ RayfinClient (typed GraphQL) + Fabric SSO session
   ▼
Fabric App backend  https://<app>-app.rayfin.windows.net
   ├── /auth          Entra SSO (users auto-provisioned)
   └── /api/graphql   CRUD on World / Player / BlockEvent (RLS via @role)
         ▼
   SQL database in Fabric   ← visible + queryable in the Fabric portal
```

## Getting started

### Local sandbox (zero setup)

```bash
npm install
npx vite build     # sandbox bundle (ensure no .env.local is present)
npx vite preview
```

Open two browser windows on the printed URL and sign in — no backend needed.
The sandbox syncs the two windows over a `BroadcastChannel` and persists the
world to `localStorage`, so you can demo "multiplayer" on one machine.

### Full local stack (Docker)

```bash
npm run dev          # starts the bundled local backend + Vite
npm run rayfin:db    # apply schema (first run)
```

### Deploy to Fabric

Prerequisites: a workspace backed by **Fabric capacity** (deploy one with
[`../infra/`](../infra/README.md) — F8 Bicep template), the **Fabric Apps
(preview)** tenant setting enabled, and a
[supported region](https://learn.microsoft.com/en-us/fabric/admin/region-availability).

```bash
npm ci                              # install deps (provides the local 'rayfin' CLI)
npx rayfin up -w rayfin-craft-demo  # deploys backend, schema, and the built frontend
```

Then open the printed App URL, sign in with your Microsoft Entra ID account,
and invite a colleague with **Run and interact** permission on the item.

Demo tip: while building, open the Fabric app item → *SQL database* child item
→ query editor:

```sql
SELECT TOP 20 * FROM BlockEvent ORDER BY createdAt DESC;
```

## Controls

Keyboard-first (works even where the browser blocks pointer lock, e.g. inside
the Fabric portal iframe):

| Action | Input |
|---|---|
| Move / jump | `W A S D` / `Space` |
| Look | Arrow keys (or mouse-look after clicking the world, where allowed) |
| Dig | `F` (or left click in mouse-look) |
| Place | `G` (or right click in mouse-look) |
| Interact (quests) | `E` |
| Select block | `1–8` (sandbox) / `1–6` (Fabric Isle) or mouse wheel |
| Camera | `V` toggles first/third person |

## Project structure

```text
├── rayfin/
│   ├── rayfin.yml             # Fabric service configuration
│   └── data/
│       ├── World.ts           # World metadata (seed) — terrain is derived
│       ├── BlockEvent.ts      # Append-only world deltas = per-user history
│       ├── Player.ts          # Presence heartbeat (RLS: update own row only)
│       └── schema.ts          # Schema export consumed by the typed client
├── src/
│   ├── game/                  # Framework-free voxel engine (Three.js)
│   │   ├── noise.ts           #   deterministic value noise / fBm
│   │   ├── terrain.ts         #   seeded heightmap, trees, spawn
│   │   ├── blocks.ts          #   block registry
│   │   ├── atlas.ts           #   procedural 16×16 texture atlas (no assets)
│   │   ├── world.ts           #   chunked voxel store + dirty tracking
│   │   ├── mesher.ts          #   culled-face chunk mesher
│   │   ├── raycast.ts         #   voxel DDA raycast (dig/place targeting)
│   │   ├── physics.ts         #   AABB walk/jump/collide
│   │   └── engine.ts          #   renderer, input, remote avatars
│   ├── pages/GamePage.tsx     # HUD: hotbar, players online, history panel
│   └── services/
│       ├── gameSync.ts        # Sync contract (world deltas + presence)
│       ├── RayfinGameSync.ts  # Production: Fabric DB via GraphQL polling
│       ├── LocalGameSync.ts   # Sandbox: BroadcastChannel + localStorage
│       └── …                  # Auth bootstrap (template)
└── …
```

## Fabric Apps (preview) limitations — how this app complies

Audited against the [Fabric Apps FAQ](https://learn.microsoft.com/en-us/fabric/apps/faq) (2026-07-15):

| Limitation | Impact here |
|---|---|
| No `count()` on the fluent client; `totalCount` not populated | History stats are counted client-side by paging the caller's own rows (bounded) |
| No GraphQL subscriptions / realtime push | By design: ~1 s cursor polling + interpolation; pauses when the tab is hidden |
| No raw SQL from the app | All access via generated GraphQL; the portal query editor (read-only) is used for the demo only |
| Single UUID PK named `id`; no composite keys | Block positions are event-log rows, not composite-keyed cells |
| No many-to-many relationships | Not used (no relationships needed) |
| No custom auth providers; Entra SSO only after deploy; email/password local-only | `bootstrap.ts` picks `RayfinAuthService` (SSO) vs `MockAuthService` (local) by backend hostname |
| Auth must be enabled to deploy | `rayfin.yml` has `services.auth.enabled: true` + `fabric.enabled: true` |
| Can't attach an existing database; schema owned by code | Schema lives in `rayfin/data/`; never edit the DB in the portal |
| No built-in multi-environment management | Use separate workspaces + `rayfin up` per environment; roll back via `git checkout` + redeploy |
| Performance bound by capacity (CU) | ~3 light requests/s per player; see [`../infra/`](../infra/README.md) for F8 sizing + pause/scale controls |
| Not suited to complex multi-step transactions | Game writes are single-row inserts/updates; last-writer-wins is acceptable for a sandbox |

## Azure capacity

The app needs a workspace backed by Fabric capacity in a **Fabric Apps
(preview) region**. IaC for an **F8** capacity (Bicep + deploy/pause/scale
scripts and cost table) lives in [`../infra/`](../infra/README.md).

## Notes

- **Realtime:** Fabric Apps exposes GraphQL queries/mutations only (no
  subscriptions), so multiplayer uses ~1 s polling with cursor-based deltas
  and client-side interpolation. Polling pauses when the tab is hidden to
  save capacity units.
- **Licensing:** [MIT](../LICENSE.md). Game mechanics are ported clean-room
  from minetest_game (LGPL code not reused); all textures are generated
  procedurally at runtime (no CC BY-SA media shipped).
