# Building blocks — Rayfin App patterns

Reusable **technical samples** distilled from this demo. Each one is a
self-contained pattern you can lift into another Microsoft Fabric App (Rayfin),
with the real code from this repo and inline file citations.

The demo is a multiplayer, Minecraft-like voxel game that runs as a **stateless**
Fabric App with the attached **Fabric SQL database as the only backend**. That
constraint is what makes these patterns broadly useful — they show how to do real
work (multiplayer, live analytics, AI agents) when all you have is a
schema-driven GraphQL data plane plus the surrounding Fabric workspace.

## Index

| # | Pattern | What you'll learn | Primary sources |
|---|---|---|---|
| 1 | [Authentication & tokens](auth.md) | The three principals and **which token is used for what** across all four flows | `services/bootstrap.ts`, `hooks/AuthContext.tsx` |
| 2 | [Data model & row-level security](data-model-and-rls.md) | Define tables as TypeScript entities; enforce per-user access with `@role` create-own | `rayfin/data/*.ts` |
| 3 | [DAX live queries](dax-live-queries.md) | Run DAX against a semantic model **as the signed-in user** from the browser | `services/fabricLive.ts` |
| 4 | [Data-agent relay](data-agent-relay.md) | Call Fabric **data agents** that have no browser SDK, via a DB-mediated relay | `services/fabricLive.ts`, `fabric/notebooks/showcase_refresh.py` |
| 5 | [Live snapshots](live-snapshots.md) | Precompute real Fabric results in a notebook; read them cheaply from the app | `rayfin/data/ShowcaseSnapshot.ts`, `services/fabricLive.ts` |
| 6 | [Multiplayer sync](multiplayer-sync.md) | Make "the database the multiplayer server" with cursor polling + presence | `services/RayfinGameSync.ts` |
| 7 | [Stateless world](stateless-world.md) | Store only deltas; regenerate everything else deterministically from a seed | `game/terrain.ts`, `rayfin/data/World.ts` |
| 8 | [Provisioning from code](provisioning-from-code.md) | Rebuild every Fabric item (lakehouse, model, agents, ontology) with one idempotent orchestrator | `fabric/provision-fabric.ps1`, `fabric/scripts/*`, `fabric/notebooks/*` |
| 9 | [Security posture](security-posture.md) | Avoid the browser control-plane token trap; where privilege actually lives | `auth.md`, `rayfin/data/*.ts` |

## How the patterns fit together

```mermaid
flowchart TD
    subgraph Browser["Browser (stateless React SPA)"]
        UI[Game UI]
    end
    subgraph Fabric["Fabric App backend"]
        GQL[Generated GraphQL API<br/>RLS via @role]
        SQL[(Fabric SQL DB<br/>the only backend)]
    end
    subgraph WS["Fabric workspace items"]
        SM[Semantic model<br/>Direct Lake]
        LH[(Medallion lakehouse)]
        DA[Data agents +<br/>ontology]
        NB[Notebooks<br/>relay + snapshots]
    end

    UI -->|"#2 entities · #6 sync · #1 auth"| GQL --> SQL
    UI -->|"#3 DAX as the user (portal-embedded)"| SM
    UI -->|"#4 agent request row"| GQL
    NB -->|"#4 poll + answer · #5 snapshots"| SQL
    NB --> DA
    SQL -. auto-mirror .-> LH --> SM
    NB -. "#8 provisioned from code" .- WS
```

## Conventions in these docs

- **Code is copied verbatim** from the repo at the time of writing; follow the
  file link for the current version.
- Each doc opens with a one-line **"use this when"**, then the mechanism, then the
  **gotchas** we actually hit.
- Fabric Apps (preview) limitations that shape a pattern are called out where they
  bite (see also the [main README](../../README.md#fabric-apps-preview-limitations--how-this-app-complies)).
