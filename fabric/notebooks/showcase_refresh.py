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

# # Showcase refresh + agent relay
#
# Writes REAL results into the game's Fabric SQL database so the in-game
# screens can display them, then optionally relays free-text agent
# questions while RELAY_MINUTES > 0.

# CELL ********************

import subprocess
import sys

subprocess.run(
    [sys.executable, "-m", "pip", "install", "-q", "-U", "fabric-data-agent-sdk"],
    check=False,
)
# The base image's typing_extensions shadows pip upgrades; install a fresh
# copy to /tmp and put it FIRST on sys.path (needed by openai/pydantic_core).
subprocess.run(
    [sys.executable, "-m", "pip", "install", "-q", "--target", "/tmp/ext_pkgs", "-U", "typing_extensions"],
    check=False,
)
sys.path.insert(0, "/tmp/ext_pkgs")
import typing_extensions as _te
import importlib as _il
_il.reload(_te)

# PARAMETERS CELL ********************

# Overridable at RunNotebook time; scheduled runs use these defaults.
RELAY_MINUTES = 235  # every 4h -> effectively always-on while capacity runs; 0 = one-shot refresh
GAME_SQL_SERVER = ""  # empty -> auto-discovered from the workspace SQL DB item
GAME_SQL_DB = ""      # empty -> auto-discovered from the workspace SQL DB item
GAME_DB_NAME_PREFIX = "rayfin-craft"  # AppBackend SQL DB display-name prefix
GOLD_AGENT = "gold-agent"
ONTOLOGY_AGENT = "ontology-agent"

# CELL ********************

# Resolve the game's Fabric SQL DB from the current workspace so nothing is
# hardcoded (server + db change on every redeploy). Explicit params win.
import notebookutils
import requests as _rq


def _discover_game_sql():
    ctx = notebookutils.runtime.context
    ws = ctx.get("currentWorkspaceId") or ctx.get("workspaceId")
    tok = notebookutils.credentials.getToken("https://api.fabric.microsoft.com")
    resp = _rq.get(
        f"https://api.fabric.microsoft.com/v1/workspaces/{ws}/SqlDatabases",
        headers={"Authorization": f"Bearer {tok}"},
        timeout=60,
    )
    resp.raise_for_status()
    dbs = resp.json().get("value", [])
    if not dbs:
        raise RuntimeError(f"No SQL databases found in workspace {ws}")
    db = next(
        (d for d in dbs if d.get("displayName", "").startswith(GAME_DB_NAME_PREFIX)),
        dbs[0],
    )
    props = db["properties"]
    return props["serverFqdn"], props["databaseName"]


if not GAME_SQL_SERVER or not GAME_SQL_DB:
    GAME_SQL_SERVER, GAME_SQL_DB = _discover_game_sql()
print(f"Game SQL: server={GAME_SQL_SERVER} db={GAME_SQL_DB}")

# CELL ********************

import json
import struct
import uuid
from datetime import datetime, timezone

import pyodbc
import notebookutils


def game_db():
    token = notebookutils.credentials.getToken("https://database.windows.net/")
    token_bytes = token.encode("utf-16-le")
    token_struct = struct.pack(f"<I{len(token_bytes)}s", len(token_bytes), token_bytes)
    conn = pyodbc.connect(
        "DRIVER={ODBC Driver 18 for SQL Server};"
        f"SERVER={GAME_SQL_SERVER};DATABASE={GAME_SQL_DB};Encrypt=yes;",
        attrs_before={1256: token_struct},
    )
    conn.autocommit = True
    return conn


def upsert_snapshot(cur, key, payload):
    now = datetime.now(timezone.utc)
    cur.execute("SELECT id FROM ShowcaseSnapshots WHERE [key] = ?", key)
    row = cur.fetchone()
    body = json.dumps(payload, default=str)
    if row:
        cur.execute(
            "UPDATE ShowcaseSnapshots SET payload = ?, refreshedAt = ? WHERE id = ?",
            body, now, row[0],
        )
    else:
        cur.execute(
            "INSERT INTO ShowcaseSnapshots (id, [key], payload, refreshedAt) VALUES (?, ?, ?, ?)",
            str(uuid.uuid4()), key, body, now,
        )

# CELL ********************

# ---- snapshot 1: mirror TOP 10 (from the OneLake replica shortcut) ----------
mirror_rows = (
    spark.read.table("isle_lakehouse.bronze_blockevents")
    .orderBy("createdAt", ascending=False)
    .limit(10)
    .select("world_id", "x", "y", "z", "blockType", "action", "user_id", "createdAt")
    .collect()
)
mirror_payload = {
    "query": "SELECT TOP 10 * FROM BlockEvents ORDER BY createdAt DESC",
    "source": "OneLake replica of the app's Fabric SQL DB (auto-mirrored)",
    "columns": ["world_id", "x", "y", "z", "blockType", "action", "user_id", "createdAt"],
    "rows": [[str(v) for v in r] for r in mirror_rows],
}

