<#
.SYNOPSIS
  Deploys the Microsoft Fabric F8 capacity for the Rayfin Craft demo.

.EXAMPLE
  ./deploy.ps1 -SubscriptionId <guid> -AdminUpn you@yourtenant.com
  ./deploy.ps1 -SubscriptionId <guid> -AdminUpn you@yourtenant.com -Location francecentral -Sku F8
#>
param(
  [Parameter(Mandatory = $true)] [string] $SubscriptionId,
  [Parameter(Mandatory = $true)] [string] $AdminUpn,
  [string] $ResourceGroup = 'rg-rayfin-craft-demo',
  [string] $Location = 'westeurope',
  [string] $CapacityName = 'rayfincraftf8',
  [string] $Sku = 'F8'
)

$ErrorActionPreference = 'Stop'

az account set --subscription $SubscriptionId

Write-Host "Creating resource group '$ResourceGroup' in $Location..."
az group create --name $ResourceGroup --location $Location --output none

Write-Host "Deploying Fabric capacity '$CapacityName' ($Sku)..."
az deployment group create `
  --resource-group $ResourceGroup `
  --template-file "$PSScriptRoot/main.bicep" `
  --parameters capacityName=$CapacityName location=$Location skuName=$Sku "adminMembers=[`"$AdminUpn`"]" `
  --query 'properties.outputs' --output json

Write-Host @"

Capacity deployed. Remaining one-time steps (Fabric portal):
 1. Tenant admin: Admin portal > Tenant settings > 'Fabric Apps (preview)' > Enabled.
 2. Create (or open) a workspace > Workspace settings > License info >
    assign it to capacity '$CapacityName' (Fabric capacity license mode).
 3. From rayfin-craft/: npx rayfin up   (sign in, pick that workspace)

Cost control: this capacity bills per hour while running.
Pause it when idle:   ./capacity.ps1 -Action suspend -SubscriptionId $SubscriptionId -ResourceGroup $ResourceGroup -CapacityName $CapacityName
"@
