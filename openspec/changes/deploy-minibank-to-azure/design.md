## Context

MiniBank's backend and data layer are already deployable: `azure-pipelines-backend.yml` builds the Go API, pushes to ACR, and does `helm upgrade --install` against an existing AKS cluster using workload identity (no password), and `database/azure-sql/schema.sql` is an idempotent, re-runnable DDL script (guarded with `IF OBJECT_ID(...) IS NULL`) already targeting the existing Azure SQL Database. Only the frontend path is misaligned with the target: `azure-pipelines-frontend.yml` currently builds the Angular app (`ng build`, pure client-side SPA — no SSR, no `server.ts`) and deploys the static output to Azure Static Web Apps. That hosting target is being replaced with an Azure App Service Web App, which does not exist yet in the target subscription (per user confirmation, it is the only missing resource — resource group, AKS, ACR, Azure SQL server, and the managed identity/workload identity federation all already exist).

The user also wants "create tables in the existing Azure SQL DB" to be an explicit, ordered step in the rollout rather than the manual README instruction it is today.

## Goals / Non-Goals

**Goals:**
- Define how the Angular SPA is packaged and served from an Azure App Service Web App (App Service has no notion of "static output directory" the way Static Web Apps does).
- Rewrite `azure-pipelines-frontend.yml`'s Release stage to deploy to that Web App instead of Static Web Apps.
- Turn the Azure SQL schema application into a repeatable pipeline step instead of a manual one-off.
- Produce a runbook that deploys in the order the user asked for: 1) frontend Web App, 2) backend to AKS, 3) Azure SQL schema.

**Non-Goals:**
- No changes to Angular application code, routing, or the API contract.
- No provisioning of AKS, ACR, the Azure SQL logical server, resource group, or the managed identity — all assumed to already exist.
- No CDN, Azure Front Door, or custom domain/TLS setup in front of the Web App.
- No changes to `api-server/*`, `deploy/helm/minibank-api/*`, or `azure-pipelines-backend.yml` — the AKS backend path is untouched.
- Not executing the actual Azure deployment in this session — this change produces artifacts (pipeline/config/scripts) to run afterward.

## Decisions

