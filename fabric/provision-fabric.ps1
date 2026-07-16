<#
.SYNOPSIS
  Provision the ENTIRE "Living Isle" Fabric backend behind Rayfin Craft, from
  code. Idempotent (get-or-create everywhere) so it doubles as a redeploy tool.

.DESCRIPTION
  Codifies fabric/README.md "Order of operations" as real REST calls. Creates:
  lakehouse + 5 bronze shortcuts to the app SQL DB's OneLake replica, imports &
  runs the medallion + seed notebooks, deploys the isle_gold_model semantic
  model from the committed TMDL, creates the two data agents + the ontology
  (whose companion lakehouse + graph are auto-provisioned), pushes the ontology
  and graph definitions, configures + verifies the agents, and finally writes
  VITE_FABRIC_GOLD_MODEL_ID into rayfin-craft/.env.production.local so the app's
  LIVE screens bind to the freshly created model.

  Run AFTER the Rayfin app (`npx rayfin up`) exists, because bronze shortcuts
  target the app's SQL DB replica.

.PREREQUISITES (cannot be set with a workspace-admin token — one-time, tenant admin)
  - Fabric capacity assigned to the workspace (F2+; F8 used here).
  - Tenant preview toggles ON: "Fabric data agent", "Ontology (preview)".
  See fabric/README.md and the release runbook for details.

.EXAMPLE
  ./provision-fabric.ps1 -WorkspaceName rayfin-craft-demo
.EXAMPLE
  ./provision-fabric.ps1 -WorkspaceName rayfin-craft-demo -DiscoverOnly   # non-destructive
#>
[CmdletBinding()]
param(
  [string]$WorkspaceName,
  [string]$WorkspaceId,
  [string]$SqlDbNamePrefix = 'rayfin-craft',
  [string]$LakehouseName   = 'isle_lakehouse',
  [string]$GoldModelName   = 'isle_gold_model',
  [string]$GoldAgentName   = 'gold-agent',
  [string]$OntologyAgentName = 'ontology-agent',
  [string]$OntologyName    = 'isle_ontology',
  [string]$RepoRoot        = (Resolve-Path (Join-Path $PSScriptRoot '..')),
  [switch]$SkipRuns,        # create items but don't execute notebooks
  [switch]$DiscoverOnly     # read-only: resolve + report what exists, create nothing
)

$ErrorActionPreference = 'Stop'
$api = 'https://api.fabric.microsoft.com/v1'

# ---------------------------------------------------------------------------
# REST helpers
# ---------------------------------------------------------------------------
function Get-Token {
  $t = az account get-access-token --resource https://api.fabric.microsoft.com --query accessToken -o tsv 2>$null
  if (-not $t) { throw "az not logged in. Run: az login" }
  return $t
}
$script:Token = Get-Token
function Headers { @{ Authorization = "Bearer $($script:Token)"; 'Content-Type' = 'application/json' } }

function Invoke-Fabric {
  param([string]$Method, [string]$Path, $Body, [switch]$Raw)
  $uri = if ($Path -match '^https?://') { $Path } else { "$api/$($Path.TrimStart('/'))" }
  $json = if ($Body) { $Body | ConvertTo-Json -Depth 40 } else { $null }
  $resp = Invoke-WebRequest -Method $Method -Uri $uri -Headers (Headers) -Body $json -UseBasicParsing
  # 202 => long-running operation; poll to completion
  if ($resp.StatusCode -eq 202) {
    $opId = @($resp.Headers['x-ms-operation-id'])[0]
    if ($opId) {
      do {
        Start-Sleep 3
        $op = Invoke-RestMethod -Uri "$api/operations/$opId" -Headers (Headers)
      } while ($op.status -in @('Running', 'NotStarted'))
      if ($op.status -ne 'Succeeded') { throw "Operation $opId failed: $($op | ConvertTo-Json -Depth 6)" }
      try { return Invoke-RestMethod -Uri "$api/operations/$opId/result" -Headers (Headers) } catch { return $null }
    }
  }
  if ($Raw) { return $resp }
  if ($resp.Content) { return $resp.Content | ConvertFrom-Json }
  return $null
}

