# fabric/ — the Living Isle backend automation

Everything behind the in-game live screens is a REAL Fabric item in the
`rayfin-craft-demo` workspace, provisioned **from code** by one idempotent
orchestrator.

## One command

```powershell
az login                                   # workspace admin
./provision-fabric.ps1 -WorkspaceName rayfin-craft-demo
```

[`provision-fabric.ps1`](provision-fabric.ps1) is idempotent (get-or-create
everywhere), so it is both the first-time installer and the redeploy tool. Use
`-DiscoverOnly` for a read-only dry run (resolves the workspace + app SQL DB and
lists what already exists, creating nothing), and `-SkipRuns` to create items
without executing the notebooks.

Teardown for a from-scratch rebuild: [`teardown-fabric.ps1`](teardown-fabric.ps1)
(dry run by default; `-Execute` + typed confirmation to delete).

## Prerequisites (tenant admin, one-time — NOT doable with a workspace token)

The orchestrator uses a **workspace-admin user token**, which cannot flip
tenant/capacity settings. Do these once before the first run:

1. A **Fabric capacity (F2+, F8 used here)** assigned to the workspace — data
   agents require paid capacity. Manage/pause with
   [`../infra/capacity.ps1`](../infra/capacity.ps1).
2. Tenant preview toggles **ON**: *Fabric data agent* and *Ontology (preview)*.
3. The **Rayfin app deployed** (`cd ../rayfin-craft && npx rayfin up`) — the
   bronze shortcuts target the app SQL DB's OneLake replica, so the app (and its
   SQL DB) must exist first.

## What gets created

| Item | Type | How |
|---|---|---|
| `isle_lakehouse` | Lakehouse | REST `POST /items`; bronze = **shortcuts** to the app SQL DB's auto-mirrored OneLake replica |
| `medallion_coldpath` | Notebook | REST import of [`notebooks/medallion_coldpath.py`](notebooks/medallion_coldpath.py); scheduled every 30 min; builds `silver_block_events`, `gold_player_stats`, `gold_world_activity` |
| `isle_gold_model` | Semantic model | Direct Lake over gold + replica, deployed as TMDL via REST (`createItemWithDefinition`) |
| `gold-agent` / `ontology-agent` | DataAgent | REST `POST /items` (type `DataAgent`), then configured + published by [`notebooks/agents_setup.py`](notebooks/agents_setup.py) via `fabric-data-agent-sdk` (`add_datasource`, `select`, `update_configuration`, `publish`) |
| `isle_ontology` | Ontology | REST create + [`scripts/push-ontology.ps1`](scripts/push-ontology.ps1) pushes the full definition: Player/Guild/BuildSession/World entity types, **DataBindings to lakehouse tables**, and three relationships (`memberOf`, `performed`, `builtIn`) contextualized by lakehouse tables |
| companion GraphModel | GraphModel | [`scripts/push-graph.ps1`](scripts/push-graph.ps1) projects the ontology into the graph (nodeTypes/edgeTypes, DeltaTable dataSources, property mappings) and triggers `RefreshGraph` |
| `synthetic_seed` | Notebook | [`notebooks/synthetic_seed.py`](notebooks/synthetic_seed.py) seeds the business layer only the ontology models: `dim_guilds` (6 guilds), `dim_players_synthetic` (24 players), `fact_build_sessions` (~240 sessions: bridges, towers, farms…), `dim_players_all` (real + synthetic). This is what makes the in-game before/after agent demo *land*: "which guild built the most bridges?" is unanswerable from the flat gold tables but trivial through the ontology graph |
| `showcase_refresh` | Notebook | Writes REAL snapshots (mirror TOP 10, medallion counts, sample agent answers) into the game DB; optional relay loop answers free-text agent questions |
| `verify_agents` | Notebook | Post-deploy check: asserts each agent's datasource wiring (the classic "ontology not bound" bug) and runs one real question through both agents |

## Order of operations

`provision-fabric.ps1` performs all of the following in order (each step is
idempotent). Understanding it helps when debugging a partial run — but you
normally just run the one command above.

1. Resolve the workspace + discover the app SQL DB (bronze-shortcut target).
2. Create lakehouse + shortcuts, import + run `medallion_coldpath` (gold tables must exist first).
3. Import + run `synthetic_seed.py` — guilds, synthetic players, build sessions (the ontology's business layer).
4. Deploy the semantic model, `POST /datasets/{id}/refreshes` once (Direct Lake reframe).
5. Create both `DataAgent` items + the `Ontology` item via REST (the ontology's companion lakehouse + GraphModel are auto-provisioned).
6. `scripts/push-ontology.ps1` — entity types + data bindings + relationships.
7. `scripts/push-graph.ps1` — graph projection; **wait for `queryReadiness: "Full"`** on the graph model (this is the step people usually miss: bindings stored ≠ data ingested).
8. Import + run `agents_setup.py` — datasources, table selection, instructions, publish.
9. Import + run `verify_agents.py` — wiring assertions + end-to-end Q&A.
10. Import + run `showcase_refresh.py` (also imported with a 240-min schedule; set `RELAY_MINUTES > 0` for live free-text agent questions in-game).
11. Write `VITE_FABRIC_GOLD_MODEL_ID` into `../rayfin-craft/.env.production.local` so the app's LIVE screens bind to the new model — then rebuild the app (`npx rayfin up`).

## Gotchas we hit (so you don't)

- `%pip` magic **fails scheduled notebook runs** — use `subprocess pip` instead.
- The base image's `typing_extensions` shadows pip upgrades and breaks
  `openai`/`pydantic_core` — install to `/tmp/ext_pkgs` and prepend to `sys.path`.
- An ontology `updateDefinition` alone does NOT load data: the companion
  GraphModel needs its own definition + `RefreshGraph` job. Verify with
  `GET /graphModels/{id}` → `properties.queryReadiness === "Full"`.
- `NVARCHAR(MAX)`-style unique text columns fail schema apply on the game DB
  side; keep `max` bounds on unique fields.
