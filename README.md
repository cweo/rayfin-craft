# Rayfin Craft — a voxel sandbox that teaches Microsoft Fabric

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE.md)
[![Release](https://img.shields.io/badge/release-v0.0.2-blue)](https://github.com/cweo/rayfin-gaming-demo/releases)

A **multiplayer, Minecraft-like voxel sandbox** running entirely as a
**[Microsoft Fabric App (Rayfin)](https://learn.microsoft.com/en-us/fabric/apps/overview)** —
no game server, no VM, no container. The **attached Fabric SQL database is the
only backend**, and the database *is* the multiplayer server.

It ships two worlds:

- 🏝️ **Sandbox Island** — classic co-op free build (walk, dig, place, build together)
- 🎓 **Fabric Isle** — a gamified ~15-minute guided tour where the **geography IS the
  Fabric architecture diagram**: 7 quests across 8 islands teach shortcuts & mirroring,
  the Lakehouse medallion, Real-Time Intelligence, compute engines, SaaS databases,
  the consumption layer, data agents — and governance throughout


## Introduction

https://github.com/user-attachments/assets/792549b1-57e2-418d-8006-0d902118a0fc


## Why this exists

Three things people ask about Fabric Apps, demonstrated in one playable demo:

| Demo goal | How it's shown |
|---|---|
| **Fabric DB attached to a Fabric App** | Every placed block is a row. Open the app's child *SQL database* item in the Fabric portal and query `BlockEvent` live while someone builds. |
| **Fabric auth + per-user history** | Fabric SSO (Entra ID) signs players in; row-level security (`@role`) stamps and guards every row. The in-game "My history" panel reads back your own rows. |
| **Multiplayer without a server** | Clients append block events, heartbeat presence, and poll ~1 s cursor deltas. Stateless by design: terrain regenerates from a seed; only player actions persist. |

## Screenshots

| | |
|---|---|
| ![Lobby — world selection and leaderboard](docs/images/lobby.png) | ![SAP ingestion choice — mirroring vs zero-copy share](docs/images/sap-choice.png) |
| *Lobby: two curated worlds, XP + leaderboard* | *Decisions with real trade-offs: mirror SAP, or zero-copy share via SAP BDC Connect* |
| ![Station description card](docs/images/station-card.png) | ![Governance — sensitivity labels travel with the data](docs/images/governance.png) |
| *Every station explains the Fabric concept it represents* | *Purview labels applied at ingestion visibly inherit downstream* |

## Getting started

### 1. Play it locally (zero setup, no Fabric needed)

```bash
git clone https://github.com/cweo/rayfin-gaming-demo.git
cd rayfin-gaming-demo/rayfin-craft
npm install
npx vite build        # sandbox bundle (make sure no .env.local is present)
npx vite preview      # → open the printed URL
```

Click **Sign in with Microsoft** (a local mock in sandbox mode) and pick a world.
Open the same URL in a second browser window to see multiplayer — the sandbox
syncs tabs over a `BroadcastChannel` and persists to `localStorage`.

### 2. Deploy your own to Fabric

The whole stack is deploy-as-code — capacity, app, SQL DB, **and** the full
Living Isle backend (lakehouse, medallion notebooks, semantic model, data agents,
ontology). Exactly **two** steps stay manual because they're platform constraints
no API can remove:

1. A Fabric admin enables the **Fabric Apps (preview)** tenant setting (one-time).
2. After the first deploy, you paste the printed app URL into the redirect-URI
   allow-list and redeploy (a one-time chicken-and-egg — the URL only exists
   *after* deploy).

You need **Node.js 20+**, **PowerShell 7+**, the **Azure CLI**, and Fabric admin
rights. The **[release & redeploy runbook](RELEASE.md)** is the authoritative,
step-by-step path (first-time deploy, acceptance matrix, and scrap-and-rebuild
from scratch). The short version:

```bash
# 1. F8 capacity as code (Bicep + pause/resume/scale) — see infra/README.md
pwsh infra/deploy.ps1 -SubscriptionId <sub-id> -AdminUpn you@yourtenant.com
#    [Fabric admin] enable Fabric Apps (preview); create a workspace on the capacity

# 2. app backend + SQL schema + built frontend (prints the app URL)
cd rayfin-craft && npm install && npx rayfin up
#    paste that URL into rayfin.yml → allowedRedirectUris, then redeploy:
npx rayfin up

# 3. the Living Isle backend — one idempotent orchestrator
pwsh ../fabric/provision-fabric.ps1 -WorkspaceName <your-workspace>
#    rebuild so the client picks up the provisioned gold-model id
npx rayfin up
```

**Just want the voxel game** without the analytics backend? Stop after step 2.

Sign in with your Entra ID account and invite colleagues with
**Run and interact** permission on the item. While someone builds, open the app
item's *SQL database* in the Fabric portal:

```sql
SELECT TOP 20 * FROM BlockEvent ORDER BY createdAt DESC;
```

> 💰 **Cost note:** an F8 capacity bills ~$1.76/hour while running. Pause it
> when idle: `infra/capacity.ps1 -Action suspend -SubscriptionId <sub-id>`.

### 3. Take the tour

Enter **Fabric Isle** from the lobby and follow the quest tracker (top right).
Linear island unlock, XP, badges, a lobby leaderboard — and a concept card with
a Microsoft Learn link after every quest. Restart anytime with **↺ Restart tour**.

## Controls

Keyboard-first — works even where the browser blocks pointer lock (e.g. inside
the Fabric portal iframe):

| Action | Input |
|---|---|
| Move / jump / swim | `W A S D` / `Space` |
| Look | Arrow keys (or mouse-look after clicking the world, where allowed) |
| Dig / Place | `F` / `G` (or left/right click in mouse-look) |
| Interact with quest stations | `E` |
| Select block | `1–8` (sandbox) / `1–6` (Fabric Isle) or mouse wheel |
| Camera | `V` toggles first/third person |

## How it works

```text
Browser (Three.js voxel client, static hosting, ~900 KB)
   │  RayfinClient (typed GraphQL) + Fabric SSO session
   ▼
Fabric App backend
   ├── /auth          Entra SSO (users auto-provisioned)
   └── /api/graphql   CRUD on World / PlayerWorldState / BlockEvent / QuestProgress (RLS via @role)
         ▼
   SQL database in Fabric  ←  visible + queryable in the Fabric portal
```

- **Stateless world**: terrain is a pure function of `World.seed`; player
  changes are an append-only `BlockEvent` log replayed on load (which doubles
  as the per-user history)
- **Quests are code**: the island generator and quest manifest are
  deterministic TypeScript — no database seeding
- **No push channel on Fabric Apps** → ~1 s polling with cursor deltas and
  client-side interpolation; polling pauses in hidden tabs

Deep dives: [`rayfin-craft/README.md`](rayfin-craft/README.md) (architecture,
Fabric Apps preview limitations audit, project structure) and
[`infra/README.md`](infra/README.md) (capacity IaC).

## Repository layout

```text
├── rayfin-craft/   # The Fabric App: Three.js voxel client + Rayfin entities
├── fabric/         # Living Isle backend as code: provision/teardown orchestrators,
│                   #   notebooks, semantic model (TMDL), ontology/graph push scripts
├── infra/          # Azure IaC: F8 Fabric capacity (Bicep) + pause/resume/scale
├── docs/images/    # Screenshots used in this README
├── RELEASE.md      # Release & redeploy runbook (first-time + scrap-and-rebuild)
└── LICENSE.md      # MIT (clean-room reimplementation — see provenance note)
```

## License

[MIT](LICENSE.md). Game mechanics are a clean-room TypeScript reimplementation
inspired by [minetest_game](https://github.com/luanti-org/minetest_game); no
LGPL code is reused, and all textures are generated procedurally at runtime.
