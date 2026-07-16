# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "00000000-0000-0000-0000-000000000000",
# META       "default_lakehouse_name": "isle_lakehouse",
# META       "default_lakehouse_workspace_id": "00000000-0000-0000-0000-000000000000"
# META     }
# META   }
# META }

# CELL ********************

import subprocess
import sys

subprocess.run(
    [sys.executable, "-m", "pip", "install", "-q", "-U", "typing_extensions", "fabric-data-agent-sdk"],
    check=False,
)

# CELL ********************

import traceback

LOG = []


def log(*parts):
    line = " ".join(str(p) for p in parts)
    LOG.append(line)
    print(line)


def flush_log():
    import notebookutils
    notebookutils.fs.put(
        "Files/agents_setup_log.txt", "\n".join(LOG), True
    )


try:
    from fabric.dataagent.client import FabricDataAgentManagement

    log("SDK import OK")
    gold = FabricDataAgentManagement("gold-agent")
    log("mgmt methods:", [m for m in dir(gold) if not m.startswith("_")])

    dss = gold.get_datasources()
    log("gold datasources:", len(dss))
    if not dss:
        log("add_datasource signature:", str(gold.add_datasource.__doc__)[:600])
        gold.add_datasource("isle_lakehouse", type="lakehouse")
        dss = gold.get_datasources()
        log("added; datasources now:", len(dss))
    ds = dss[0]
    log("ds methods:", [m for m in dir(ds) if not m.startswith("_")])
    cfg = ds.get_configuration()
    log("ds config type:", type(cfg).__name__, str(cfg)[:500])
    try:
        log("pretty_print:")
        ds.pretty_print()
    except Exception:
        log("pretty_print failed:", traceback.format_exc()[-300:])
    for table in ["gold_player_stats", "gold_world_activity"]:
        try:
            ds.select("dbo", table)
            log("selected dbo", table)
        except Exception:
            try:
                ds.select(table)
                log("selected", table)
            except Exception:
                log("select failed for", table, traceback.format_exc()[-400:])
    log("select docs:", str(ds.select.__doc__)[:400])
    gold.update_configuration(
        instructions=(
            "You answer questions about the Rayfin Craft voxel game analytics. "
            "gold_player_stats has one row per player: blocks_placed, blocks_dug, "
            "worlds_visited, xp, quests_completed and player_name. "
            "gold_world_activity aggregates events per world per hour. "
            "Prefer concise, friendly answers with concrete numbers."
        )
    )
    gold.publish()
    log("gold-agent published")
except Exception:
    log("GOLD FAILED:", traceback.format_exc())

flush_log()

# CELL ********************

try:
    from fabric.dataagent.client import FabricDataAgentManagement

    onto = FabricDataAgentManagement("ontology-agent")
    dss = onto.get_datasources()
    log("ontology-agent datasources:", len(dss))
    if not dss:
        try:
            onto.add_datasource("isle_ontology", type="ontology")
            log("added ontology datasource")
        except Exception:
            log("type='ontology' failed:", traceback.format_exc()[-600:])
    onto.update_configuration(
        instructions=(
            "You answer questions about the Rayfin Craft game using the isle "
            "ontology graph. Entities: Player (blocks_placed, blocks_dug, xp, "
            "quests_completed), Guild (guild_name, region), BuildSession "
            "(structure_type like bridge/tower/farm/harbor/lighthouse/"
            "warehouse, blocks_used, duration_min) and World. Relationships: "
            "Player -memberOf-> Guild, Player -performed-> BuildSession, "
            "BuildSession -builtIn-> World. Traverse relationships to answer "
            "multi-hop questions (e.g. which guild built the most bridges: "
            "Guild <- memberOf <- Player -> performed -> BuildSession filtered "
            "by structure_type). Reason in business terms and keep answers "
            "concise with concrete numbers."
        )
    )
    onto.publish()
    log("ontology-agent published")
except Exception:
    log("ONTOLOGY FAILED:", traceback.format_exc())

flush_log()
log("done")
