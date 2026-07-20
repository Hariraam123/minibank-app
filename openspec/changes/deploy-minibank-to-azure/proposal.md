## Why

MiniBank's backend deploy path (AKS + Helm + workload identity, `azure-pipelines-backend.yml`) and Azure SQL schema (`database/azure-sql/schema.sql`) are already in place from the `migrate-postgres-to-azure-sql` change. The frontend, however, is wired to deploy to Azure Static Web Apps (`azure-pipelines-frontend.yml`), but the target hosting resource for this rollout is an Azure App Service Web App, which doesn't exist yet. To bring MiniBank fully live on Azure now, we need the Web App created and wired up, and a clear, ordered runbook — frontend Web App, then backend to AKS, then the Azure SQL tables — using the resource group, AKS cluster, ACR, Azure SQL server, and managed identity that already exist.

## What Changes

- **BREAKING**: Replace the frontend's Azure Static Web Apps release target with an Azure App Service Web App. `azure-pipelines-frontend.yml`'s Release stage no longer deploys via `@azure/static-web-apps-cli`; it deploys the built Angular app to an App Service Web App instead.
- Add the App Service Web App hosting shape for the Angular build (container image + `Dockerfile`, or a Node/`server.js` runtime + startup command — decided in design.md) since App Service does not serve a Static Web Apps-style output directory directly.
- Add the one-time Web App resource creation (App Service Plan + Web App, Linux) to the documented setup steps, since this is the one resource that does not already exist.
- Turn "create tables in the existing Azure SQL Database" into an explicit, repeatable deployment step (script or pipeline task that applies `database/azure-sql/schema.sql`) instead of a manual one-off from the README, so it has a defined place in the deployment order.
- Document the required deployment order for standing the app up end-to-end: 1) frontend to the Web App, 2) backend to AKS, 3) Azure SQL schema applied to the existing database.
- No changes to the AKS backend deployment itself (`azure-pipelines-backend.yml`, `deploy/helm/minibank-api`) — that path already works against the existing AKS cluster/ACR/managed identity.

## Capabilities

### New Capabilities
- `frontend-web-app-hosting`: Deploying the Angular frontend to an Azure App Service Web App (build output shape, runtime/container configuration, release pipeline stage), replacing the Static Web Apps target.
- `azure-sql-schema-deployment`: A repeatable, scripted step that applies `database/azure-sql/schema.sql` to the existing Azure SQL Database as part of the deployment flow, replacing the manual one-off instruction.

### Modified Capabilities
(none — `openspec/specs/` is currently empty; no prior specs to modify)

## Impact

- **Code**: `azure-pipelines-frontend.yml` (Release stage rewritten for App Service); new frontend container/runtime config (e.g. `frontend/Dockerfile` or App Service startup command) — exact shape decided in design.md.
- **Database**: New deploy script (or pipeline task) under `database/azure-sql/` wrapping `schema.sql` for repeatable application; no changes to the schema itself.
- **Docs**: `README.md` deployment section updated to reflect the Web App target and the three-step order.
- **Not changed**: `api-server/*`, `deploy/helm/minibank-api/*`, `azure-pipelines-backend.yml` — the AKS backend path is unaffected.
- **Azure resources**: Requires creating one new resource (App Service Plan + Linux Web App) for the frontend. Resource group, AKS cluster, ACR, Azure SQL server/database, and the managed identity/workload identity federation are assumed to already exist and are not created by this change.
