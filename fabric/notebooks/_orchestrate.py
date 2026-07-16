# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "__LAKEHOUSE_ID__",
# META       "default_lakehouse_name": "isle_lakehouse",
# META       "default_lakehouse_workspace_id": "__WORKSPACE_ID__"
# META     }
# META   }
# META }

# MARKDOWN ********************

# # Shared-session orchestrator
#
# Runs a group of child notebooks **sequentially in this single Spark session**
# via `notebookutils.notebook.runMultiple`, so the group pays ONE Spark cold
# start instead of one per notebook. The DAG (child list, order, per-notebook
# args, timeouts) is injected by `provision-fabric.ps1`.
#
# The child notebooks all bind the same default lakehouse (`isle_lakehouse`) as
# this orchestrator, which is required for shared-session reference runs.

# CELL ********************

import json
import notebookutils
from notebookutils.common.exceptions import RunMultipleFailedException

DAG = json.loads(r"""__DAG_JSON__""")
print("Orchestrating in one shared session:",
      ", ".join(a["name"] for a in DAG["activities"]))

# Fail fast on a malformed DAG (duplicate names, missing deps, cycles).
notebookutils.notebook.validateDAG(DAG)

try:
    results = notebookutils.notebook.runMultiple(DAG, {"displayDAGViaGraphviz": False})
except RunMultipleFailedException as ex:
    # Keep partial results so we can report which child failed.
    results = ex.result

failed = []
for name, r in results.items():
    if r.get("exception"):
        failed.append(name)
        print(f"  FAILED  {name}: {r['exception']}")
    else:
        print(f"  ok      {name}: {r.get('exitVal', '')}")

# Re-raise so the notebook job (and the calling PowerShell script) sees a failure.
if failed:
    raise RuntimeError("Shared-session run failed for: " + ", ".join(failed))

print("Shared-session group complete.")
