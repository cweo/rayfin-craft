# Pushes the full isle_ontology definition (v2 — synthetic-enriched):
#   Entities: Player (dim_players_all), Guild (dim_guilds),
#             BuildSession (fact_build_sessions), World (bronze_worlds)
#   Relationships:
#     Player -memberOf-> Guild        (ctx dim_players_all)
#     Player -performed-> BuildSession (ctx fact_build_sessions)
#     BuildSession -builtIn-> World    (ctx fact_build_sessions)
# The direct gold-agent can't see guilds/build sessions — only the ontology
# models them, which is exactly the in-game before/after demo.
param(
  [string]$ws  = $env:FABRIC_WORKSPACE_ID,
  [string]$ont = $env:FABRIC_ONTOLOGY_ID,
  [string]$lh  = $env:FABRIC_LAKEHOUSE_ID
)
$ErrorActionPreference = 'Stop'
if (-not $ws -or -not $ont -or -not $lh) {
  throw "push-ontology: set -ws/-ont/-lh (or FABRIC_WORKSPACE_ID/FABRIC_ONTOLOGY_ID/FABRIC_LAKEHOUSE_ID). These are captured by provision-fabric.ps1."
}

# Stable 64-bit-int-style IDs (fixed for idempotency).
$PLAYER_ID = '7201000000000001'
$P_PID = '7201000000000101'
$P_NAME = '7201000000000102'
$P_PLACED = '7201000000000103'
$P_DUG = '7201000000000104'
$P_XP = '7201000000000106'
$P_QUESTS = '7201000000000107'
$P_GUILD = '7201000000000108'
$WORLD_ID = '7202000000000001'
$W_ID = '7202000000000201'
$W_NAME = '7202000000000202'
$W_KIND = '7202000000000203'
$GUILD_ID = '7204000000000001'
$G_ID = '7204000000000301'
$G_NAME = '7204000000000302'
$G_REGION = '7204000000000303'
$SESSION_ID = '7205000000000001'
$S_ID = '7205000000000401'
$S_TYPE = '7205000000000402'
$S_BLOCKS = '7205000000000403'
$S_MIN = '7205000000000404'
$S_DATE = '7205000000000405'
$REL_MEMBER = '7206000000000001'
$REL_PERFORMED = '7207000000000001'
$REL_BUILTIN = '7208000000000001'

function ToPart([string]$path, $obj) {
  $json = $obj | ConvertTo-Json -Depth 10
  @{ path = $path; payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)); payloadType = 'InlineBase64' }
}

function Prop([string]$id, [string]$name, [string]$type) {
  [ordered]@{ id = $id; name = $name; redefines = $null; baseTypeNamespaceType = $null; valueType = $type }
}

$player = [ordered]@{
  id = $PLAYER_ID; namespace = 'usertypes'; baseEntityTypeId = $null
  name = 'Player'
  entityIdParts = @($P_PID)
  displayNamePropertyId = $P_NAME
  namespaceType = 'Custom'; visibility = 'Visible'
  properties = @(
    (Prop $P_PID 'player_id' 'String')
    (Prop $P_NAME 'player_name' 'String')
    (Prop $P_GUILD 'guild_id' 'BigInt')
    (Prop $P_PLACED 'blocks_placed' 'BigInt')
    (Prop $P_DUG 'blocks_dug' 'BigInt')
    (Prop $P_XP 'xp' 'BigInt')
    (Prop $P_QUESTS 'quests_completed' 'BigInt')
  )
  timeseriesProperties = @()
}

$guild = [ordered]@{
  id = $GUILD_ID; namespace = 'usertypes'; baseEntityTypeId = $null
  name = 'Guild'
  entityIdParts = @($G_ID)
  displayNamePropertyId = $G_NAME
  namespaceType = 'Custom'; visibility = 'Visible'
  properties = @(
    (Prop $G_ID 'guild_id' 'BigInt')
    (Prop $G_NAME 'guild_name' 'String')
    (Prop $G_REGION 'region' 'String')
  )
  timeseriesProperties = @()
}

