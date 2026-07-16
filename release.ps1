<#
.SYNOPSIS
  One-command app + backend release for Rayfin Craft — everything after the
  one-time tenant-admin toggle.

.DESCRIPTION
  Chains the whole post-toggle deploy so you run ONE command instead of four:

    1. npm ci                          install deps (local 'rayfin' CLI)
    2. npx rayfin up -w <ws>           deploy the app + SQL DB + static hosting.
                                       The CLI auto-registers the live hosting
                                       URL as an allowed redirect URI (live POST
                                       to the backend + written to rayfin.yml),
                                       so no manual "paste the URL and redeploy"
                                       step is needed.
    3. fabric/provision-fabric.ps1     build the Living Isle backend; writes
                                       VITE_FABRIC_GOLD_MODEL_ID into
                                       rayfin-craft/.env.production.local.
    4. npx rayfin up -w <ws>           rebuild so the app's LIVE screens bind the
                                       freshly created gold model.

  Prereqs (done once, before this script):
    - infra/deploy.ps1 has created the F8 capacity + workspace (capacity bound).
    - Tenant admin enabled the preview toggles (Fabric Apps, Fabric data agent,
      Ontology). No token can flip these — it is the only manual gate.
    - `az login` done. The rayfin CLI will open a browser to sign in on its
      first step if there is no cached token.

.PARAMETER WorkspaceName
  Fabric workspace to deploy into. Must match the workspace infra/deploy.ps1
  created. Default: rayfin-craft-demo.

.PARAMETER SkipInstall
  Skip `npm ci` (use when dependencies are already installed).

.PARAMETER SkipAppDeploy
  Skip the app `rayfin up` (step 2). Combine with -SkipInstall to resume just the
  backend + rebuild after a mid-run failure (e.g. a Phase 4 retry):
  `./release.ps1 -SkipInstall -SkipAppDeploy`.

.PARAMETER SkipBackend
  Deploy the app only — skip provision-fabric.ps1 and the final rebuild. Handy
  for a quick app/schema redeploy without rebuilding the Living Isle backend.

.PARAMETER SkipRuns
  Pass-through to provision-fabric.ps1: create backend items but do not execute
  the notebooks (fast, partial backend).

.EXAMPLE
  ./release.ps1
.EXAMPLE
  ./release.ps1 -WorkspaceName rayfin-craft-demo
.EXAMPLE
  ./release.ps1 -SkipBackend        # app-only redeploy
#>
[CmdletBinding()]
param(
  [string]$WorkspaceName = 'rayfin-craft-demo',
  [switch]$SkipInstall,
  [switch]$SkipAppDeploy,
  [switch]$SkipBackend,
  [switch]$SkipRuns
)

$ErrorActionPreference = 'Stop'
$root   = $PSScriptRoot
$appDir = Join-Path $root 'rayfin-craft'
$fabDir = Join-Path $root 'fabric'

function Invoke-RayfinUp {
  param([Parameter(Mandatory)][string]$Label)
  Write-Host "`n== $Label ==" -ForegroundColor Cyan
  Push-Location $appDir
  try {
    npx rayfin up -w $WorkspaceName --yes
    if ($LASTEXITCODE -ne 0) { throw "rayfin up failed (exit $LASTEXITCODE)" }
  } finally { Pop-Location }
}

Write-Host "Rayfin Craft release -> workspace '$WorkspaceName'" -ForegroundColor Green

# 1. Install deps so the local 'rayfin' CLI resolves.
if (-not $SkipInstall) {
  Write-Host "`n== Installing app dependencies (npm ci) ==" -ForegroundColor Cyan
  Push-Location $appDir
  try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed (exit $LASTEXITCODE)" }
  } finally { Pop-Location }
}

# 2. Deploy app + SQL DB + static hosting. Also registers the hosting URL as a
#    redirect URI (live), so SSO accepts it immediately — no second deploy.
if (-not $SkipAppDeploy) {
  Invoke-RayfinUp -Label 'Deploying app + SQL DB + static hosting (rayfin up)'
}

if ($SkipBackend) {
  Write-Host "`nApp deployed. -SkipBackend set: skipped Living Isle backend + rebuild." -ForegroundColor Green
  Write-Host "Validate with the acceptance matrix in RELEASE.md (section C)." -ForegroundColor Green
  return
}

# 3. Living Isle backend (idempotent). Writes VITE_FABRIC_GOLD_MODEL_ID.
Write-Host "`n== Provisioning Living Isle backend (provision-fabric.ps1) — 20-40 min ==" -ForegroundColor Cyan
$provision = Join-Path $fabDir 'provision-fabric.ps1'
$provArgs  = @{ WorkspaceName = $WorkspaceName }
if ($SkipRuns) { $provArgs['SkipRuns'] = $true }
& $provision @provArgs
if ($LASTEXITCODE) { throw "provision-fabric.ps1 failed (exit $LASTEXITCODE)" }

# 4. Rebuild so the app binds the freshly created gold model.
Invoke-RayfinUp -Label 'Rebuilding app to pick up VITE_FABRIC_GOLD_MODEL_ID (rayfin up)'

Write-Host "`nRelease complete for workspace '$WorkspaceName'." -ForegroundColor Green
Write-Host "Validate with the acceptance matrix in RELEASE.md (section C)." -ForegroundColor Green
