# Provisioning from code

> **Use this when** you want the Fabric backend behind an app to be **rebuildable
> from code by one idempotent orchestrator.** Every workspace item (lakehouse,
> notebooks, semantic model, data agents, ontology, graph) is created and wired
> by REST + scripts, so the whole demo can be torn down and rebuilt on demand.
> (Capacity assignment + tenant preview toggles remain one-time tenant-admin
> prerequisites — a workspace token can't set them.)

## Why bother

Portal-clicked items aren't reproducible, reviewable, or shareable. Provisioning
from code means:

- a teammate can stand up the entire backend with `az login` + one script run;
- the wiring (datasources, bindings, schedules) is in version control;
- teardown/rebuild is safe, so an F-capacity can be paused between demos.

The full automation lives in [`fabric/`](../../../fabric/README.md) — a single
idempotent orchestrator, [`provision-fabric.ps1`](../../../fabric/provision-fabric.ps1)
(`az login` + one run), with [`teardown-fabric.ps1`](../../../fabric/teardown-fabric.ps1)
for clean rebuilds. This doc is the reusable *shape* of it.

> **One workspace-admin token can't do everything.** Assigning capacity and
> flipping tenant preview toggles (data agent, ontology) are tenant-admin,
> one-time prerequisites — not "portal clicks" in the per-deploy sense, but they
> are manual. Everything *inside* the workspace is code.

## The items and how each is born

| Item | Type | Creation mechanism |
| --- | --- | --- |
| `isle_lakehouse` | Lakehouse | REST `POST /items`; bronze = **shortcuts** to the app SQL DB's OneLake replica (zero-copy) |
| `medallion_coldpath` | Notebook | REST import of the `.py`; scheduled every 30 min; builds silver + gold |
| `isle_gold_model` | Semantic model | Direct Lake TMDL via REST `createItemWithDefinition` |
| `gold-agent` / `ontology-agent` | DataAgent | REST `POST /items` then configured/published by a setup notebook (`fabric-data-agent-sdk`) |
| `isle_ontology` | Ontology | REST create + [`push-ontology.ps1`](../../../fabric/scripts/push-ontology.ps1) (entity types, data bindings, relationships) |
| companion GraphModel | GraphModel | [`push-graph.ps1`](../../../fabric/scripts/push-graph.ps1) projects the ontology + triggers `RefreshGraph` |
| `synthetic_seed` | Notebook | seeds the business layer the ontology needs |
| `showcase_refresh` | Notebook | writes live snapshots + runs the [agent relay](data-agent-relay.md) |
| `verify_agents` | Notebook | post-deploy assertions + real end-to-end Q&A |

## Order of operations

Dependencies matter — build bottom-up (data before models before agents):

1. `az login` (workspace admin) — **everything uses user tokens**.
2. Lakehouse + shortcuts; import + run `medallion_coldpath` (gold must exist first).
3. Import + run `synthetic_seed` (the ontology's business layer).
4. Deploy the semantic model; `POST /datasets/{id}/refreshes` once (Direct Lake reframe).
5. Create both `DataAgent` items + the `Ontology` item via REST.
6. `push-ontology.ps1` — entity types + data bindings + relationships.
7. `push-graph.ps1` — graph projection; **wait for `queryReadiness: "Full"`**.
8. Import + run `agents_setup` — datasources, table selection, instructions, publish.
9. Import + run `verify_agents` — wiring assertions + Q&A.
10. Import + run `showcase_refresh` (schedule, or run before demos).

## Token audiences (the part that bites)

Deployer scripts acquire **user** tokens per target plane — wrong audience = 401
(this is [auth.md](auth.md) Flow D):

```bash
# Fabric control plane (create items, definitions, schedules)
az account get-access-token --resource https://api.fabric.microsoft.com

# OneLake / ADLS (upload notebook + shortcut payloads)
az account get-access-token --resource https://storage.azure.com
```

Notebooks that touch the **game DB** acquire a SQL token *inside the notebook*
under the owner identity — see [data-agent-relay.md](data-agent-relay.md) and
auth.md Flow C.

## Gotchas

- **`%pip` magic fails scheduled runs.** Use `subprocess` pip instead.
- **Base-image `typing_extensions` shadows pip upgrades** (breaks
  `openai`/`pydantic_core`). Install to `/tmp/ext_pkgs` and prepend to `sys.path`.
- **Ontology `updateDefinition` alone does NOT load data.** You also need the
  companion GraphModel definition **and** a `RefreshGraph` job; verify
  `GET /graphModels/{id}` → `properties.queryReadiness === "Full"`. Bindings
  stored ≠ data ingested — this is the step people miss.
- **`NVARCHAR(MAX)` unique columns fail schema apply** on the game DB — keep
  `max` bounds on unique text fields (see
  [data-model-and-rls.md](data-model-and-rls.md#gotchas)).
- **Direct Lake needs one refresh** (`POST /datasets/{id}/refreshes`) after
  deploy to reframe, or the model reads empty.

## See also

- [`fabric/README.md`](../../../fabric/README.md) — the full, runnable automation.
- [auth.md](auth.md) Flow D — deployer identity and token audiences.
- [dax-live-queries.md](dax-live-queries.md) — consuming the `isle_gold_model`
  this provisions.
