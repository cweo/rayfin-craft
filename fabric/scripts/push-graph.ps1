# Projects the isle_ontology (v2 — synthetic-enriched) into its companion
# GraphModel: Player/Guild/BuildSession/World nodes, memberOf/performed/builtIn
# edges, delta-table data sources + mappings — then triggers RefreshGraph.
param(
  [string]$ws    = $env:FABRIC_WORKSPACE_ID,
  [string]$graph = $env:FABRIC_GRAPH_ID,
  [string]$lh    = $env:FABRIC_LAKEHOUSE_ID
)
$ErrorActionPreference = 'Stop'
if (-not $ws -or -not $graph -or -not $lh) {
  throw "push-graph: set -ws/-graph/-lh (or FABRIC_WORKSPACE_ID/FABRIC_GRAPH_ID/FABRIC_LAKEHOUSE_ID). These are captured by provision-fabric.ps1."
}
$base = "abfss://$ws@onelake.dfs.fabric.microsoft.com/$lh/Tables"

function ToPart([string]$path, $obj) {
  $json = $obj | ConvertTo-Json -Depth 12
  @{ path = $path; payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)); payloadType = 'InlineBase64' }
}

$graphType = [ordered]@{
  '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/item/graphInstance/definition/graphType/1.0.0/schema.json'
  nodeTypes = @(
    [ordered]@{
      alias = 'Player_nodeType'; labels = @('Player')
      primaryKeyProperties = @('player_id')
      properties = @(
        @{ name = 'player_id'; type = 'STRING' }
        @{ name = 'player_name'; type = 'STRING' }
        @{ name = 'guild_id'; type = 'INT' }
        @{ name = 'blocks_placed'; type = 'INT' }
        @{ name = 'blocks_dug'; type = 'INT' }
        @{ name = 'xp'; type = 'INT' }
        @{ name = 'quests_completed'; type = 'INT' }
      )
    }
    [ordered]@{
      alias = 'Guild_nodeType'; labels = @('Guild')
      primaryKeyProperties = @('guild_id')
      properties = @(
        @{ name = 'guild_id'; type = 'INT' }
        @{ name = 'guild_name'; type = 'STRING' }
        @{ name = 'region'; type = 'STRING' }
      )
    }
    [ordered]@{
      alias = 'BuildSession_nodeType'; labels = @('BuildSession')
      primaryKeyProperties = @('session_id')
      properties = @(
        @{ name = 'session_id'; type = 'STRING' }
        @{ name = 'structure_type'; type = 'STRING' }
        @{ name = 'blocks_used'; type = 'INT' }
        @{ name = 'duration_min'; type = 'INT' }
        @{ name = 'session_date'; type = 'STRING' }
      )
    }
    [ordered]@{
      alias = 'World_nodeType'; labels = @('World')
      primaryKeyProperties = @('world_id')
      properties = @(
        @{ name = 'world_id'; type = 'STRING' }
        @{ name = 'world_name'; type = 'STRING' }
        @{ name = 'kind'; type = 'STRING' }
      )
    }
  )
  edgeTypes = @(
    [ordered]@{
      alias = 'memberOf_edgeType'; labels = @('memberOf')
      sourceNodeType = @{ alias = 'Player_nodeType' }
      destinationNodeType = @{ alias = 'Guild_nodeType' }
      properties = @()
    }
    [ordered]@{
      alias = 'performed_edgeType'; labels = @('performed')
      sourceNodeType = @{ alias = 'Player_nodeType' }
      destinationNodeType = @{ alias = 'BuildSession_nodeType' }
      properties = @()
    }
    [ordered]@{
      alias = 'builtIn_edgeType'; labels = @('builtIn')
      sourceNodeType = @{ alias = 'BuildSession_nodeType' }
      destinationNodeType = @{ alias = 'World_nodeType' }
      properties = @()
    }
  )
}