function Get-ItemByName {
  param([string]$Ws, [string]$Type, [string]$Name)
  $r = Invoke-RestMethod -Uri "$api/workspaces/$Ws/items?type=$Type" -Headers (Headers)
  return ($r.value | Where-Object displayName -eq $Name | Select-Object -First 1)
}
function Get-ItemByPrefix {
  param([string]$Ws, [string]$Type, [string]$Prefix)
  $r = Invoke-RestMethod -Uri "$api/workspaces/$Ws/items?type=$Type" -Headers (Headers)
  return ($r.value | Where-Object { $_.displayName -like "$Prefix*" } | Select-Object -First 1)
}
function ToB64([string]$s) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s)) }

# ---------------------------------------------------------------------------
# Phase 0 — resolve workspace
# ---------------------------------------------------------------------------
Write-Host "`n== Phase 0: workspace ==" -ForegroundColor Cyan
if (-not $WorkspaceId) {
  if (-not $WorkspaceName) { throw "Provide -WorkspaceId or -WorkspaceName" }
  $wss = Invoke-RestMethod -Uri "$api/workspaces" -Headers (Headers)
  $wsObj = $wss.value | Where-Object displayName -eq $WorkspaceName | Select-Object -First 1
  if (-not $wsObj) { throw "Workspace '$WorkspaceName' not found (is it on capacity, and are you a member?)" }
  $WorkspaceId = $wsObj.id
}
Write-Host "  workspace = $WorkspaceId"

# App SQL DB (created by `npx rayfin up`) — bronze shortcuts target its replica.
$sqlDb = Get-ItemByPrefix -Ws $WorkspaceId -Type 'SQLDatabase' -Prefix $SqlDbNamePrefix
if (-not $sqlDb) { throw "No SQLDatabase starting '$SqlDbNamePrefix' — deploy the Rayfin app first (npx rayfin up)." }
$sqlProps = (Invoke-RestMethod -Uri "$api/workspaces/$WorkspaceId/SqlDatabases/$($sqlDb.id)" -Headers (Headers)).properties
Write-Host "  app SQL DB = $($sqlDb.id)  ($($sqlProps.databaseName))"

if ($DiscoverOnly) {
  Write-Host "`n== DiscoverOnly: existing items ==" -ForegroundColor Yellow
  $all = Invoke-RestMethod -Uri "$api/workspaces/$WorkspaceId/items" -Headers (Headers)
  $all.value | Sort-Object type, displayName | ForEach-Object { "  {0,-14} {1}" -f $_.type, $_.displayName }
  Write-Host "`nDiscoverOnly complete — nothing was created." -ForegroundColor Green
  return
}

# ---------------------------------------------------------------------------
# Phase 1 — lakehouse
# ---------------------------------------------------------------------------
Write-Host "`n== Phase 1: lakehouse '$LakehouseName' ==" -ForegroundColor Cyan
$lh = Get-ItemByName -Ws $WorkspaceId -Type 'Lakehouse' -Name $LakehouseName
if (-not $lh) {
  $lh = Invoke-Fabric POST "workspaces/$WorkspaceId/lakehouses" @{ displayName = $LakehouseName }
  Write-Host "  created lakehouse $($lh.id)"
} else { Write-Host "  exists $($lh.id)" }
$LakehouseId = $lh.id

# ---------------------------------------------------------------------------
# Phase 2 — bronze shortcuts to the SQL DB OneLake replica (zero-copy)
# ---------------------------------------------------------------------------
Write-Host "`n== Phase 2: bronze shortcuts ==" -ForegroundColor Cyan
$shortcutMap = @{
  bronze_worlds            = 'Tables/dbo/Worlds'
  bronze_users             = 'Tables/dbo/Users'
  bronze_questprogresses   = 'Tables/dbo/QuestProgresses'
  bronze_playerworldstates = 'Tables/dbo/PlayerWorldStates'
  bronze_blockevents       = 'Tables/dbo/BlockEvents'
}
foreach ($name in $shortcutMap.Keys) {
  $body = @{
    name   = $name
    path   = '/Tables'
    target = @{ type = 'OneLake'; oneLake = @{
      workspaceId = $WorkspaceId; itemId = $sqlDb.id; path = $shortcutMap[$name] } }
  }
  try {
    Invoke-Fabric POST "workspaces/$WorkspaceId/items/$LakehouseId/shortcuts" $body | Out-Null
    Write-Host "  + $name -> $($shortcutMap[$name])"
  } catch {
    if ($_.Exception.Response.StatusCode.value__ -eq 409) { Write-Host "  = $name (exists)" }
    else { throw }
  }
}