$session = [ordered]@{
  id = $SESSION_ID; namespace = 'usertypes'; baseEntityTypeId = $null
  name = 'BuildSession'
  entityIdParts = @($S_ID)
  displayNamePropertyId = $S_TYPE
  namespaceType = 'Custom'; visibility = 'Visible'
  properties = @(
    (Prop $S_ID 'session_id' 'String')
    (Prop $S_TYPE 'structure_type' 'String')
    (Prop $S_BLOCKS 'blocks_used' 'BigInt')
    (Prop $S_MIN 'duration_min' 'BigInt')
    (Prop $S_DATE 'session_date' 'String')
  )
  timeseriesProperties = @()
}

$world = [ordered]@{
  id = $WORLD_ID; namespace = 'usertypes'; baseEntityTypeId = $null
  name = 'World'
  entityIdParts = @($W_ID)
  displayNamePropertyId = $W_NAME
  namespaceType = 'Custom'; visibility = 'Visible'
  properties = @(
    (Prop $W_ID 'world_id' 'String')
    (Prop $W_NAME 'world_name' 'String')
    (Prop $W_KIND 'kind' 'String')
  )
  timeseriesProperties = @()
}

function Binding([string]$bid, [string]$table, $pairs) {
  [ordered]@{
    id = $bid
    dataBindingConfiguration = [ordered]@{
      dataBindingType = 'NonTimeSeries'
      propertyBindings = @($pairs | ForEach-Object {
          [ordered]@{ sourceColumnName = $_[0]; targetPropertyId = $_[1] }
        })
      sourceTableProperties = [ordered]@{
        sourceType = 'LakehouseTable'; workspaceId = $ws; itemId = $lh
        sourceTableName = $table; sourceSchema = 'dbo'
      }
    }
  }
}

$playerBinding = Binding 'a1b2c3d4-0001-4000-9000-000000000001' 'dim_players_all' @(
  @('player_id', $P_PID), @('player_name', $P_NAME), @('guild_id', $P_GUILD),
  @('blocks_placed', $P_PLACED), @('blocks_dug', $P_DUG), @('xp', $P_XP),
  @('quests_completed', $P_QUESTS)
)
$guildBinding = Binding 'a1b2c3d4-0004-4000-9000-000000000004' 'dim_guilds' @(
  @('guild_id', $G_ID), @('guild_name', $G_NAME), @('region', $G_REGION)
)
$sessionBinding = Binding 'a1b2c3d4-0005-4000-9000-000000000005' 'fact_build_sessions' @(
  @('session_id', $S_ID), @('structure_type', $S_TYPE),
  @('blocks_used', $S_BLOCKS), @('duration_min', $S_MIN), @('session_date', $S_DATE)
)
$worldBinding = Binding 'a1b2c3d4-0002-4000-9000-000000000002' 'bronze_worlds' @(
  @('id', $W_ID), @('name', $W_NAME), @('kind', $W_KIND)
)

function Rel([string]$rid, [string]$name, [string]$srcId, [string]$tgtId) {
  [ordered]@{
    namespace = 'usertypes'; id = $rid; name = $name
    namespaceType = 'Custom'
    source = @{ entityTypeId = $srcId }
    target = @{ entityTypeId = $tgtId }
  }
}

function RelCtx([string]$cid, [string]$table, [string]$srcCol, [string]$srcProp, [string]$tgtCol, [string]$tgtProp) {
  [ordered]@{
    id = $cid
    dataBindingTable = [ordered]@{
      workspaceId = $ws; itemId = $lh
      sourceTableName = $table; sourceSchema = 'dbo'
      sourceType = 'LakehouseTable'
    }
    sourceKeyRefBindings = @(
      [ordered]@{ sourceColumnName = $srcCol; targetPropertyId = $srcProp }
    )
    targetKeyRefBindings = @(
      [ordered]@{ sourceColumnName = $tgtCol; targetPropertyId = $tgtProp }
    )
  }
}

