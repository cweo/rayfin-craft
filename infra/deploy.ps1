<#
.SYNOPSIS
  Deploys the Microsoft Fabric F8 capacity for the Rayfin Craft demo.

.EXAMPLE
  ./deploy.ps1 -SubscriptionId <guid>
  ./deploy.ps1 -SubscriptionId <guid> -Location francecentral -Sku F8

.NOTES
  The capacity admin is auto-resolved from the signed-in Azure account
  (az ad signed-in-user). Run 'az login' as that user first.
#>
param(
  [Parameter(Mandatory = $true)] [string] $SubscriptionId,
  [string] $ResourceGroup = 'rg-rayfin-craft-demo',
  [string] $Location = 'westeurope',
  [string] $CapacityName = 'rayfincraftf8',
  [string] $WorkspaceName = 'rayfin-craft-demo',
  [string] $Sku = 'F8'
)

$ErrorActionPreference = 'Stop'

az account set --subscription $SubscriptionId

Write-Host "Resolving capacity admin from the signed-in Azure account..."
$adminUpn = az ad signed-in-user show --query userPrincipalName --output tsv
if (-not $adminUpn) { $adminUpn = az ad signed-in-user show --query id --output tsv }
if (-not $adminUpn) {
  throw "Could not resolve the signed-in user. Run 'az login' as the capacity admin (or deploy main.bicep directly with an explicit adminMembers value)."
}
Write-Host "Capacity admin: $adminUpn"

Write-Host "Creating resource group '$ResourceGroup' in $Location..."
az group create --name $ResourceGroup --location $Location --output none

Write-Host "Deploying Fabric capacity '$CapacityName' ($Sku)..."
$paramsFile = Join-Path ([System.IO.Path]::GetTempPath()) "rayfin-craft-capacity-params.json"
@{
  '$schema'      = 'https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#'
  contentVersion = '1.0.0.0'
  parameters     = @{
    capacityName = @{ value = $CapacityName }
    location     = @{ value = $Location }
    skuName      = @{ value = $Sku }
    adminMembers = @{ value = @($adminUpn) }
  }
} | ConvertTo-Json -Depth 6 | Set-Content -Path $paramsFile -Encoding utf8

az deployment group create `
  --resource-group $ResourceGroup `
  --template-file "$PSScriptRoot/main.bicep" `
  --parameters "@$paramsFile" `
  --query 'properties.outputs' --output json
if ($LASTEXITCODE -ne 0) { throw "Deployment failed." }
Remove-Item $paramsFile -ErrorAction SilentlyContinue

# ---------------------------------------------------------------------------
# Fabric data plane: create the workspace and bind it to the capacity.
# ARM deploys the capacity but cannot create a workspace or set its license
# mode, so these run through the Fabric REST API using the signed-in user's
# Fabric token (that user was just made a capacity admin above).
# ---------------------------------------------------------------------------
$fabricApi = 'https://api.fabric.microsoft.com/v1'
$fabricToken = az account get-access-token --resource https://api.fabric.microsoft.com --query accessToken --output tsv
if (-not $fabricToken) { throw "Could not acquire a Fabric API token. Run 'az login' and retry." }
$fabricHeaders = @{ Authorization = "Bearer $fabricToken"; 'Content-Type' = 'application/json' }

Write-Host "Resolving Fabric capacity id for '$CapacityName'..."
$capacityGuid = $null
for ($i = 0; $i -lt 10 -and -not $capacityGuid; $i++) {
  $caps = Invoke-RestMethod -Method Get -Uri "$fabricApi/capacities" -Headers $fabricHeaders
  $cap = $caps.value | Where-Object { $_.displayName -eq $CapacityName } | Select-Object -First 1
  if ($cap) { $capacityGuid = $cap.id } else { Start-Sleep 6 }
}
if (-not $capacityGuid) {
  throw "Capacity '$CapacityName' is not visible in Fabric yet. Wait a minute and re-run — the ARM capacity exists; only the Fabric binding is pending."
}

Write-Host "Ensuring workspace '$WorkspaceName' exists..."
$wss = Invoke-RestMethod -Method Get -Uri "$fabricApi/workspaces" -Headers $fabricHeaders
$ws = $wss.value | Where-Object { $_.displayName -eq $WorkspaceName } | Select-Object -First 1
if (-not $ws) {
  $ws = Invoke-RestMethod -Method Post -Uri "$fabricApi/workspaces" -Headers $fabricHeaders -Body (@{ displayName = $WorkspaceName } | ConvertTo-Json)
  Write-Host "  created workspace $($ws.id)"
} else {
  Write-Host "  exists $($ws.id)"
}

Write-Host "Assigning workspace '$WorkspaceName' to capacity '$CapacityName'..."
try {
  Invoke-RestMethod -Method Post -Uri "$fabricApi/workspaces/$($ws.id)/assignToCapacity" -Headers $fabricHeaders -Body (@{ capacityId = $capacityGuid } | ConvertTo-Json) | Out-Null
  Write-Host "  workspace bound to capacity (Fabric capacity license mode)."
} catch {
  throw "assignToCapacity failed: $($_.Exception.Message). You are set as a capacity admin; ensure the capacity state is Active, then re-run."
}

Write-Host @"

Capacity + workspace ready.
  Capacity : $CapacityName ($Sku)
  Workspace: $WorkspaceName  (created and bound to the capacity)

Remaining one-time step (tenant admin, Fabric portal — cannot be scripted):
 - Admin portal > Tenant settings > 'Fabric Apps (preview)' > Enabled.

Then deploy the app:
 - cd ../rayfin-craft && npm ci && npx rayfin up -w $WorkspaceName   (sign in; -w targets the workspace, no prompt)

Cost control: this capacity bills per hour while running.
Pause it when idle:   ./capacity.ps1 -Action suspend -SubscriptionId $SubscriptionId -ResourceGroup $ResourceGroup -CapacityName $CapacityName
"@
