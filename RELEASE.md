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
| Workspace + capacity assignment | portal / REST | mostly manual (once) |
| App backend + SQL DB + static hosting | `npx rayfin up` | no |
| `allowedRedirectUris` = the real app URL | edit `rayfin.yml` after first deploy | **yes — chicken/egg (URL unknown until deployed)** |
| Living Isle backend (lakehouse→shortcuts→notebooks→model→agents→ontology→graph) | [`fabric/provision-fabric.ps1`](fabric/provision-fabric.ps1) | no |
| Wire gold-model id into the app build | `provision-fabric.ps1` writes `.env.production.local` | no |

The only irreducible manual steps are **tenant-admin toggles** (no workspace or
app token can set them) and **pasting the deployed app URL** back into
`rayfin.yml` (the URL doesn't exist until the first deploy). Everything else is a
script.

---

## A. First-time deploy (empty tenant)

```powershell
# 0. Prereqs: az CLI + node 18+; you are a workspace admin and (for step 1) a
#    subscription owner/contributor on the capacity subscription.

# 1. Capacity (Azure) — ~5 min. Uses the capacity subscription, not your default.
cd infra
az account set --subscription <your-subscription-id>
./deploy.ps1 -SubscriptionId <your-subscription-id> -AdminUpn you@yourtenant.com

# 2. TENANT ADMIN (portal, one-time): Admin portal > Tenant settings, enable
#    'Fabric Apps (preview)', 'Fabric data agent', 'Ontology (preview)'.

# 3. Workspace: create 'rayfin-craft-demo', assign it to capacity 'rayfincraftf8'
#    (Workspace settings > License info). Portal, one-time.

# 4. Deploy the app + its SQL DB + static hosting.
cd ..\rayfin-craft
npx rayfin up          # sign in, pick 'rayfin-craft-demo'
#    -> note the app URL it prints (e.g. https://<slug>.webapp.fabricapps.net)

# 5. Put that URL into rayfin/rayfin.yml -> services.auth.allowedRedirectUris,
#    then redeploy so SSO accepts it:
npx rayfin up

# 6. Living Isle backend (idempotent orchestrator) — the long one (~20-40 min:
#    Spark notebooks + ontology graph refresh dominate).
cd ..\fabric
./provision-fabric.ps1 -WorkspaceName rayfin-craft-demo

# 7. Rebuild the app so the LIVE screens pick up VITE_FABRIC_GOLD_MODEL_ID
#    (written by step 6 into rayfin-craft/.env.production.local):
cd ..\rayfin-craft
npx rayfin up
```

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

# 3. Re-run the first-time deploy from step 3 onward (workspace, npx rayfin up,
#    redirect URI, provision-fabric.ps1, final npx rayfin up).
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
