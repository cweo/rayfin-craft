<#
.SYNOPSIS
  Pause, resume, inspect, or rescale the demo Fabric capacity.
  A paused (suspended) capacity stops all compute billing.

.EXAMPLE
  ./capacity.ps1 -Action suspend -SubscriptionId <guid>
  ./capacity.ps1 -Action resume  -SubscriptionId <guid>
  ./capacity.ps1 -Action status  -SubscriptionId <guid>
  ./capacity.ps1 -Action scale   -SubscriptionId <guid> -Sku F4
#>
param(
  [Parameter(Mandatory = $true)] [ValidateSet('suspend', 'resume', 'status', 'scale')] [string] $Action,
  [Parameter(Mandatory = $true)] [string] $SubscriptionId,
  [string] $ResourceGroup = 'rg-rayfin-craft-demo',
  [string] $CapacityName = 'rayfincraftf8',
  [string] $Sku = 'F8'
)

$ErrorActionPreference = 'Stop'
az account set --subscription $SubscriptionId

$id = "/subscriptions/$SubscriptionId/resourceGroups/$ResourceGroup/providers/Microsoft.Fabric/capacities/$CapacityName"

switch ($Action) {
  'suspend' {
    az rest --method post --url "https://management.azure.com$id/suspend?api-version=2023-11-01"
    Write-Host "Capacity '$CapacityName' suspended — compute billing stopped."
  }
  'resume' {
    az rest --method post --url "https://management.azure.com$id/resume?api-version=2023-11-01"
    Write-Host "Capacity '$CapacityName' resuming — allow a minute before using the app."
  }
  'status' {
    az resource show --ids $id --query '{name:name, sku:sku.name, state:properties.state, location:location}' --output table
  }
  'scale' {
    az resource update --ids $id --set "sku.name=$Sku" --output none
    Write-Host "Capacity '$CapacityName' rescaled to $Sku."
  }
}
