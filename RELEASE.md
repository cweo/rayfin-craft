# Release & redeploy runbook

Everything needed to stand up **Rayfin Craft** (the game app) **and** its Living
Isle Fabric backend from nothing, or to scrap a running environment and rebuild
it from scratch. This is the operational companion to
[`fabric/README.md`](fabric/README.md) (backend automation),
[`infra/README.md`](infra/README.md) (capacity), and
[`rayfin-craft/docs/building-blocks/`](rayfin-craft/docs/building-blocks/README.md)
(the reusable patterns).

## What is code vs. what is an unavoidable manual step

| Layer | Automated by | Manual? |
|---|---|---|
| Fabric F8 capacity (Azure) | [`infra/deploy.ps1`](infra/deploy.ps1) (Bicep) | no |
| Tenant preview toggles (Fabric Apps, data agent, ontology) | — | **yes — tenant admin, one-time** |
| Workspace + capacity assignment | [`infra/deploy.ps1`](infra/deploy.ps1) (Fabric REST) | no |
| App backend + SQL DB + static hosting | `npx rayfin up` (wrapped by [`release.ps1`](release.ps1)) | no |
| `allowedRedirectUris` = the real app URL | `rayfin up` auto-registers the hosting URL (live POST + written to `rayfin.yml`) | no |
| Living Isle backend (lakehouse→shortcuts→notebooks→model→agents→ontology→graph) | [`fabric/provision-fabric.ps1`](fabric/provision-fabric.ps1) (wrapped by [`release.ps1`](release.ps1)) | no |
| Wire gold-model id into the app build | `provision-fabric.ps1` writes `.env.production.local` | no |

The only irreducible manual step is the **tenant-admin toggles** (no workspace or
app token can set them). Everything else — including registering the app's
redirect URI — is scripted. After the toggle, a single
[`release.ps1`](release.ps1) does the whole app + backend deploy.

---

## A. First-time deploy (empty tenant)

```powershell
# 0. Prereqs: az CLI + node 18+; you are a workspace admin and (for step 1) a
#    subscription owner/contributor on the capacity subscription. Sign in to az
#    as the intended capacity admin — deploy.ps1 auto-detects that identity.

# 1. Capacity + workspace (Azure + Fabric REST) — ~5 min. Uses the capacity
#    subscription, not your default. deploy.ps1 deploys the F8 capacity AND
#    creates the workspace 'rayfin-craft-demo', binding it to the capacity
#    (Fabric capacity license mode).
cd infra
az login
./deploy.ps1 -SubscriptionId <your-subscription-id>
#    options: -WorkspaceName <name> -CapacityName <name> -Location <region> -Sku F8

# 2. TENANT ADMIN (portal, one-time): Admin portal > Tenant settings, enable
#    'Fabric Apps (preview)', 'Fabric data agent', 'Ontology (preview)'.
#    This is the ONLY manual gate — no token can flip these.

# 3. Everything else in ONE command: app + SQL DB + static hosting, then the
#    Living Isle backend, then a rebuild so LIVE screens bind the gold model.
#    (~25-45 min; the backend's Spark notebooks + ontology graph dominate.)
#    A browser opens for sign-in on the first rayfin step.
cd ..
./release.ps1                        # -WorkspaceName rayfin-craft-demo by default
```

`release.ps1` runs: `npm ci` → `rayfin up` → `provision-fabric.ps1` → `rayfin up`.
The first `rayfin up` **auto-registers** the deployed hosting URL as an allowed
redirect URI (a live POST to the backend, and it's written to `rayfin.yml`), so
SSO accepts it immediately — there is no "paste the URL and redeploy" step. If a
sign-in is ever rejected right after a fresh deploy, just re-run `release.ps1`
(or `npx rayfin up -w rayfin-craft-demo`); the CLI re-pushes the redirect URI.

Validate with the [acceptance matrix](#c-acceptance-matrix).

---

## B. Scrap & redeploy from scratch (existing environment)

> ⚠️ **Destructive & irreversible.** Deleting the workspace destroys the running
> app, the SQL DB, and **all user game history**. It also incurs CU cost during
> the ~30-60 min rebuild. Do it deliberately.

```powershell
# 1. (optional but recommended) capture current ids for rollback reference:
cd fabric
./provision-fabric.ps1 -WorkspaceName rayfin-craft-demo -DiscoverOnly

# 2. Tear down. Dry-run first (default), then execute with typed confirmation.
./teardown-fabric.ps1 -WorkspaceName rayfin-craft-demo             # preview
./teardown-fabric.ps1 -WorkspaceName rayfin-craft-demo -Execute    # deletes workspace
#    Preserves: Entra app registration, F8 capacity, tenant toggles.
#    Use -ItemsOnly to keep the (empty) workspace + capacity binding instead.

# 3. Recreate the workspace + capacity binding. deploy.ps1 is idempotent — the
#    capacity already exists, so it just recreates and rebinds the workspace:
cd ..\infra
./deploy.ps1 -SubscriptionId <your-subscription-id>

# 4. Redeploy everything after the tenant toggle in one command:
cd ..
./release.ps1
```

**Why the create paths are lower-risk than they look:** `provision-fabric.ps1`
is idempotent (get-or-create), so a partial failure is safe to re-run — it skips
what already exists and continues. If a run fails mid-way, fix the cause and run
it again; it converges.

**Cost control:** pause the capacity when idle so it stops billing:

```powershell
../infra/capacity.ps1 -Action suspend -SubscriptionId <your-subscription-id>
../infra/capacity.ps1 -Action resume  -SubscriptionId <your-subscription-id>
```

---

## C. Acceptance matrix

Run after any deploy/redeploy. Everything should pass before calling it done.

| # | Check | How | Expect |
|---|---|---|---|
| 1 | App loads + SSO | open the app URL in the Fabric portal | sign-in succeeds, lobby renders |
| 2 | Game history is per-user | dig/place blocks; sign in as a 2nd user | each sees the shared world, only own history writes (RLS) |
| 3 | Multiplayer | two windows, two users | avatars + block edits sync (~1 s) |
| 4 | Mirror terminal | E at the SQL DB obelisk | real `SELECT TOP 10` from the OneLake replica |
| 5 | Medallion screen | Cold Path Isle | real silver/gold row counts, recent refresh time |
| 6 | **LIVE (not snapshot)** DAX | Observatory, embedded in portal | provenance says *"LIVE — executed as YOU"*, not *"snapshot"* |
| 7 | Agent (no ontology) | click the example query at the agent pillar | real answer, labeled "without ontology" + relay identity |
| 8 | Agent (ontology) | enable the ontology link, re-click | richer answer over entities, labeled "with ontology" |
| 9 | Provisioning is code-only | `git status` clean; no portal-clicked items | `provision-fabric.ps1 -DiscoverOnly` lists exactly the expected items |
| 10 | Security | `rg "api.fabric.microsoft.com|msal-browser" rayfin-craft/src` | no matches (see [security-posture.md](rayfin-craft/docs/building-blocks/security-posture.md)) |

---

## D. Pre-public checklist

- [ ] `rayfin.yml`: set real `allowedRedirectUris`; consider `password.enabled:
      false` (Fabric SSO only) for a public deployment.
- [ ] Scrub git history of any previously committed app URL:
      `git gc --prune=now`, then verify `git log -p -S '<old-url>'` is empty.
- [ ] Pause capacity when not demoing.
- [ ] Re-run the security greps in the acceptance matrix (#10).
