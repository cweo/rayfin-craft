# Infra: Fabric F8 capacity for Rayfin Craft

Azure IaC for the Microsoft Fabric capacity that backs the
[Fabric App demo](../rayfin-craft/README.md). Fabric Apps services (SQL DB,
GraphQL, auth, static hosting) consume Capacity Units (CU) from this capacity.

## What gets deployed

| Resource | Value |
|---|---|
| `Microsoft.Fabric/capacities` | SKU **F8** (8 CU), tier `Fabric`, API `2023-11-01` |
| Resource group | `rg-rayfin-craft-demo` (default) |
| Region | `westeurope` (default) — **must** be a Fabric Apps (preview) region |

### Region constraint (checked 2026-07-15)

Fabric Apps (preview) is **not** available in every Fabric region. Confirmed
supported (per [region availability](https://learn.microsoft.com/en-us/fabric/admin/region-availability)):
`westeurope`, `francecentral`, `norwayeast`, `swedencentral`,
`switzerlandnorth`, `italynorth`, `centralus`, `northcentralus`, `westus`,
`westus2`. Notably **not** available: `eastus`, `eastus2`, `westus3`,
`northeurope`, `uksouth`, `germanywestcentral`. The Bicep template enforces
this with an `@allowed` list.

> The capacity region does not have to match your tenant's home region
> (multi-geo is supported), but keep app + capacity in one region for the demo.

## Deploy

```powershell
az login
./deploy.ps1 -SubscriptionId <sub-guid> -AdminUpn you@yourtenant.com
# options: -Location francecentral -Sku F8 -ResourceGroup rg-... -CapacityName rayfincraftf8
```

Then two portal steps the ARM deployment cannot do:

1. **Enable the workload** (tenant admin, one-time):
   [Fabric admin portal](https://app.fabric.microsoft.com/admin-portal) →
   *Tenant settings* → **Fabric Apps (preview)** → Enabled (org or security group).
2. **Assign a workspace to the capacity**: workspace → *Workspace settings* →
   *License info* → license mode **Fabric capacity** → pick `rayfincraftf8`.

Finally deploy the app from [`../rayfin-craft/`](../rayfin-craft/):

```bash
npx rayfin up
```

## Cost (retail, West Europe, checked 2026-07-15)

Fabric F SKUs bill **per CU-hour** while the capacity is running
(pay-as-you-go meter: *Compute Pool Capacity Usage CU* ≈ **$0.22/CU-hour**).

| SKU | CU | $/hour | $/month (24×7) | $/month (8h × 22 workdays) |
|---|---|---|---|---|
| F2 | 2 | $0.44 | ~$321 | ~$77 |
| F4 | 4 | $0.88 | ~$642 | ~$155 |
| **F8** | **8** | **$1.76** | **~$1,285** | **~$310** |
| F16 | 16 | $3.52 | ~$2,570 | ~$620 |

Cost controls:

- **Pause when idle** — a suspended capacity stops all CU billing
  (OneLake storage, pennies for this demo, bills separately):

  ```powershell
  ./capacity.ps1 -Action suspend -SubscriptionId <sub-guid>
  ./capacity.ps1 -Action resume  -SubscriptionId <sub-guid>
  ./capacity.ps1 -Action status  -SubscriptionId <sub-guid>
  ```

- **Scale in place** — SKU can be changed without redeploying:

  ```powershell
  ./capacity.ps1 -Action scale -SubscriptionId <sub-guid> -Sku F4
  ```

- Reservation pricing (~41% off) exists but is pointless for a demo.

### Why F8?

An F8 gives comfortable headroom for the demo's load profile — each connected
player issues ~2 light GraphQL queries/second (block-event delta + presence)
plus ~1 row update/second, all hitting the app's SQL database — while also
absorbing portal query-editor sessions and Fabric's bursting/smoothing.
A 2–5 player demo would likely also fit on F2/F4; since the SKU rescales
in place and the capacity pauses to $0, starting at F8 is a safe default
you can tune down after watching the
[Capacity Metrics app](https://learn.microsoft.com/en-us/fabric/enterprise/metrics-app).

## Files

```text
infra/
├── main.bicep        # Microsoft.Fabric/capacities (F8) + region guardrails
├── main.bicepparam   # Example parameters — set your admin UPN
├── deploy.ps1        # az group create + deployment + next-steps guide
└── capacity.ps1      # suspend / resume / status / scale helpers
```