$dataSources = [ordered]@{
  '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/item/graphInstance/definition/dataSources/1.0.0/schema.json'
  dataSources = @(
    [ordered]@{ name = 'dim_players_all_Source'; type = 'DeltaTable'; properties = @{ path = "$base/dim_players_all" } }
    [ordered]@{ name = 'dim_guilds_Source'; type = 'DeltaTable'; properties = @{ path = "$base/dim_guilds" } }
    [ordered]@{ name = 'fact_build_sessions_Source'; type = 'DeltaTable'; properties = @{ path = "$base/fact_build_sessions" } }
    [ordered]@{ name = 'bronze_worlds_Source'; type = 'DeltaTable'; properties = @{ path = "$base/bronze_worlds" } }
  )
}

$graphDefinition = [ordered]@{
  '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/item/graphInstance/definition/graphDefinition/1.0.0/schema.json'
  nodeTables = @(
    [ordered]@{
      id = 'b1000000-0000-4000-9000-000000000001'
      nodeTypeAlias = 'Player_nodeType'
      dataSourceName = 'dim_players_all_Source'
      propertyMappings = @(
        @{ propertyName = 'player_id'; sourceColumn = 'player_id' }
        @{ propertyName = 'player_name'; sourceColumn = 'player_name' }
        @{ propertyName = 'guild_id'; sourceColumn = 'guild_id' }
        @{ propertyName = 'blocks_placed'; sourceColumn = 'blocks_placed' }
        @{ propertyName = 'blocks_dug'; sourceColumn = 'blocks_dug' }
        @{ propertyName = 'xp'; sourceColumn = 'xp' }
        @{ propertyName = 'quests_completed'; sourceColumn = 'quests_completed' }
      )
    }
    [ordered]@{
      id = 'b1000000-0000-4000-9000-000000000004'
      nodeTypeAlias = 'Guild_nodeType'
      dataSourceName = 'dim_guilds_Source'
      propertyMappings = @(
        @{ propertyName = 'guild_id'; sourceColumn = 'guild_id' }
        @{ propertyName = 'guild_name'; sourceColumn = 'guild_name' }
        @{ propertyName = 'region'; sourceColumn = 'region' }
      )
    }
    [ordered]@{
      id = 'b1000000-0000-4000-9000-000000000005'
      nodeTypeAlias = 'BuildSession_nodeType'
      dataSourceName = 'fact_build_sessions_Source'
      propertyMappings = @(
        @{ propertyName = 'session_id'; sourceColumn = 'session_id' }
        @{ propertyName = 'structure_type'; sourceColumn = 'structure_type' }
        @{ propertyName = 'blocks_used'; sourceColumn = 'blocks_used' }
        @{ propertyName = 'duration_min'; sourceColumn = 'duration_min' }
        @{ propertyName = 'session_date'; sourceColumn = 'session_date' }
      )
    }
    [ordered]@{
      id = 'b1000000-0000-4000-9000-000000000002'
      nodeTypeAlias = 'World_nodeType'
      dataSourceName = 'bronze_worlds_Source'
      propertyMappings = @(
        @{ propertyName = 'world_id'; sourceColumn = 'id' }
        @{ propertyName = 'world_name'; sourceColumn = 'name' }
        @{ propertyName = 'kind'; sourceColumn = 'kind' }
      )
    }
  )
  edgeTables = @(
    [ordered]@{
      id = 'b1000000-0000-4000-9000-000000000006'
      edgeTypeAlias = 'memberOf_edgeType'
      dataSourceName = 'dim_players_all_Source'
      sourceNodeKeyColumns = @('player_id')
      destinationNodeKeyColumns = @('guild_id')
      propertyMappings = @()
    }
    [ordered]@{
      id = 'b1000000-0000-4000-9000-000000000007'
      edgeTypeAlias = 'performed_edgeType'
      dataSourceName = 'fact_build_sessions_Source'
      sourceNodeKeyColumns = @('player_id')
      destinationNodeKeyColumns = @('session_id')
      propertyMappings = @()
    }
    [ordered]@{
      id = 'b1000000-0000-4000-9000-000000000003'
      edgeTypeAlias = 'builtIn_edgeType'
      dataSourceName = 'fact_build_sessions_Source'
      sourceNodeKeyColumns = @('session_id')
      destinationNodeKeyColumns = @('world_id')
      propertyMappings = @()
    }
  )
}

