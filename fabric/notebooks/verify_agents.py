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

import json
import subprocess
import sys
import traceback

import notebookutils

LOG = []


def log(*parts):
    line = " ".join(str(p) for p in parts)
    LOG.append(line)
    print(line)


def flush():
    try:
        notebookutils.fs.put("Files/verify_agents_log.txt", "\n".join(LOG), True)
    except Exception:
        print("flush failed")


try:
    r = subprocess.run(
        [sys.executable, "-m", "pip", "install", "-q", "-U", "fabric-data-agent-sdk"],
        capture_output=True, text=True,
    )
    log("pip rc:", r.returncode)
    if r.returncode != 0:
        log("pip stderr:", r.stderr[-800:])
    # The base image's typing_extensions shadows pip upgrades; install a
    # fresh copy to /tmp and put it FIRST on sys.path.
    subprocess.run(
        [sys.executable, "-m", "pip", "install", "-q", "--target", "/tmp/ext_pkgs", "-U", "typing_extensions"],
        check=False,
    )
    sys.path.insert(0, "/tmp/ext_pkgs")
    import typing_extensions
    import importlib
    importlib.reload(typing_extensions)
    log("typing_extensions Sentinel:", hasattr(typing_extensions, "Sentinel"))

    from fabric.dataagent.client import FabricDataAgentManagement, FabricOpenAI

    log("SDK import OK")

    # ---- verify datasource wiring (the classic binding bug) -------------------
    for agent in ["gold-agent", "ontology-agent"]:
        mgmt = FabricDataAgentManagement(agent)
        for ds in mgmt.get_datasources():
            cfg = ds.get_configuration()
            log(
                f"[{agent}] datasource:",
                json.dumps(
                    {
                        "type": cfg.get("type"),
                        "display_name": cfg.get("display_name"),
                        "id": cfg.get("id"),
                    }
                ),
            )

    # ---- fix ontology-agent if its datasource isn't the ontology --------------
    onto = FabricDataAgentManagement("ontology-agent")
    dss = onto.get_datasources()
    kinds = [str(d.get_configuration().get("type")) for d in dss]
    log("ontology-agent datasource types:", kinds)
    if not any("ontology" in k.lower() or "graph" in k.lower() for k in kinds):
        log("wrong datasource — removing and re-adding the ontology")
        for d in dss:
            onto.remove_datasource(d.get_configuration().get("id"))
        onto.add_datasource("isle_ontology", type="ontology")
        onto.publish()
        for d in onto.get_datasources():
            log("now:", json.dumps(d.get_configuration())[:400])
except Exception:
    log("SETUP/VERIFY FAILED:", traceback.format_exc())
finally:
    flush()

# CELL ********************

# ---- end-to-end smoke through BOTH published agents ---------------------------
def ask(agent_name, question, timeout_s=180):
    from fabric.dataagent.client import FabricOpenAI

    client = FabricOpenAI(artifact_name=agent_name)
    assistant = client.beta.assistants.create(model="not used")
    thread = client.beta.threads.create()
    client.beta.threads.messages.create(thread_id=thread.id, role="user", content=question)
    client.beta.threads.runs.create_and_poll(
        thread_id=thread.id, assistant_id=assistant.id, timeout=timeout_s
    )
    messages = client.beta.threads.messages.list(thread_id=thread.id, order="desc")
    for m in messages:
        if m.role == "assistant":
            return "".join(
                c.text.value for c in m.content if getattr(c, "type", "") == "text"
            )
    return "(no answer)"


try:
    for agent, q in [
        ("gold-agent", "Who placed the most blocks and how many?"),
        ("ontology-agent", "Which player has the highest XP and which worlds did they build in?"),
    ]:
        try:
            a = ask(agent, q)
            log(f"[{agent}] Q: {q}")
            log(f"[{agent}] A: {a[:600]}")
        except Exception:
            log(f"[{agent}] ASK FAILED:", traceback.format_exc()[-600:])
finally:
    flush()
log("verify done")