# ---------------------------------------------------------------------------
# Phase 3 — import notebooks (token substitution + schedules)
# ---------------------------------------------------------------------------
Write-Host "`n== Phase 3: notebooks ==" -ForegroundColor Cyan
$nbDir = Join-Path $PSScriptRoot 'notebooks'
$schedules = @{
  medallion_coldpath = 30    # minutes
  showcase_refresh   = 240
}
function Import-Notebook {
  param([string]$Name)
  $py = Get-Content (Join-Path $nbDir "$Name.py") -Raw
  $py = $py.Replace('__LAKEHOUSE_ID__', $LakehouseId).Replace('__WORKSPACE_ID__', $WorkspaceId)
  $parts = @(
    @{ path = 'notebook-content.py'; payload = (ToB64 $py); payloadType = 'InlineBase64' }
    @{ path = '.platform'; payloadType = 'InlineBase64'; payload = (ToB64 (@{
        '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json'
        metadata  = @{ type = 'Notebook'; displayName = $Name }
        config    = @{ version = '2.0'; logicalId = '00000000-0000-0000-0000-000000000000' }
      } | ConvertTo-Json -Depth 8)) }
  )
  if ($schedules.ContainsKey($Name)) {
    $sched = @{ '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/schedules/1.0.0/schema.json'
      schedules = @(@{ enabled = $true; jobType = 'Execute'; configuration = @{
        type = 'Cron'; startDateTime = (Get-Date -Format 'yyyy-MM-ddT00:00:00')
        endDateTime = '2027-12-31T23:59:00'; localTimeZoneId = 'W. Europe Standard Time'
        interval = $schedules[$Name] } }) }
    $parts += @{ path = '.schedules'; payloadType = 'InlineBase64'; payload = (ToB64 ($sched | ConvertTo-Json -Depth 8)) }
  }
  $existing = Get-ItemByName -Ws $WorkspaceId -Type 'Notebook' -Name $Name
  if ($existing) {
    Invoke-Fabric POST "workspaces/$WorkspaceId/notebooks/$($existing.id)/updateDefinition" @{ definition = @{ parts = $parts } } | Out-Null
    Write-Host "  ~ $Name (updated $($existing.id))"
    return $existing.id
  }
  $created = Invoke-Fabric POST "workspaces/$WorkspaceId/notebooks" @{ displayName = $Name; definition = @{ parts = $parts } }
  Write-Host "  + $Name ($($created.id))"
  return $created.id
}
function Import-Orchestrator {
  param([string]$Name, $Dag)
  $tmpl = Get-Content (Join-Path $PSScriptRoot 'notebooks\_orchestrate.py') -Raw
  $dagJson = $Dag | ConvertTo-Json -Depth 20
  $py = $tmpl.Replace('__LAKEHOUSE_ID__', $LakehouseId).Replace('__WORKSPACE_ID__', $WorkspaceId).Replace('__DAG_JSON__', $dagJson)
  $parts = @(
    @{ path = 'notebook-content.py'; payload = (ToB64 $py); payloadType = 'InlineBase64' }
    @{ path = '.platform'; payloadType = 'InlineBase64'; payload = (ToB64 (@{
        '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json'
        metadata  = @{ type = 'Notebook'; displayName = $Name }
        config    = @{ version = '2.0'; logicalId = '00000000-0000-0000-0000-000000000000' }
      } | ConvertTo-Json -Depth 8)) }
  )
  $existing = Get-ItemByName -Ws $WorkspaceId -Type 'Notebook' -Name $Name
  if ($existing) {
    Invoke-Fabric POST "workspaces/$WorkspaceId/notebooks/$($existing.id)/updateDefinition" @{ definition = @{ parts = $parts } } | Out-Null
    Write-Host "  ~ $Name (updated $($existing.id))"
    return $existing.id
  }
  $created = Invoke-Fabric POST "workspaces/$WorkspaceId/notebooks" @{ displayName = $Name; definition = @{ parts = $parts } }
  Write-Host "  + $Name ($($created.id))"
  return $created.id
}
$nbIds = @{}
foreach ($n in 'medallion_coldpath', 'synthetic_seed', 'agents_setup', 'verify_agents', 'showcase_refresh') {
  $nbIds[$n] = Import-Notebook -Name $n
}

