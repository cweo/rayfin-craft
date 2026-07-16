<#
.SYNOPSIS
  Tear down the Rayfin Craft Fabric backend for a clean from-scratch redeploy.

.DESCRIPTION
  Deletes the workspace (and therefore every child item: the Rayfin AppBackend,
  the app SQL DB with ALL user game history, the lakehouse + shortcuts,
  notebooks, semantic model, data agents, ontology + companion graph). This is
  IRREVERSIBLE.

  PRESERVES (by design — these are not workspace children):
    * the Entra app registration used for Fabric SSO
    * the Fabric capacity (F8) — pause it separately with infra/capacity.ps1
    * tenant preview toggles (data agent / ontology / GraphQL)

  Default is a dry run. Pass -Execute to actually delete, and you must also
  type the workspace name at the confirmation prompt.

.EXAMPLE
  ./teardown-fabric.ps1 -WorkspaceName rayfin-craft-demo            # dry run
.EXAMPLE
  ./teardown-fabric.ps1 -WorkspaceName rayfin-craft-demo -Execute  # real delete
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$WorkspaceName,
  [switch]$Execute,
  [switch]$ItemsOnly   # delete items but keep the (empty) workspace + capacity binding
)

$ErrorActionPreference = 'Stop'
$api = 'https://api.fabric.microsoft.com/v1'
$t = az account get-access-token --resource https://api.fabric.microsoft.com --query accessToken -o tsv 2>$null
if (-not $t) { throw "az not logged in. Run: az login" }
$h = @{ Authorization = "Bearer $t"; 'Content-Type' = 'application/json' }

$wss = Invoke-RestMethod -Uri "$api/workspaces" -Headers $h
$ws = $wss.value | Where-Object displayName -eq $WorkspaceName | Select-Object -First 1
if (-not $ws) { throw "Workspace '$WorkspaceName' not found." }
$wsId = $ws.id

$items = (Invoke-RestMethod -Uri "$api/workspaces/$wsId/items" -Headers $h).value
Write-Host "`nWorkspace '$WorkspaceName' ($wsId) contains $($items.Count) items:" -ForegroundColor Cyan
$items | Sort-Object type, displayName | ForEach-Object { "  {0,-14} {1}" -f $_.type, $_.displayName }

Write-Host "`nPRESERVED: Entra app registration, F8 capacity, tenant preview toggles." -ForegroundColor Yellow

if (-not $Execute) {
  Write-Host "`nDry run — nothing deleted. Re-run with -Execute to proceed." -ForegroundColor Green
  return
}

$confirm = Read-Host "`nType the workspace name '$WorkspaceName' to CONFIRM deletion"
if ($confirm -ne $WorkspaceName) { Write-Host "Mismatch — aborted." -ForegroundColor Red; return }

if ($ItemsOnly) {
  # Delete children individually; leave the workspace + capacity in place.
  # Order: dependents before sources (agents/model/graph before lakehouse/db),
  # but Fabric tolerates arbitrary order for item DELETE, so just skip AppBackend
  # last isn't required — delete everything except keep going on errors.
  $order = 'DataAgent', 'Report', 'SemanticModel', 'GraphModel', 'Ontology',
           'Notebook', 'Lakehouse', 'SQLEndpoint', 'SQLDatabase', 'AppBackend'
  foreach ($type in $order) {
    foreach ($it in ($items | Where-Object type -eq $type)) {
      try {
        Invoke-RestMethod -Method Delete -Uri "$api/workspaces/$wsId/items/$($it.id)" -Headers $h | Out-Null
        Write-Host "  deleted $type $($it.displayName)"
      } catch { Write-Host "  skip   $type $($it.displayName): $($_.Exception.Message)" -ForegroundColor DarkYellow }
    }
  }
  Write-Host "`nItems deleted; workspace + capacity preserved." -ForegroundColor Green
} else {
  Invoke-RestMethod -Method Delete -Uri "$api/workspaces/$wsId" -Headers $h | Out-Null
  Write-Host "`nWorkspace deleted." -ForegroundColor Green
}

Write-Host "Next: recreate the workspace, assign capacity, deploy the app (npx rayfin up)," -ForegroundColor Cyan
Write-Host "then run provision-fabric.ps1 to rebuild the Living Isle backend." -ForegroundColor Cyan