$relMember = Rel $REL_MEMBER 'memberOf' $PLAYER_ID $GUILD_ID
$relMemberCtx = RelCtx 'a1b2c3d4-0006-4000-9000-000000000006' 'dim_players_all' 'player_id' $P_PID 'guild_id' $G_ID
$relPerformed = Rel $REL_PERFORMED 'performed' $PLAYER_ID $SESSION_ID
$relPerformedCtx = RelCtx 'a1b2c3d4-0007-4000-9000-000000000007' 'fact_build_sessions' 'player_id' $P_PID 'session_id' $S_ID
$relBuiltIn = Rel $REL_BUILTIN 'builtIn' $SESSION_ID $WORLD_ID
$relBuiltInCtx = RelCtx 'a1b2c3d4-0008-4000-9000-000000000008' 'fact_build_sessions' 'session_id' $S_ID 'world_id' $W_ID

$parts = @(
  ToPart '.platform' ([ordered]@{ metadata = [ordered]@{ type = 'Ontology'; displayName = 'isle_ontology' } })
  ToPart 'definition.json' (@{})
  ToPart "EntityTypes/$PLAYER_ID/definition.json" $player
  ToPart "EntityTypes/$PLAYER_ID/DataBindings/a1b2c3d4-0001-4000-9000-000000000001.json" $playerBinding
  ToPart "EntityTypes/$GUILD_ID/definition.json" $guild
  ToPart "EntityTypes/$GUILD_ID/DataBindings/a1b2c3d4-0004-4000-9000-000000000004.json" $guildBinding
  ToPart "EntityTypes/$SESSION_ID/definition.json" $session
  ToPart "EntityTypes/$SESSION_ID/DataBindings/a1b2c3d4-0005-4000-9000-000000000005.json" $sessionBinding
  ToPart "EntityTypes/$WORLD_ID/definition.json" $world
  ToPart "EntityTypes/$WORLD_ID/DataBindings/a1b2c3d4-0002-4000-9000-000000000002.json" $worldBinding
  ToPart "RelationshipTypes/$REL_MEMBER/definition.json" $relMember
  ToPart "RelationshipTypes/$REL_MEMBER/Contextualizations/a1b2c3d4-0006-4000-9000-000000000006.json" $relMemberCtx
  ToPart "RelationshipTypes/$REL_PERFORMED/definition.json" $relPerformed
  ToPart "RelationshipTypes/$REL_PERFORMED/Contextualizations/a1b2c3d4-0007-4000-9000-000000000007.json" $relPerformedCtx
  ToPart "RelationshipTypes/$REL_BUILTIN/definition.json" $relBuiltIn
  ToPart "RelationshipTypes/$REL_BUILTIN/Contextualizations/a1b2c3d4-0008-4000-9000-000000000008.json" $relBuiltInCtx
)

$t = az account get-access-token --resource https://api.fabric.microsoft.com --query accessToken -o tsv
$h = @{ Authorization = "Bearer $t"; 'Content-Type' = 'application/json' }
$body = @{ definition = @{ parts = $parts } } | ConvertTo-Json -Depth 12

$resp = Invoke-WebRequest -Method Post -Uri "https://api.fabric.microsoft.com/v1/workspaces/$ws/ontologies/$ont/updateDefinition" -Headers $h -Body $body -UseBasicParsing
Write-Output "updateDefinition: $($resp.StatusCode)"
$opId = $resp.Headers['x-ms-operation-id']
if ($opId) {
  do {
    Start-Sleep -Seconds 5
    $op = Invoke-RestMethod -Uri "https://api.fabric.microsoft.com/v1/operations/$opId" -Headers $h
  } while ($op.status -in @('Running', 'NotStarted'))
  Write-Output "operation: $($op.status)"
  if ($op.status -eq 'Failed') { $op.error | ConvertTo-Json -Depth 6 }
}
