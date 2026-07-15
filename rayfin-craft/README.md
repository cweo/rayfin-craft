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
| **Fabric Isle** | learning | A ~15-minute linear quest tour where the geography IS the Fabric architecture diagram |

### Fabric Isle — learn Fabric by playing

Five islands around the central **OneLake** (linear unlock, XP + badges +
lobby leaderboard, concept card with a Microsoft Learn link after each quest):

1. **Mirror Bay — shortcuts & mirroring.** Unreachable source islets (SAP,
   Azure SQL Database, Amazon S3) across the water; activating the obelisks
   materializes translucent **ghost holograms** — instantly for the shortcut,
   layer-by-layer for the mirrors. HUD: *"Data copied: 0 blocks — metadata
   only."* Zero-copy, visualized.
2. **Ingest Docks — pipelines.** Lay pipe blocks along the marked trench;
   Data Factory moves the crates.
3. **Engine Forge — compute engines.** Spark, SQL and KQL forges all fed by
   one shared hopper: many engines, one copy of data.
4. **The Vault — databases.** Fill the shelf grid with gold — and learn that
   this very game runs on a Fabric SQL database.
5. **Agent Observatory — data agents & ontologies.** Query the agent
   directly, then teach it business language by wiring the ontology pedestal.

Quest definitions and the island generator are **deterministic code** — no
database seeding. Only players' actions (`BlockEvent`), per-world state
(`PlayerWorldState`: pose, presence, XP) and `QuestProgress` rows persist.

## What it demonstrates

| Demo goal | How |
|---|---|
| **Fabric DB attached to the Fabric App** | World deltas (`BlockEvent`), presence (`Player`), and world metadata (`World`) are tables generated from TypeScript decorators. Open the app's child *SQL database* item in the Fabric portal and query `BlockEvent` live while someone builds. |
| **Fabric auth + per-user game history** | Fabric SSO (Microsoft Entra ID) signs players in; every event row is stamped with `claims.sub` and guarded by `@role` row-level security. The in-game "My history" panel reads back your own rows. |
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
npm run build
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
npx rayfin up        # deploys backend, schema, and the built frontend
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
| Select block | `1–8` or mouse wheel |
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
- **Licensing:** game mechanics are ported clean-room from minetest_game
  (LGPL code not reused); all textures are generated procedurally at runtime
  (no CC BY-SA media shipped).