$styling = [ordered]@{
  '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/item/graphInstance/definition/stylingConfiguration/1.0.0/schema.json'
  modelLayout = [ordered]@{
    positions = [ordered]@{
      Player_nodeType = @{ x = 200; y = 300 }
      Guild_nodeType = @{ x = 200; y = 100 }
      BuildSession_nodeType = @{ x = 600; y = 300 }
      World_nodeType = @{ x = 900; y = 300 }
    }
    styles = [ordered]@{
      Player_nodeType = @{ size = 30 }
      Guild_nodeType = @{ size = 30 }
      BuildSession_nodeType = @{ size = 30 }
      World_nodeType = @{ size = 30 }
      memberOf_edgeType = @{ size = 30 }
      performed_edgeType = @{ size = 30 }
      builtIn_edgeType = @{ size = 30 }
    }
    pan = @{ x = 0.0; y = 0.0 }
    zoomLevel = 1.0
  }
  visualFormat = $null
  scenario = 'Ontology'
}

$graphSettings = [ordered]@{
  '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/item/graphIndex/definition/graphSettings/1.0.0/schema.json'
}

$platform = [ordered]@{
  '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json'
  metadata = [ordered]@{ type = 'GraphModel'; displayName = 'isle_ontology_graph' }
  config = [ordered]@{ version = '2.0'; logicalId = '00000000-0000-0000-0000-000000000000' }
}

$parts = @(
  ToPart 'graphType.json' $graphType
  ToPart 'dataSources.json' $dataSources
  ToPart 'graphDefinition.json' $graphDefinition
  ToPart 'stylingConfiguration.json' $styling
  ToPart 'graphSettings.json' $graphSettings
  ToPart '.platform' $platform
)

$t = az account get-access-token --resource https://api.fabric.microsoft.com --query accessToken -o tsv
$h = @{ Authorization = "Bearer $t"; 'Content-Type' = 'application/json' }
$body = @{ definition = @{ parts = $parts } } | ConvertTo-Json -Depth 14

$resp = Invoke-WebRequest -Method Post -Uri "https://api.fabric.microsoft.com/v1/workspaces/$ws/items/$graph/updateDefinition?updateMetadata=True" -Headers $h -Body $body -UseBasicParsing
Write-Output "updateDefinition: $($resp.StatusCode)"
$opId = $resp.Headers['x-ms-operation-id']
if ($opId) {
  do { Start-Sleep -Seconds 5; $op = Invoke-RestMethod -Uri "https://api.fabric.microsoft.com/v1/operations/$opId" -Headers $h } while ($op.status -in @('Running','NotStarted'))
  Write-Output "update op: $($op.status)"
  if ($op.status -eq 'Failed') { $op.error | ConvertTo-Json -Depth 6; exit 1 }
}

# Trigger the data load (updateDefinition may auto-trigger one — retry politely).
$jid = $null
for ($a = 0; $a -lt 12; $a++) {
  try {
    $run = Invoke-WebRequest -Method Post -Uri "https://api.fabric.microsoft.com/v1/workspaces/$ws/items/$graph/jobs/instances?jobType=RefreshGraph" -Headers $h -Body '{}' -UseBasicParsing
    $jid = $run.Headers['Location'] -replace '.*instances/',''
    break
  } catch {
    Write-Output "refresh trigger retry ($a): already in progress?"
    Start-Sleep -Seconds 20
  }
}
if ($jid) {
  Write-Output "RefreshGraph job: $jid"
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Seconds 10
    $r = Invoke-RestMethod -Uri "https://api.fabric.microsoft.com/v1/workspaces/$ws/items/$graph/jobs/instances/$jid" -Headers $h
    if ($r.status -in @('Completed','Failed')) { break }
  }
  Write-Output "RefreshGraph: $($r.status)"
  if ($r.failureReason) { $r.failureReason | ConvertTo-Json -Depth 5 }
}
$gm = Invoke-RestMethod -Uri "https://api.fabric.microsoft.com/v1/workspaces/$ws/graphModels/$graph" -Headers $h
Write-Output ("properties: " + ($gm.properties | ConvertTo-Json -Depth 5 -Compress))