### 1. Frontend hosting shape: Web App for Containers (Linux), not the Node/static built-in runtime
Package the Angular build as a container: a multi-stage `frontend/Dockerfile` — stage 1 (`node:20-alpine`) runs `npm ci && ng build --configuration production`; stage 2 (`nginx:alpine`) copies the `dist/public` output into `/usr/share/nginx/html` behind a custom `nginx.conf` that does SPA fallback (`try_files $uri /index.html;`) for the 7 client-side routes, and listens on port 8080 (App Service for Linux containers reads the listening port from the `WEBSITES_PORT` app setting, set to `8080` to match the backend's container convention). The image is built and pushed via `az acr build` to the same ACR the backend already uses.

**Alternative considered**: App Service's built-in Node runtime running something like `npx serve -s dist/public`. Rejected because it adds an npm-install step and a process supervisor for what is just static file serving, doesn't reuse the ACR/container tooling already proven out for the backend pipeline, and needs its own SPA-fallback configuration (`staticwebapp.config.json`'s `navigationFallback` has no Node-runtime equivalent) that the Nginx `try_files` rule handles directly.

### 2. `azure-pipelines-frontend.yml` mirrors the backend pipeline's shape
Build stage: `az acr build` to produce and push the frontend image (same pattern as `azure-pipelines-backend.yml`). Release stage: `az webapp config container set` (point the Web App at the new image tag) followed by a restart/`az webapp restart`, using the same `AzureCLI@2` task style and (likely) the same `minibank-azure-connection` service connection. The `minibank-frontend` variable group drops `swaDeploymentToken` and gains `webAppName`, `webAppResourceGroup`, `acrName`/`acrLoginServer` (reusing the backend's ACR values where possible). `staticwebapp.config.json` and its `angular.json` asset-glob entry are removed since there is no Static Web App to route.

**Alternative considered**: Azure DevOps `AzureWebAppContainer@1` task instead of raw `AzureCLI@2` calls. Left as an implementation-time choice in tasks.md — both reach the same end state; `AzureCLI@2` keeps the frontend pipeline mechanically consistent with the backend pipeline already in this repo.

### 3. Azure SQL schema becomes a pipeline-driven step, not a README instruction
Add a dedicated stage (either a new `azure-pipelines-database.yml` triggered on changes under `database/azure-sql/*`, or a stage appended to an existing pipeline — new file is preferred so it can be run independently/on-demand as its third step in the order) that applies `schema.sql` to the existing Azure SQL Database via an Azure DevOps SQL deployment task authenticated through the existing ARM service connection (AAD auth, no password), rather than requiring a human to run `sqlcmd`/Azure Data Studio by hand. Because `schema.sql` is already idempotent, this stage is safe to (re-)run on every deploy.

**Alternative considered**: Hand-rolled `sqlcmd` invocation inside an `AzureCLI@2` step (acquiring an AAD token via `az account get-access-token --resource https://database.windows.net/` and piping it to `sqlcmd -G`). Viable fallback if the managed SQL deployment task's AAD/service-connection support doesn't cover this scenario cleanly, but the managed task is preferred first since it avoids pinning a `sqlcmd`/ODBC driver version on the build agent. Tasks.md includes a step to confirm exact task inputs against current Azure DevOps documentation before wiring it up.

### 4. Deployment order: frontend Web App → backend AKS → Azure SQL schema
This matches what the user asked for and is safe to run in this sequence because:
- The frontend Web App has no server-side dependency on the backend or DB at deploy time — it will serve successfully and calls to `/api/*` will simply fail until the backend exists.
- The backend's `/api/healthz` liveness/readiness path does not depend on the database connection, so the AKS deploy (and its `--wait` on pod readiness) succeeds independent of whether the SQL tables exist yet.
- Only the data-dependent endpoints (users/accounts/transactions/dashboard) require the schema to exist, and those become usable once step 3 completes.

## Risks / Trade-offs

- [Nginx image maintenance burden vs. App Service built-ins] → Mitigated by keeping the `Dockerfile`/`nginx.conf` minimal (single `try_files` rule, no extra middleware) and reusing the exact same ACR/`az acr build` mechanism the backend pipeline already relies on.
- [`WEBSITES_PORT` / container port mismatch causing the Web App to show as unhealthy] → Explicitly set `WEBSITES_PORT=8080` as a Web App app setting in the one-time setup docs, matching the port `EXPOSE`d in the Dockerfile.
- [Azure DevOps SQL deployment task's AAD/service-connection support may not map cleanly onto an ad-hoc `.sql` script] → Fallback to the `sqlcmd`-via-`AzureCLI@2` approach (Decision 3, alternative) if the managed task doesn't support this; either way the underlying `schema.sql` stays the single source of truth and is idempotent, so retries are safe.
- [Running steps in the user's requested order (schema applied last) temporarily leaves the API returning errors on data endpoints between steps 2 and 3] → Acceptable and expected per the user's own ordering; `/api/healthz` still reports healthy throughout, so this doesn't look like a failed deployment to monitoring.
- [One net-new billable Azure resource (App Service Plan + Web App)] → Sized minimally (a single Linux App Service Plan, e.g. B1) in the one-time setup instructions; this is called out explicitly since it's the one piece of infra this change actually provisions.

## Migration Plan

1. One-time (manual, outside pipelines): create the App Service Plan (Linux) and Web App (`app,linux` container kind), set `WEBSITES_PORT=8080`, and grant the pipeline's service connection principal rights to configure the container and to run scripts against the Azure SQL Database (mirroring the existing "one-time setup" comment blocks already documented in `azure-pipelines-backend.yml`).
2. Run the rewritten `azure-pipelines-frontend.yml` → Angular app live on the Web App.
3. Run the existing, unchanged `azure-pipelines-backend.yml` → API live on AKS.
4. Run the new database pipeline/stage → `schema.sql` applied to the existing Azure SQL Database; data endpoints become functional.

Rollback: each step targets a distinct resource (Web App container tag, AKS Helm release, SQL schema) and can be rolled back independently — redeploy the previous image tag / `helm rollback` / re-run `schema.sql` is a no-op-safe forward fix since it never drops objects.

## Open Questions

- Exact Azure DevOps task/inputs for the AAD-authenticated SQL script step (managed SQL deployment task vs. hand-rolled `sqlcmd`) — to be confirmed during implementation (tasks.md).
- App Service Plan SKU/tier (e.g. B1 vs. S1) — left as a one-time setup parameter rather than hardcoded, since it depends on expected load and is outside this change's code artifacts.
