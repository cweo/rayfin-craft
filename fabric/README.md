# fabric/ — the Living Isle backend automation

Everything behind the in-game live screens is a REAL Fabric item in the
`rayfin-craft-demo` workspace, provisioned **entirely from code** — zero
portal clicks.

## What gets created

| Item | Type | How |
|---|---|---|
| `isle_lakehouse` | Lakehouse | REST `POST /items`; bronze = **shortcuts** to the app SQL DB's auto-mirrored OneLake replica |
| `medallion_coldpath` | Notebook | REST import of [`notebooks/medallion_coldpath.py`](notebooks/medallion_coldpath.py); scheduled every 30 min; builds `silver_block_events`, `gold_player_stats`, `gold_world_activity` |
| `isle_gold_model` | Semantic model | Direct Lake over gold + replica, deployed as TMDL via REST (`createItemWithDefinition`) |
| `gold-agent` / `ontology-agent` | DataAgent | REST `POST /items` (type `DataAgent`), then configured + published by [`notebooks/agents_setup.py`](notebooks/agents_setup.py) via `fabric-data-agent-sdk` (`add_datasource`, `select`, `update_configuration`, `publish`) |
| `isle_ontology` | Ontology | REST create + [`scripts/push-ontology.ps1`](scripts/push-ontology.ps1) pushes the full definition: Player/World entity types, **DataBindings to lakehouse tables**, and a `builtIn` relationship contextualized by `silver_block_events` |
| companion GraphModel | GraphModel | [`scripts/push-graph.ps1`](scripts/push-graph.ps1) projects the ontology into the graph (nodeTypes/edgeTypes, DeltaTable dataSources, property mappings) and triggers `RefreshGraph` |
| `showcase_refresh` | Notebook | Writes REAL snapshots (mirror TOP 10, medallion counts, sample agent answers) into the game DB; optional relay loop answers free-text agent questions |
| `verify_agents` | Notebook | Post-deploy check: asserts each agent's datasource wiring (the classic "ontology not bound" bug) and runs one real question through both agents |

## Order of operations

1. `az login` (workspace admin) — everything uses user tokens.
2. Create lakehouse + shortcuts, import + run `medallion_coldpath` (gold tables must exist first).
3. Deploy the semantic model, `POST /datasets/{id}/refreshes` once (Direct Lake reframe).
4. Create both `DataAgent` items + the `Ontology` item via REST.
5. `scripts/push-ontology.ps1` — entity types + data bindings + relationship.
6. `scripts/push-graph.ps1` — graph projection; **wait for `queryReadiness: "Full"`** on the graph model (this is the step people usually miss: bindings stored ≠ data ingested).
7. Import + run `agents_setup.py` — datasources, table selection, instructions, publish.
8. Import + run `verify_agents.py` — wiring assertions + end-to-end Q&A.
9. Import + run `showcase_refresh.py` (schedule it, or run before demos; set `RELAY_MINUTES > 0` for live free-text agent questions in-game).

## Gotchas we hit (so you don't)

- `%pip` magic **fails scheduled notebook runs** — use `subprocess pip` instead.
- The base image's `typing_extensions` shadows pip upgrades and breaks
  `openai`/`pydantic_core` — install to `/tmp/ext_pkgs` and prepend to `sys.path`.
- An ontology `updateDefinition` alone does NOT load data: the companion
  GraphModel needs its own definition + `RefreshGraph` job. Verify with
  `GET /graphModels/{id}` → `properties.queryReadiness === "Full"`.
- `NVARCHAR(MAX)`-style unique text columns fail schema apply on the game DB
  side; keep `max` bounds on unique fields.
