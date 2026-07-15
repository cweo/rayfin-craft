using './main.bicep'

// Fabric capacity resource name (lowercase letters/numbers only).
param capacityName = 'rayfincraftf8'

// Must be a Fabric Apps (preview) supported region — see main.bicep.
param location = 'westeurope'

// Start with F8 (8 CU) as agreed; scale in place later if needed.
param skuName = 'F8'

// REQUIRED: replace with the UPNs of the capacity admins.
param adminMembers = [
  'you@yourtenant.com'
]
