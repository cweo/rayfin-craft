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

# # Medallion cold path — bronze ➜ silver ➜ gold
#
# Bronze = zero-copy shortcuts to the game's Fabric SQL DB OneLake replica
# (auto-mirrored). This notebook refines them:
# - **silver_block_events**: deduplicated, typed, enriched with player names
# - **gold_player_stats**: one row per player — blocks placed/dug, quests, XP
# - **gold_world_activity**: activity per world per hour

# CELL ********************

from pyspark.sql import functions as F
from pyspark.sql import Window

bronze_events = spark.read.table("isle_lakehouse.bronze_blockevents")
bronze_states = spark.read.table("isle_lakehouse.bronze_playerworldstates")
bronze_quests = spark.read.table("isle_lakehouse.bronze_questprogresses")
bronze_worlds = spark.read.table("isle_lakehouse.bronze_worlds")

print(f"bronze rows: events={bronze_events.count()}")

# CELL ********************

# ---- SILVER: clean, dedup, type, enrich ------------------------------------
name_by_user = (
    bronze_states
    .filter(F.col("displayName").isNotNull())
    .withColumn(
        "rn",
        F.row_number().over(
            Window.partitionBy("user_id").orderBy(F.col("lastSeenAt").desc_nulls_last())
        ),
    )
    .filter(F.col("rn") == 1)
    .select(F.col("user_id"), F.col("displayName").alias("player_name"))
)

silver = (
    bronze_events
    .dropDuplicates(["id"])
    .filter(F.col("action").isin("place", "dig"))
    .join(name_by_user, "user_id", "left")
    .join(bronze_worlds.select(F.col("id").alias("world_id"), F.col("name").alias("world_name")), "world_id", "left")
    .select(
        "id",
        "world_id",
        "world_name",
        "user_id",
        F.coalesce("player_name", F.lit("anonymous")).alias("player_name"),
        F.col("x").cast("int"),
        F.col("y").cast("int"),
        F.col("z").cast("int"),
        F.col("blockType").alias("block_type"),
        "action",
        F.col("createdAt").cast("timestamp").alias("created_at"),
    )
)

silver.write.mode("overwrite").format("delta").saveAsTable("isle_lakehouse.silver_block_events")
print(f"silver rows: {silver.count()}")

# CELL ********************

# ---- GOLD: business-ready aggregates ---------------------------------------
events = spark.read.table("isle_lakehouse.silver_block_events")

xp_by_user = (
    bronze_states.groupBy("user_id").agg(F.max("xp").alias("xp"))
)
quests_by_user = (
    bronze_quests
    .filter(F.col("status") == "done")
    .groupBy("user_id")
    .agg(F.countDistinct("quest_id").alias("quests_completed"))
)

gold_player_stats = (
    events.groupBy("user_id", "player_name")
    .agg(
        F.sum(F.when(F.col("action") == "place", 1).otherwise(0)).alias("blocks_placed"),
        F.sum(F.when(F.col("action") == "dig", 1).otherwise(0)).alias("blocks_dug"),
        F.countDistinct("world_id").alias("worlds_visited"),
        F.min("created_at").alias("first_seen"),
        F.max("created_at").alias("last_seen"),
    )
    .join(xp_by_user, "user_id", "left")
    .join(quests_by_user, "user_id", "left")
    .fillna(0, subset=["xp", "quests_completed"])
)
gold_player_stats.write.mode("overwrite").format("delta").saveAsTable("isle_lakehouse.gold_player_stats")

gold_world_activity = (
    events
    .withColumn("hour", F.date_trunc("hour", "created_at"))
    .groupBy("world_id", "world_name", "hour")
    .agg(
        F.count("*").alias("events"),
        F.countDistinct("user_id").alias("active_players"),
        F.sum(F.when(F.col("action") == "place", 1).otherwise(0)).alias("blocks_placed"),
        F.sum(F.when(F.col("action") == "dig", 1).otherwise(0)).alias("blocks_dug"),
    )
)
gold_world_activity.write.mode("overwrite").format("delta").saveAsTable("isle_lakehouse.gold_world_activity")

print(f"gold_player_stats rows: {gold_player_stats.count()}")
print(f"gold_world_activity rows: {gold_world_activity.count()}")

# CELL ********************

# ---- refresh metadata row (read by the in-game medallion screen) -----------
from datetime import datetime, timezone

meta = spark.createDataFrame(
    [
        (
            "last_refresh",
            datetime.now(timezone.utc).isoformat(),
            spark.read.table("isle_lakehouse.bronze_blockevents").count(),
            spark.read.table("isle_lakehouse.silver_block_events").count(),
            spark.read.table("isle_lakehouse.gold_player_stats").count(),
        )
    ],
    "key string, refreshed_at string, bronze_rows long, silver_rows long, gold_rows long",
)
meta.write.mode("overwrite").format("delta").saveAsTable("isle_lakehouse.gold_refresh_meta")
print("medallion refresh complete")