# Shared-session orchestrators — run each notebook group in ONE Spark session
# (notebookutils.notebook.runMultiple) so we pay a single Spark cold start per
# group instead of one per notebook. showcase_refresh is primed one-shot here
# (RELAY_MINUTES=0 -> write results + skip the ~4h relay loop); the always-on
# relay runs via its 4h schedule + the background kick in Phase 7.
$dagData = @{
  activities       = @(
    @{ name = 'medallion_coldpath'; path = 'medallion_coldpath'; timeoutPerCellInSeconds = 1800 }
    @{ name = 'synthetic_seed'; path = 'synthetic_seed'; timeoutPerCellInSeconds = 1800; dependencies = @('medallion_coldpath') }
  )
  timeoutInSeconds = 43200
  concurrency      = 1
}
$dagAgents = @{
  activities       = @(
    @{ name = 'agents_setup'; path = 'agents_setup'; timeoutPerCellInSeconds = 1800 }
    @{ name = 'verify_agents'; path = 'verify_agents'; timeoutPerCellInSeconds = 1800; dependencies = @('agents_setup') }
    @{ name = 'showcase_refresh'; path = 'showcase_refresh'; timeoutPerCellInSeconds = 1800; args = @{ RELAY_MINUTES = 0 }; dependencies = @('verify_agents') }
  )
  timeoutInSeconds = 43200
  concurrency      = 1
}
$orchDataId = Import-Orchestrator '_orchestrate_data'   $dagData
$orchAgentsId = Import-Orchestrator '_orchestrate_agents' $dagAgents

# ---------------------------------------------------------------------------
# Phase 4 — run medallion + seed (gold tables must exist before the model)
# ---------------------------------------------------------------------------
function Invoke-NotebookRun {
  param([string]$NbId, [string]$NbName, [switch]$NoWait)
  $body = @{ executionData = @{ configuration = @{ defaultLakehouse = @{ id = $LakehouseId; name = $LakehouseName } } } }
  $resp = Invoke-Fabric POST "workspaces/$WorkspaceId/items/$NbId/jobs/instances?jobType=RunNotebook" $body -Raw
  $loc = @($resp.Headers['Location'])[0]
  if ($NoWait) { Write-Host "  submitted $NbName (background, not waiting)"; return }
  Write-Host "  running $NbName ..." -NoNewline
  do {
    Start-Sleep 10
    $inst = Invoke-RestMethod -Uri $loc -Headers (Headers)
  } while ($inst.status -in @('NotStarted', 'InProgress', 'Deduping'))
  Write-Host " $($inst.status)"
  if ($inst.status -ne 'Completed') { throw "$NbName run $($inst.status): $($inst.failureReason.message)" }
}
if (-not $SkipRuns) {
  Write-Host "`n== Phase 4: build gold + seed (1 shared Spark session) ==" -ForegroundColor Cyan
  Invoke-NotebookRun $orchDataId '_orchestrate_data (medallion_coldpath -> synthetic_seed)'
}

