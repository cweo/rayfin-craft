# Projects the isle_ontology into its companion GraphModel: node/edge types,
# delta-table data sources, and property mappings — then triggers RefreshGraph.
$ErrorActionPreference = 'Stop'

$ws = '00000000-0000-0000-0000-000000000000'
$graph = 'c29f0950-c63a-4e70-ab2e-3c7a2fc1210f'
$lh = '00000000-0000-0000-0000-000000000000'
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
      primaryKeyProperties = @('user_id')
      properties = @(
        @{ name = 'user_id'; type = 'STRING' }
        @{ name = 'player_name'; type = 'STRING' }
        @{ name = 'blocks_placed'; type = 'INT' }
        @{ name = 'blocks_dug'; type = 'INT' }
        @{ name = 'worlds_visited'; type = 'INT' }
        @{ name = 'xp'; type = 'INT' }
        @{ name = 'quests_completed'; type = 'INT' }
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
      alias = 'builtIn_edgeType'; labels = @('builtIn')
      sourceNodeType = @{ alias = 'Player_nodeType' }
      destinationNodeType = @{ alias = 'World_nodeType' }
      properties = @()
    }
  )
}

$dataSources = [ordered]@{
  '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/item/graphInstance/definition/dataSources/1.0.0/schema.json'
  dataSources = @(
    [ordered]@{ name = 'gold_player_stats_Source'; type = 'DeltaTable'; properties = @{ path = "$base/gold_player_stats" } }
    [ordered]@{ name = 'bronze_worlds_Source'; type = 'DeltaTable'; properties = @{ path = "$base/bronze_worlds" } }
    [ordered]@{ name = 'silver_block_events_Source'; type = 'DeltaTable'; properties = @{ path = "$base/silver_block_events" } }
  )
}

$graphDefinition = [ordered]@{
  '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/item/graphInstance/definition/graphDefinition/1.0.0/schema.json'
  nodeTables = @(
    [ordered]@{
      id = 'b1000000-0000-4000-9000-000000000001'
      nodeTypeAlias = 'Player_nodeType'
      dataSourceName = 'gold_player_stats_Source'
      propertyMappings = @(
        @{ propertyName = 'user_id'; sourceColumn = 'user_id' }
        @{ propertyName = 'player_name'; sourceColumn = 'player_name' }
        @{ propertyName = 'blocks_placed'; sourceColumn = 'blocks_placed' }
        @{ propertyName = 'blocks_dug'; sourceColumn = 'blocks_dug' }
        @{ propertyName = 'worlds_visited'; sourceColumn = 'worlds_visited' }
        @{ propertyName = 'xp'; sourceColumn = 'xp' }
        @{ propertyName = 'quests_completed'; sourceColumn = 'quests_completed' }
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
      id = 'b1000000-0000-4000-9000-000000000003'
      edgeTypeAlias = 'builtIn_edgeType'
      dataSourceName = 'silver_block_events_Source'
      sourceNodeKeyColumns = @('user_id')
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
      World_nodeType = @{ x = 600; y = 300 }
    }
    styles = [ordered]@{
      Player_nodeType = @{ size = 30 }
      World_nodeType = @{ size = 30 }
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

# Trigger the data load.
$run = Invoke-WebRequest -Method Post -Uri "https://api.fabric.microsoft.com/v1/workspaces/$ws/items/$graph/jobs/instances?jobType=RefreshGraph" -Headers $h -Body '{}' -UseBasicParsing
$jid = $run.Headers['Location'] -replace '.*instances/',''
Write-Output "RefreshGraph job: $jid"
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Seconds 10
  $r = Invoke-RestMethod -Uri "https://api.fabric.microsoft.com/v1/workspaces/$ws/items/$graph/jobs/instances/$jid" -Headers $h
  if ($r.status -in @('Completed','Failed')) { break }
}
Write-Output "RefreshGraph: $($r.status)"
if ($r.failureReason) { $r.failureReason | ConvertTo-Json -Depth 5 }
$gm = Invoke-RestMethod -Uri "https://api.fabric.microsoft.com/v1/workspaces/$ws/graphModels/$graph" -Headers $h
Write-Output ("properties: " + ($gm.properties | ConvertTo-Json -Depth 5 -Compress))