# ---- snapshot 2: medallion state --------------------------------------------
counts = {
    "bronze": spark.read.table("isle_lakehouse.bronze_blockevents").count(),
    "silver": spark.read.table("isle_lakehouse.silver_block_events").count(),
    "gold_player_stats": spark.read.table("isle_lakehouse.gold_player_stats").count(),
    "gold_world_activity": spark.read.table("isle_lakehouse.gold_world_activity").count(),
}
top_players = [
    r.asDict()
    for r in spark.read.table("isle_lakehouse.gold_player_stats")
    .orderBy("blocks_placed", ascending=False)
    .limit(5)
    .collect()
]
medallion_payload = {
    "lakehouse": "isle_lakehouse",
    "counts": counts,
    "top_players": [{k: str(v) for k, v in p.items()} for p in top_players],
}

# ---- snapshots 2b: one REAL sample per medallion layer ----------------------
def sample_of(table, cols, order_col, n=4):
    rows = (
        spark.read.table(table)
        .orderBy(order_col, ascending=False)
        .limit(n)
        .select(*cols)
        .collect()
    )
    return {"table": table.split(".")[-1], "columns": cols, "rows": [[str(v)[:26] for v in r] for r in rows]}

bronze_sample = sample_of(
    "isle_lakehouse.bronze_blockevents",
    ["id", "world_id", "blockType", "action", "user_id", "createdAt"],
    "createdAt",
)
silver_sample = sample_of(
    "isle_lakehouse.silver_block_events",
    ["player_name", "world_name", "block_type", "action", "x", "y", "z", "created_at"],
    "created_at",
)
gold_sample = sample_of(
    "isle_lakehouse.gold_player_stats",
    ["player_name", "blocks_placed", "blocks_dug", "xp", "quests_completed"],
    "blocks_placed",
)

conn = game_db()
cur = conn.cursor()
upsert_snapshot(cur, "mirror-top10", mirror_payload)
upsert_snapshot(cur, "medallion-state", medallion_payload)
upsert_snapshot(cur, "medallion-bronze-sample", bronze_sample)
upsert_snapshot(cur, "medallion-silver-sample", silver_sample)
upsert_snapshot(cur, "medallion-gold-sample", gold_sample)
print("snapshots written:", counts)

# CELL ********************

# ---- data agent access (SDK installed in the first cell) --------------------
def ask_agent(agent_name, question, timeout_s=120):
    """Ask a published Fabric data agent a question; returns the answer text."""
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

# CELL ********************

# ---- snapshot 3+4: sample agent answers (real calls) ------------------------
SAMPLES = {
    # Same headline question to BOTH agents — the direct agent only sees
    # gold_player_stats/gold_world_activity, so guild/structure questions
    # fail there and succeed through the ontology. That gap IS the demo.
    "agent-direct-samples": (
        GOLD_AGENT,
        [
            "Which guild built the most bridges? Reply in plain text, no files.",
            "Who placed the most blocks? Reply in plain text, no files.",
        ],
    ),
    "agent-ontology-samples": (
        ONTOLOGY_AGENT,
        [
            "Which guild built the most bridges? Reply in plain text, no files.",
            "Which player of the Medallion Miners has the highest XP, and what did they build? Reply in plain text.",
        ],
    ),
}

for key, (agent, questions) in SAMPLES.items():
    answers = []
    for q in questions:
        try:
            a = ask_agent(agent, q)
        except Exception as e:  # agent unpublished / no data source yet
            a = f"(agent not ready: {type(e).__name__}: {e})"
        answers.append({"question": q, "answer": a})
        print(f"[{agent}] {q} -> {a[:120]}")
    upsert_snapshot(cur, key, {"agent": agent, "samples": answers})

# CELL ********************

# ---- relay loop (live free-text questions during demos) ---------------------
import time

deadline = time.time() + RELAY_MINUTES * 60
while time.time() < deadline:
    upsert_snapshot(cur, "relay-heartbeat", {"alive_until": deadline})
    cur.execute(
        "SELECT TOP 5 id, agent, question FROM AgentExchanges WHERE status = 'pending' ORDER BY createdAt ASC"
    )
    pending = cur.fetchall()
    for row_id, agent, question in pending:
        cur.execute("UPDATE AgentExchanges SET status = 'running' WHERE id = ?", row_id)
        try:
            answer = ask_agent(agent, question)
            status = "done"
        except Exception as e:
            answer, status = f"Agent error: {e}", "error"
        cur.execute(
            "UPDATE AgentExchanges SET status = ?, answer = ?, answeredAt = ? WHERE id = ?",
            status, answer[:8000], datetime.now(timezone.utc), row_id,
        )
        print(f"answered {row_id}: {answer[:100]}")
    time.sleep(3)

print("showcase refresh complete")
