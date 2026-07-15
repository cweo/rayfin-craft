// Microsoft Fabric capacity for the Rayfin Craft demo.
//
// Fabric Apps (preview) is only available in a subset of Fabric regions —
// the allowed list below was verified against
// https://learn.microsoft.com/en-us/fabric/admin/region-availability
// on 2026-07-15 (regions whose "Unavailable Fabric features" column does
// NOT list "Fabric App (preview)"). Re-check before adding regions.

@description('Name of the Fabric capacity. Lowercase letters and numbers, must start with a letter, 3-63 chars.')
@minLength(3)
@maxLength(63)
param capacityName string

@description('Region for the capacity. Must support Fabric Apps (preview).')
@allowed([
  // Europe
  'westeurope'
  'francecentral'
  'norwayeast'
  'swedencentral'
  'switzerlandnorth'
  'italynorth'
  // Americas
  'centralus'
  'northcentralus'
  'westus'
  'westus2'
])
param location string = 'westeurope'

@description('Capacity SKU. F8 = 8 Capacity Units. Can be scaled up/down in place later.')
@allowed([
  'F2'
  'F4'
  'F8'
  'F16'
  'F32'
  'F64'
])
param skuName string = 'F8'

@description('Capacity administrators: Entra user UPNs (user@contoso.com) and/or service principal object IDs.')
param adminMembers array

@description('Resource tags.')
param tags object = {
  project: 'rayfin-gaming-demo'
  purpose: 'fabric-apps-demo'
}

resource capacity 'Microsoft.Fabric/capacities@2023-11-01' = {
  name: capacityName
  location: location
  sku: {
    name: skuName
    tier: 'Fabric'
  }
  properties: {
    administration: {
      members: adminMembers
    }
  }
  tags: tags
}

output capacityId string = capacity.id
output capacityName string = capacity.name
output capacityState string = capacity.properties.state
