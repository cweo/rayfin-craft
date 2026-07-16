# Pushes the full isle_ontology definition: Player + World entity types
# bound to isle_lakehouse tables, and a Player-builtIn->World relationship
# contextualized by silver_block_events.
$ErrorActionPreference = 'Stop'

$ws = '00000000-0000-0000-0000-000000000000'
$ont = '4034faa4-34c8-4903-9498-a970dcd24bc0'
$lh = '00000000-0000-0000-0000-000000000000'

# Stable 64-bit-int-style IDs (fixed for idempotency).
$PLAYER_ID = '7201000000000001'
$P_USERID = '7201000000000101'
$P_NAME = '7201000000000102'
$P_PLACED = '7201000000000103'
$P_DUG = '7201000000000104'
$P_WORLDS = '7201000000000105'
$P_XP = '7201000000000106'
$P_QUESTS = '7201000000000107'
$WORLD_ID = '7202000000000001'
$W_ID = '7202000000000201'
$W_NAME = '7202000000000202'
$W_KIND = '7202000000000203'
$REL_ID = '7203000000000001'

function ToPart([string]$path, $obj) {
  $json = $obj | ConvertTo-Json -Depth 10
  @{ path = $path; payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)); payloadType = 'InlineBase64' }
}

$player = [ordered]@{
  id = $PLAYER_ID; namespace = 'usertypes'; baseEntityTypeId = $null
  name = 'Player'
  entityIdParts = @($P_USERID)
  displayNamePropertyId = $P_NAME
  namespaceType = 'Custom'; visibility = 'Visible'
  properties = @(
    [ordered]@{ id = $P_USERID; name = 'user_id'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'String' }
    [ordered]@{ id = $P_NAME; name = 'player_name'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'String' }
    [ordered]@{ id = $P_PLACED; name = 'blocks_placed'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'BigInt' }
    [ordered]@{ id = $P_DUG; name = 'blocks_dug'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'BigInt' }
    [ordered]@{ id = $P_WORLDS; name = 'worlds_visited'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'BigInt' }
    [ordered]@{ id = $P_XP; name = 'xp'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'BigInt' }
    [ordered]@{ id = $P_QUESTS; name = 'quests_completed'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'BigInt' }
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
    [ordered]@{ id = $W_ID; name = 'world_id'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'String' }
    [ordered]@{ id = $W_NAME; name = 'world_name'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'String' }
    [ordered]@{ id = $W_KIND; name = 'kind'; redefines = $null; baseTypeNamespaceType = $null; valueType = 'String' }
  )
  timeseriesProperties = @()
}

$playerBinding = [ordered]@{
  id = 'a1b2c3d4-0001-4000-9000-000000000001'
  dataBindingConfiguration = [ordered]@{
    dataBindingType = 'NonTimeSeries'
    propertyBindings = @(
      [ordered]@{ sourceColumnName = 'user_id'; targetPropertyId = $P_USERID }
      [ordered]@{ sourceColumnName = 'player_name'; targetPropertyId = $P_NAME }
      [ordered]@{ sourceColumnName = 'blocks_placed'; targetPropertyId = $P_PLACED }
      [ordered]@{ sourceColumnName = 'blocks_dug'; targetPropertyId = $P_DUG }
      [ordered]@{ sourceColumnName = 'worlds_visited'; targetPropertyId = $P_WORLDS }
      [ordered]@{ sourceColumnName = 'xp'; targetPropertyId = $P_XP }
      [ordered]@{ sourceColumnName = 'quests_completed'; targetPropertyId = $P_QUESTS }
    )
    sourceTableProperties = [ordered]@{
      sourceType = 'LakehouseTable'; workspaceId = $ws; itemId = $lh
      sourceTableName = 'gold_player_stats'; sourceSchema = 'dbo'
    }
  }
}

$worldBinding = [ordered]@{
  id = 'a1b2c3d4-0002-4000-9000-000000000002'
  dataBindingConfiguration = [ordered]@{
    dataBindingType = 'NonTimeSeries'
    propertyBindings = @(
      [ordered]@{ sourceColumnName = 'id'; targetPropertyId = $W_ID }
      [ordered]@{ sourceColumnName = 'name'; targetPropertyId = $W_NAME }
      [ordered]@{ sourceColumnName = 'kind'; targetPropertyId = $W_KIND }
    )
    sourceTableProperties = [ordered]@{
      sourceType = 'LakehouseTable'; workspaceId = $ws; itemId = $lh
      sourceTableName = 'bronze_worlds'; sourceSchema = 'dbo'
    }
  }
}

$rel = [ordered]@{
  namespace = 'usertypes'; id = $REL_ID; name = 'builtIn'
  namespaceType = 'Custom'
  source = @{ entityTypeId = $PLAYER_ID }
  target = @{ entityTypeId = $WORLD_ID }
}

$relCtx = [ordered]@{
  id = 'a1b2c3d4-0003-4000-9000-000000000003'
  dataBindingTable = [ordered]@{
    workspaceId = $ws; itemId = $lh
    sourceTableName = 'silver_block_events'; sourceSchema = 'dbo'
    sourceType = 'LakehouseTable'
  }
  sourceKeyRefBindings = @(
    [ordered]@{ sourceColumnName = 'user_id'; targetPropertyId = $P_USERID }
  )
  targetKeyRefBindings = @(
    [ordered]@{ sourceColumnName = 'world_id'; targetPropertyId = $W_ID }
  )
}

$parts = @(
  ToPart '.platform' ([ordered]@{ metadata = [ordered]@{ type = 'Ontology'; displayName = 'isle_ontology' } })
  ToPart 'definition.json' (@{})
  ToPart "EntityTypes/$PLAYER_ID/definition.json" $player
  ToPart "EntityTypes/$PLAYER_ID/DataBindings/a1b2c3d4-0001-4000-9000-000000000001.json" $playerBinding
  ToPart "EntityTypes/$WORLD_ID/definition.json" $world
  ToPart "EntityTypes/$WORLD_ID/DataBindings/a1b2c3d4-0002-4000-9000-000000000002.json" $worldBinding
  ToPart "RelationshipTypes/$REL_ID/definition.json" $rel
  ToPart "RelationshipTypes/$REL_ID/Contextualizations/a1b2c3d4-0003-4000-9000-000000000003.json" $relCtx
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
