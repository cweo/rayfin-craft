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

# MARKDOWN ********************

# # Synthetic enrichment: guilds + build sessions
#
# Adds a relational, business-shaped layer that ONLY the ontology models:
# - dim_guilds — 6 guilds with regions
# - dim_players_synthetic — 24 synthetic players assigned to guilds
# - fact_build_sessions — ~240 build sessions (structure type, blocks, world)
# - dim_players_all — union of REAL gold players + synthetic ones
#
# The direct gold-agent only sees gold_player_stats/gold_world_activity, so
# guild/structure questions are unanswerable for it — while the ontology
# agent traverses Player -> memberOf -> Guild and Player -> performed ->
# BuildSession -> builtIn -> World.

# CELL ********************

import random

from pyspark.sql import functions as F

random.seed(4242)

GUILDS = [
    (1, "OneLake Voyagers", "West Europe"),
    (2, "Medallion Miners", "North America"),
    (3, "Realtime Rangers", "Asia Pacific"),
    (4, "Pipeline Pirates", "West Europe"),
    (5, "Schema Sailors", "South America"),
    (6, "Gold Guild", "North America"),
]
spark.createDataFrame(
    GUILDS, "guild_id long, guild_name string, region string"
).write.mode("overwrite").format("delta").option("overwriteSchema", "true").saveAsTable("isle_lakehouse.dim_guilds")

FIRST = ["Nova", "Pixel", "Copper", "Luna", "Rune", "Ember", "Terra", "Frost",
         "Sky", "Basalt", "Ivy", "Onyx", "Echo", "Zephyr", "Sable", "Quill",
         "Mica", "Delta", "Vega", "Coral", "Flint", "Wren", "Juno", "Atlas"]
players = []
for i, name in enumerate(FIRST):
    players.append((
        f"syn-{i:03d}",
        f"{name}Builder",
        GUILDS[i % len(GUILDS)][0],
        random.randint(120, 980),          # xp
        random.randint(200, 4200),         # blocks_placed
        random.randint(50, 1500),          # blocks_dug
        random.randint(1, 7),              # quests_completed
    ))
spark.createDataFrame(
    players,
    "player_id string, player_name string, guild_id long, xp long, blocks_placed long, blocks_dug long, quests_completed long",
).write.mode("overwrite").format("delta").option("overwriteSchema", "true").saveAsTable(
    "isle_lakehouse.dim_players_synthetic"
)

# CELL ********************

# ---- fact_build_sessions: what was built, by whom, where --------------------
worlds = [
    (r["id"], r["name"])
    for r in spark.read.table("isle_lakehouse.bronze_worlds")
    .select("id", "name")
    .collect()
]
STRUCTURES = ["bridge", "tower", "farm", "harbor", "lighthouse", "warehouse"]
sessions = []
sid = 0
for pid, pname, gid, *_ in players:
    for _ in range(random.randint(6, 14)):
        sid += 1
        wid, wname = random.choice(worlds)
        sessions.append((
            f"bs-{sid:05d}",
            pid,
            wid,
            random.choice(STRUCTURES),
            random.randint(24, 640),        # blocks_used
            random.randint(9, 95),          # duration_min
            f"2026-{random.randint(6, 7):02d}-{random.randint(1, 28):02d}",
        ))
spark.createDataFrame(
    sessions,
    "session_id string, player_id string, world_id string, structure_type string, blocks_used long, duration_min long, session_date string",
).write.mode("overwrite").format("delta").option("overwriteSchema", "true").saveAsTable(
    "isle_lakehouse.fact_build_sessions"
)
print(f"fact_build_sessions: {len(sessions)} rows")

# CELL ********************

# ---- dim_players_all: REAL gold players + synthetic ones --------------------
real = (
    spark.read.table("isle_lakehouse.gold_player_stats")
    .selectExpr(
        "user_id as player_id",
        "player_name",
        "cast(1 as bigint) as guild_id",  # real players join the OneLake Voyagers
        "cast(xp as bigint) as xp",
        "cast(blocks_placed as bigint) as blocks_placed",
        "cast(blocks_dug as bigint) as blocks_dug",
        "cast(quests_completed as bigint) as quests_completed",
    )
)
synth = spark.read.table("isle_lakehouse.dim_players_synthetic")
real.unionByName(synth).write.mode("overwrite").format("delta").option("overwriteSchema", "true").saveAsTable(
    "isle_lakehouse.dim_players_all"
)
print("dim_players_all:", spark.read.table("isle_lakehouse.dim_players_all").count())
