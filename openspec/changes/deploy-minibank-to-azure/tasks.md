## 1. Frontend container image

- [x] 1.1 Write `frontend/Dockerfile`: stage 1 `node:20-alpine` running `npm install && NG_CLI_ANALYTICS=false npx ng build --configuration production` (no lockfile in repo, so `npm install` rather than `npm ci`); stage 2 `nginx:alpine` copying `dist/public` into `/usr/share/nginx/html`
- [x] 1.2 Write `frontend/nginx.conf` with a `try_files $uri /index.html;` SPA fallback rule and `listen 8080;`
- [x] 1.3 Remove the `staticwebapp.config.json` asset glob from `frontend/angular.json` and delete `frontend/src/staticwebapp.config.json` (no longer needed without Static Web Apps)
- [x] 1.4 No local Docker daemon available; validated instead by building via `az acr build` (pushed `acrdevpetcarecus01.azurecr.io/minibank-frontend:latest`), deploying to the real Web App, and confirming `/` returns HTTP 200 with the SPA fallback in place

## 2. Frontend pipeline rewrite

- [x] 2.1 Build/push the frontend image via `az acr build`, mirroring `azure-pipelines-backend.yml`'s Build stage — split out into its own pipeline file `azure-pipelines-frontend-build.yml` (per user request, build and release are separate Azure DevOps pipeline definitions, not stages in one file), publishing the built image tag as a pipeline artifact
- [x] 2.2 Deploy via `az webapp sitecontainers update` (the Web App was created via the portal's newer site-containers publish model, not the classic single-container config) pointing the `minibank-ui` site container at the built image tag, followed by a restart — split into `azure-pipelines-frontend-release.yml`, triggered off the build pipeline completing via a `resources.pipelines` link (source: `minibank-frontend-ui-build`) and consuming its published image-tag artifact
- [x] 2.3 Update the `minibank-frontend` variable group documentation in both pipelines' header comments: drop `swaDeploymentToken`, add `webAppName`, `webAppResourceGroup`, `siteContainerName`, `managedIdentityClientId`, and ACR variables (`acrName`/`acrLoginServer`) — one shared variable group used by both
- [x] 2.4 Update both pipelines' one-time-setup comments to describe the existing Web App (Linux, site-containers publish model) on the shared App Service Plan, its managed-identity AcrPull grant, the 8080 target port, and (for the release pipeline) that the build pipeline must be named exactly `minibank-frontend-ui-build` for the trigger link to resolve

## 3. Azure SQL schema deployment step

- [ ] 3.1 Confirm the exact Azure DevOps task/inputs for running an ad-hoc `.sql` file against Azure SQL with AAD/service-connection auth (managed SQL deployment task vs. hand-rolled `sqlcmd` via `AzureCLI@2`) against current Azure DevOps documentation
- [ ] 3.2 Create `azure-pipelines-database.yml` (triggered on changes under `database/azure-sql/*`, `pr: none`) with a single stage that applies `database/azure-sql/schema.sql` to the configured Azure SQL server/database using the approach chosen in 3.1
- [ ] 3.3 Document required one-time setup in the new pipeline's header comment: variable group (`sqlServerFqdn`, `sqlDatabaseName`), and the grant needed for the pipeline's service connection principal to execute DDL against the database (mirroring the managed-identity grant style already documented in `azure-pipelines-backend.yml`)
- [ ] 3.4 Verify the step is idempotent by describing (or running, if a test database is available) two consecutive executions against the same database with no errors

## 4. Documentation

- [ ] 4.1 Update `README.md`'s deployment section to describe the Web App hosting target (replacing the Static Web Apps reference) and the required deployment order: frontend Web App → backend AKS → Azure SQL schema
- [ ] 4.2 Note in `README.md` that `database/azure-sql/schema.sql` application is now pipeline-driven via `azure-pipelines-database.yml`, keeping the manual `sqlcmd`/Azure Data Studio instructions only as a local-dev fallback

## 5. Verification

- [x] 5.1 Deployed to the target Web App (`app-dev-minibank-cus-01`) via manual `az acr build` + `az webapp restart`; confirmed `/` and a deep route (`/accounts`) both return HTTP 200. The pipeline itself (`azure-pipelines-frontend.yml`) is written but not yet run through Azure DevOps — do that to close out this task fully.
- [ ] 5.2 Run the backend pipeline (unchanged) and confirm `/api/healthz` reports healthy independent of schema state
- [ ] 5.3 Run the new database pipeline and confirm the API's data-dependent endpoints (`/api/users`, `/api/accounts`, `/api/transactions`, `/api/dashboard/*`) succeed once it completes