# ---------------------------------------------------------------------------
# Phase 5 — semantic model from committed TMDL (Direct Lake)
# ---------------------------------------------------------------------------
Write-Host "`n== Phase 5: semantic model '$GoldModelName' ==" -ForegroundColor Cyan
$smDir = Join-Path $PSScriptRoot 'semantic-model\isle_gold_model'
# The exported expressions.tmdl carries the OLD workspace/lakehouse source GUIDs;
# rewrite the OneLake source path to the freshly created ids.
$smParts = @()
Get-ChildItem -Recurse -File $smDir | ForEach-Object {
  $rel = $_.FullName.Substring($smDir.Length + 1).Replace('\', '/')
  $txt = Get-Content $_.FullName -Raw
  if ($rel -eq 'definition/expressions.tmdl') {
    $txt = $txt -replace 'onelake\.dfs\.fabric\.microsoft\.com/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}',
      "onelake.dfs.fabric.microsoft.com/$WorkspaceId/$LakehouseId"
  }
  $smParts += @{ path = $rel; payload = (ToB64 $txt); payloadType = 'InlineBase64' }
}
$sm = Get-ItemByName -Ws $WorkspaceId -Type 'SemanticModel' -Name $GoldModelName
if ($sm) {
  Invoke-Fabric POST "workspaces/$WorkspaceId/semanticModels/$($sm.id)/updateDefinition" @{ definition = @{ parts = $smParts } } | Out-Null
  Write-Host "  ~ updated $($sm.id)"
} else {
  $sm = Invoke-Fabric POST "workspaces/$WorkspaceId/semanticModels" @{ displayName = $GoldModelName; definition = @{ parts = $smParts } }
  Write-Host "  + created $($sm.id)"
}
$GoldModelId = $sm.id

# ---------------------------------------------------------------------------
# Phase 6 — data agents + ontology (companion lh + graph auto-provisioned)
# ---------------------------------------------------------------------------
Write-Host "`n== Phase 6: agents + ontology ==" -ForegroundColor Cyan
foreach ($agent in $GoldAgentName, $OntologyAgentName) {
  if (-not (Get-ItemByName -Ws $WorkspaceId -Type 'DataAgent' -Name $agent)) {
    Invoke-Fabric POST "workspaces/$WorkspaceId/items" @{ displayName = $agent; type = 'DataAgent' } | Out-Null
    Write-Host "  + agent $agent"
  } else { Write-Host "  = agent $agent" }
}
$ont = Get-ItemByName -Ws $WorkspaceId -Type 'Ontology' -Name $OntologyName
if (-not $ont) {
  $ont = Invoke-Fabric POST "workspaces/$WorkspaceId/items" @{ displayName = $OntologyName; type = 'Ontology' }
  Write-Host "  + ontology $($ont.id) (waiting for companion graph...)"
  Start-Sleep 20
} else { Write-Host "  = ontology $($ont.id)" }
$OntologyId = $ont.id
$graph = Get-ItemByPrefix -Ws $WorkspaceId -Type 'GraphModel' -Prefix 'isle_ontology_graph'
if (-not $graph) { throw "Companion GraphModel not found for ontology $OntologyId — retry after it provisions." }
$GraphId = $graph.id
Write-Host "  companion graph = $GraphId"

# push definitions (parameterized scripts)
$env:FABRIC_WORKSPACE_ID = $WorkspaceId
$env:FABRIC_LAKEHOUSE_ID = $LakehouseId
$env:FABRIC_ONTOLOGY_ID  = $OntologyId
$env:FABRIC_GRAPH_ID     = $GraphId
Write-Host "  pushing ontology definition..."
& (Join-Path $PSScriptRoot 'scripts\push-ontology.ps1')
Write-Host "  pushing graph definition (waits for queryReadiness=Full)..."
& (Join-Path $PSScriptRoot 'scripts\push-graph.ps1')

# ---------------------------------------------------------------------------
# Phase 7 — configure + verify agents, then showcase snapshot
# ---------------------------------------------------------------------------
if (-not $SkipRuns) {
  Write-Host "`n== Phase 7: configure + verify agents, snapshot (1 shared Spark session) ==" -ForegroundColor Cyan
  Invoke-NotebookRun $orchAgentsId '_orchestrate_agents (agents_setup -> verify_agents -> showcase one-shot)'
  # The always-on relay is NOT started by the deploy (it runs ~235 min).
  # showcase_refresh's own 4h schedule runs the relay; the deploy stays fast.
}

# ---------------------------------------------------------------------------
# Phase 8 — wire the gold model id into the app build
# ---------------------------------------------------------------------------
Write-Host "`n== Phase 8: wire app env ==" -ForegroundColor Cyan
$envFile = Join-Path $RepoRoot 'rayfin-craft\.env.production.local'
$line = "VITE_FABRIC_GOLD_MODEL_ID=$GoldModelId"
if (Test-Path $envFile) {
  $content = (Get-Content $envFile) | Where-Object { $_ -notmatch '^VITE_FABRIC_GOLD_MODEL_ID=' }
  ($content + $line) | Set-Content $envFile -Encoding utf8
} else {
  @("# Written by fabric/provision-fabric.ps1 — external Fabric item ids.", $line) | Set-Content $envFile -Encoding utf8
}
Write-Host "  wrote $envFile"

Write-Host "`n=========================================================" -ForegroundColor Green
Write-Host " Provisioning complete." -ForegroundColor Green
Write-Host "   workspace     : $WorkspaceId"
Write-Host "   lakehouse     : $LakehouseId"
Write-Host "   gold model    : $GoldModelId"
Write-Host "   ontology      : $OntologyId  (graph $GraphId)"
Write-Host " Next: cd rayfin-craft && npx rayfin up   (rebuilds static app with the new model id)"
Write-Host "=========================================================" -ForegroundColor Green
