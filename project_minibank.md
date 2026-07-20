# MiniBank — End-to-End Azure Deployment Runbook

This document consolidates the full deployment process followed for MiniBank
in this environment, so the same steps can be repeated in a different Azure
subscription (a new client) with minimal guesswork. It captures both the
**procedure** and the **gotchas actually hit** along the way.

---

## 1. Architecture

```
┌─────────────────────┐        HTTPS         ┌──────────────────────────┐
│  Browser              │ ───────────────────▶ │  Azure App Service        │
│                        │                      │  (Web App for Containers, │
│                        │ ◀─────────────────── │   Nginx serving the       │
└─────────────────────┘        HTML/JS/CSS     │   Angular SPA build)      │
                                                 └────────────┬─────────────┘
                                                              │ /api/*
                                                              │ (Nginx reverse
                                                              │  proxy, server-side)
                                                              ▼
                                                 ┌──────────────────────────┐
                                                 │  Azure API Management     │
                                                 │  (maintained API front    │
                                                 │   door; no VNet needed)   │
                                                 └────────────┬─────────────┘
                                                              │ HTTP
                                                              ▼
                                                 ┌──────────────────────────┐
                                                 │  AKS: Go API pod           │
                                                 │  (Service: LoadBalancer,   │
                                                 │   stable Azure DNS label)  │
                                                 └────────────┬─────────────┘
                                                              │ AAD workload
                                                              │ identity (no
                                                              │ password)
                                                              ▼
                                                 ┌──────────────────────────┐
                                                 │  Azure SQL Database        │
                                                 └──────────────────────────┘
```

Key design decisions:
- **Frontend**: Angular SPA, containerized (Nginx), deployed to an App
  Service Web App using the newer **site-containers** publish model (not
  classic single-container config).
- **Backend**: Go API on AKS via Helm, authenticating to Azure SQL with
  **AKS workload identity federation** — no password/connection-string
  secret anywhere.
- **API front door**: Azure API Management sits in front of the backend.
  Because APIM here has no VNet integration and the AKS cluster's service
  is otherwise ClusterIP-only, the backend Service is exposed as a
  `LoadBalancer` with a stable Azure DNS label, and APIM (and the
  frontend's Nginx proxy) call that public endpoint.
- **Auth**: real backend-verified login (bcrypt) against `dbo.users`
  (customer role) or `dbo.employees` (employee role) — not a client-side
  check.

---

## 2. Repository layout (deployment-relevant paths)

```
frontend/
  Dockerfile                 # multi-stage: node build -> nginx serving dist/public
  nginx.conf                 # SPA fallback + /api/* reverse proxy to APIM
  src/app/...                # Angular app (login, role-based nav, etc.)

api-server/
  Dockerfile
  internal/db/db.go          # Azure SQL connector (azuread, workload identity)
  internal/handlers/auth.go  # POST /api/auth/login (bcrypt)
  openapi/minibank-api.yaml  # source of truth for the APIM API definition

deploy/helm/minibank-api/    # Helm chart for the backend
  values.yaml                # image, identity, sql, service.type=LoadBalancer + DNS label
  templates/
    deployment.yaml
    service.yaml             # renders service.annotations (Azure DNS label)
    serviceaccount.yaml       # workload-identity annotations (client id/tenant id)

database/azure-sql/
  schema.sql                 # idempotent DDL — tables, indexes, password_hash column
  seed.sql                   # idempotent demo data — customers, employee, accounts, transactions

azure-pipelines-frontend-build.yml     # builds & pushes the frontend image
azure-pipelines-frontend-release.yml   # deploys it to the Web App's site container
azure-pipelines-backend-build.yml      # go vet/build, builds & pushes the API image
azure-pipelines-backend-release.yml    # helm upgrade --install to AKS
```

---

## 3. Prerequisites

Resources assumed to **already exist** before starting (provisioning these
from scratch is out of scope for this runbook — this covers deploying
MiniBank *onto* them):

| Resource | Purpose | Example name used here |
|---|---|---|
| Resource group | Holds everything below | `rg-dev-ai-cus-01` |
| Azure Container Registry (ACR) | Stores frontend + backend images | `acrdevpetcarecus01` |
| AKS cluster | Hosts the backend API pod | `aks-dev-petcare-cus-01` |
| Azure SQL logical server + database | Application data | `sql-dev-petcare-cus-01` / `sqldb-dev-petcare-cus-01` |
| User-assigned managed identity | AKS workload identity → Azure SQL; also Web App → ACR pull | `id-dev-petcare-cus-01` |
| Azure API Management instance | API front door | `apim-dev-petcare-cus-01` |
| App Service Plan (Linux) | Hosts the frontend Web App | `asp-dev-petcare-cus-01` |
| Azure DevOps org/project | CI/CD | `dev.azure.com/<org>/<project>` |
| Azure DevOps service connection | Pipelines → Azure auth | `sc-dev-petcare-cus-01` (ARM, workload identity federation, scoped to the resource group) |

AKS cluster prerequisites specifically (verify with `az aks show`):
- `oidcIssuerProfile.enabled: true`
- `securityProfile.workloadIdentity.enabled: true`
- Note whether it uses **Kubernetes-native RBAC** (`aadProfile.enableAzureRbac: false`) or **Azure RBAC for Kubernetes Authorization** (`true`) — this changes how you grant the CI pipeline's identity permission to deploy (see §5.4 and §7).

---

## 4. Deployment order

For a **fresh** deployment, follow this order:

1. **Database** — schema, then seed data
2. **Backend** — Helm chart config, AKS access wiring, then build/release pipelines
3. **Frontend** — container image, Web App resource, then build/release pipelines
4. **API Management** — import the API, wire the frontend's proxy to it

(In this environment we actually did frontend → backend → database → APIM,
and it still worked, because the backend deliberately does **not** crash if
the database isn't ready yet — see §7. But database-first is cleaner and is
what's documented below.)

---

## 5. Step-by-step procedure

### 5.1 Database

1. Open **Query editor (preview)** on the target database in the Azure
   Portal, or connect via `sqlcmd`/Azure Data Studio.
2. Authenticate as **Azure Active Directory** — the account you use must
   either be the SQL server's configured AAD admin, or a member of the AAD
   group configured as AAD admin (`az sql server ad-admin list`). If you
   get "you don't have access to this database" after being added to that
   group, it's almost always a **stale token** — sign out completely, use a
   private/incognito window, sign back in, retry.
3. Run the full contents of `database/azure-sql/schema.sql`. It's guarded
   with `IF OBJECT_ID(...) IS NULL` / `IF NOT EXISTS` checks, so it's safe
   to re-run.
4. Run the full contents of `database/azure-sql/seed.sql`. Also idempotent
   — skips the customer block entirely if the demo customer already
   exists, and separately backfills `password_hash` if it was seeded
   before that column existed.
5. Grant the AKS workload identity access to the database:
   ```sql
   CREATE USER [<managed-identity-name>] FROM EXTERNAL PROVIDER;
   ALTER ROLE db_datareader ADD MEMBER [<managed-identity-name>];
   ALTER ROLE db_datawriter ADD MEMBER [<managed-identity-name>];
   ```
   This grants read/write only — no schema/admin rights. `<managed-identity-name>`
   must match the identity's exact display name in Azure AD.

### 5.2 AKS access for the CI pipeline's identity

Before the backend release pipeline can successfully run `helm upgrade`
against the cluster, its identity needs **two separate things** — people
often only do one and get stuck:

1. **Authentication**: the pipeline's service connection must be able to get
   a kubeconfig and actually talk to the API server. For an AAD-enabled,
   `disableLocalAccounts: true` cluster, `az aks get-credentials` alone
   produces a kubeconfig that defaults to **interactive devicecode auth**,
   which hangs/fails on an unattended build agent. Fix (already in
   `azure-pipelines-backend-release.yml`):
   ```bash
   az aks install-cli --only-show-errors   # installs kubelogin
   az aks get-credentials --resource-group <rg> --name <cluster> --overwrite-existing
   kubelogin convert-kubeconfig -l azurecli
   ```
2. **Authorization**: authenticating successfully does **not** mean the
   identity can do anything in-cluster. If the cluster uses Kubernetes-native
   RBAC (`enableAzureRbac: false`), authorization is controlled by an AAD
   group listed in `aadProfile.adminGroupObjectIDs` — members of that group
   get cluster-admin. To grant the pipeline's identity access:
   ```bash
   # Find (or create) an AAD group you administer, then:
   az ad group member add --group <group-object-id> --member-id <spn-object-id>

   # Add it alongside whatever admin group(s) already exist (this call
   # REPLACES the whole list, so include existing ones too):
   az aks update --name <cluster> --resource-group <rg> \
     --aad-admin-group-object-ids <existing-group-id>,<new-group-id>
   ```
   The `<spn-object-id>` here is the **service principal object id** behind
   the Azure DevOps service connection (`az ad sp show --id <appId> --query id`,
   where `appId` comes from `az devops service-endpoint show`'s
   `authorization.parameters.serviceprincipalid`) — not the app registration's
   `appId` itself.
   
   **Prefer creating your own AAD group** for this rather than asking to be
   added to an existing shared one. If you don't own/administer that group,
   you can hit a permanent "insufficient privileges" wall trying to manage
   its membership later, and worse, pipeline authorization prompts tied to
   a group/environment you don't administer can get permanently stuck (see §7).

### 5.3 Backend deployment

1. **Helm chart config** (`deploy/helm/minibank-api/values.yaml`):
   - `identity.clientId` / `identity.tenantId` — the managed identity from §5.2/prerequisites
   - `sql.serverFqdn` / `sql.databaseName`
   - `service.type: LoadBalancer` with an Azure DNS label annotation so the
     service has a stable public hostname instead of a raw IP that would
     change on recreation:
     ```yaml
     service:
       type: LoadBalancer
       annotations:
         service.beta.kubernetes.io/azure-dns-label-name: <your-label>
     ```
     This becomes `<your-label>.<region>.cloudapp.azure.com`. (Only needed
     because APIM here has no VNet integration and the AKS service would
     otherwise be unreachable from outside the cluster — see §7.)
2. **Azure DevOps setup**:
   - Variable group (e.g. `dev-minibank-backend`) with: `acrName`,
     `acrLoginServer`, `aksResourceGroup`, `aksClusterName`, `k8sNamespace`,
     `sqlServerFqdn`, `sqlDatabaseName`, `managedIdentityClientId`,
     `managedIdentityTenantId`
   - An Environment you create/own yourself (e.g. `minibank-backend-dev`)
   - Two pipelines from the two YAML files:
     - `azure-pipelines-backend-build.yml` — name it exactly what the
       release pipeline's `resources.pipelines.source` expects (e.g.
       `minibank-api-build`) — **this name must match exactly**, it's a
       common point of failure (see §7)
     - `azure-pipelines-backend-release.yml`
3. Run the build pipeline, then the release pipeline (or let the
   `resources.pipelines` trigger fire it automatically).
4. **Verify**: `helm upgrade --install` should complete and the pod should
   reach Ready — this works even before the database grant in §5.1 step 5
   exists, because the app doesn't eagerly ping the database at startup
   (see §7). Actual data-dependent endpoints will 500 until that grant exists.

### 5.4 Frontend deployment

1. **Containerize**: `frontend/Dockerfile` (multi-stage: `npm install` +
   `ng build --configuration production`, then `nginx:alpine` serving
   `dist/public`) and `frontend/nginx.conf` (SPA fallback via
   `try_files $uri /index.html;`, plus the `/api/` reverse-proxy block —
   see §5.5).
2. **Create the Web App** (Azure Portal):
   - Publish: **Container**, OS: **Linux**, reuse an existing Linux App
     Service Plan
   - Container tab: point at `<acr-login-server>/minibank-frontend:latest`,
     **Authentication: Managed identity** (required if the ACR has its
     admin user disabled), **Port: 8080**
   - After creation: enable a managed identity on the Web App (system- or
     user-assigned) and grant it **AcrPull** on the ACR
   - Note: if the portal creates it using the newer **site-containers**
     model (check via `az webapp config show --query linuxFxVersion` — it
     reads `"sitecontainers"` if so), deployments use
     `az webapp sitecontainers update`, **not** the classic
     `az webapp config container set` — this changes which CLI command the
     release pipeline needs (see §7).
3. **Azure DevOps setup**: same shape as backend — a variable group (e.g.
   `dev-minibank`) with `acrName`, `acrLoginServer`, `webAppName`,
   `webAppResourceGroup`, `siteContainerName`, `managedIdentityClientId`;
   your own Environment; two pipelines (build + release) with the same
   exact-name-matching caveat for `resources.pipelines.source`.
4. Run build, then release.

### 5.5 API Management integration

Do this after the backend has a reachable public endpoint (§5.3 step 1).

1. Portal → your APIM instance → **APIs** → **+ Add API** → **OpenAPI**
2. Upload/paste `api-server/openapi/minibank-api.yaml`
3. Fill in:
   - **API URL suffix**: `api`
   - **Web service URL**: `http://<backend-dns-label>.<region>.cloudapp.azure.com/api`
     (include the `/api` suffix — the spec's own paths like `/healthz` get
     appended to this)
4. Create a dedicated **Product** for the app rather than using the default
   `starter`/`unlimited` products (which require a subscription key by
   default): `az apim product create --subscription-required false ...`,
   then assign the API to it. Also set `subscriptionRequired: false` on the
   API resource itself if you want it fully open.
5. **Test** via the API's Test tab, or:
   ```bash
   curl https://<your-apim>.azure-api.net/api/healthz
   ```
6. **Cut the frontend over**: point `frontend/nginx.conf`'s `/api/` proxy
   at the APIM gateway instead of the raw backend endpoint:
   ```nginx
   location /api/ {
       proxy_pass https://<your-apim>.azure-api.net/api/;
       proxy_ssl_server_name on;
       proxy_set_header Host <your-apim>.azure-api.net;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```
   Redeploy the frontend for this to take effect. From this point, APIM is
   the maintained front door — the backend's LoadBalancer endpoint still
   exists (AKS needs some Service type) but nothing calls it directly
   anymore except APIM.

**Keeping APIM in sync as the API grows**: whenever new endpoints are added
to `api-server/openapi/minibank-api.yaml`, re-run the same import against
the **same** `--api-id` (or use the Portal's re-import option under the
API) — this updates the existing API's operations instead of creating a
duplicate:
```bash
az apim api import \
  --resource-group <rg> --service-name <apim-name> \
  --path api --api-id minibank-api --display-name "MiniBank API" \
  --specification-format OpenApi \
  --specification-path api-server/openapi/minibank-api.yaml \
  --service-url http://<backend-dns-label>.<region>.cloudapp.azure.com/api
```

---

## 6. Azure DevOps reference (this deployment)

| Pipeline | File | Triggers on | Purpose |
|---|---|---|---|
| `minibank-ui-build` | `azure-pipelines-frontend-build.yml` | push to `frontend/*` | build + push frontend image |
| `minibank-ui-release` | `azure-pipelines-frontend-release.yml` | build pipeline completing | deploy image to Web App site container |
| `minibank-api-build` | `azure-pipelines-backend-build.yml` | push to `api-server/*`, `deploy/helm/minibank-api/*` | go vet/build, build + push API image |
| `minibank-api-release` | `azure-pipelines-backend-release.yml` | build pipeline completing | `helm upgrade --install` to AKS |

| Variable group | Used by | Key contents |
|---|---|---|
| `dev-minibank` | frontend build + release | ACR, Web App name/RG, site container name, managed identity client id |
| `dev-minibank-backend` | backend build + release | ACR, AKS RG/cluster/namespace, SQL server/db, managed identity client/tenant id |

No secrets in either group — everything authenticates via managed/workload
identity, not connection strings or passwords.

---

## 7. Troubleshooting / lessons learned

These are real issues hit during this deployment, in case they recur:

1. **AAD-enabled AKS cluster, CI agent can't authenticate** — `kubectl`/`helm`
   fail with a devicecode-login prompt or `kubelogin not found`. Fix: install
   `kubelogin` and `kubelogin convert-kubeconfig -l azurecli` (§5.2).
2. **Authenticated but `helm upgrade` gets 403 Forbidden** — authentication
   and authorization are separate. Add the pipeline identity to an AAD group
   listed in the cluster's `aadProfile.adminGroupObjectIDs` (§5.2). Plain
   Azure RBAC roles on the AKS *resource* don't help if the cluster uses
   Kubernetes-native RBAC (`enableAzureRbac: false`).
3. **Pipeline stuck on an unresolvable "permission needed" prompt** — usually
   means the resource (environment, variable group, AAD group) it's asking
   permission for is owned/administered by someone else, and you can't grant
   yourself access to it. Create your own equivalent resource instead of
   fighting for access to a shared one.
4. **App Service "site containers" vs. classic container config** — check
   `az webapp config show --query linuxFxVersion`; if it says `sitecontainers`,
   deployments need `az webapp sitecontainers update`, not
   `az webapp config container set`.
5. **ACR pulls failing with admin disabled** — grant the consuming identity
   (Web App's or AKS's managed identity) the `AcrPull` role explicitly; admin
   username/password won't exist to fall back on.
6. **Backend pod crash-loops, `helm --wait` times out** — if the app eagerly
   pings the database at startup and `log.Fatal`s on failure, it can never
   become Ready before the SQL grant exists, regardless of deployment order.
   `database/sql.DB` is lazy — don't force an eager connection check; let
   individual queries fail per-request instead.
7. **Browser blocks API calls as mixed content** — an HTTPS frontend calling
   a plain-HTTP backend directly gets blocked by the browser. Reverse-proxy
   the call server-side (Nginx, or APIM) instead of calling the plain-HTTP
   endpoint from client-side JS.
8. **APIM can't reach the backend** — if APIM has no VNet integration and the
   AKS service is ClusterIP-only, there's no path between them. Either expose
   the backend via a public `LoadBalancer` (simplest, what we did) or give
   APIM VNet integration / put an ingress controller in front of AKS.
9. **`resources.pipelines` cross-pipeline trigger not firing** — the
   `source:` value must exactly match the **actual** name the pipeline was
   given in Azure DevOps, not a name you assumed it would have. Check with
   `az pipelines list` if the link seems broken.
10. **Azure DevOps Library variable group typos** — double-check each
    variable landed as its own row; it's easy to fat-finger two field names
    into one merged row when adding several by hand.
11. **`npm ci` fails in the Docker build** — if there's no committed
    `package-lock.json`, use `npm install` instead (or commit a lockfile).
12. **No local Docker daemon needed** — `az acr build` builds server-side in
    ACR; useful when your dev/build environment has no Docker installed.
13. **Stale AAD token after being added to a group** — group membership
    changes don't retroactively apply to an already-issued token. Sign out
    completely (or use a private window) and sign back in before retrying.

---

## 8. Reference — actual values used in this deployment

For traceability. **Regenerate/replace these for a new client**, don't reuse
them as-is.

| Item | Value |
|---|---|
| Resource group | `rg-dev-ai-cus-01` (Central US) |
| ACR | `acrdevpetcarecus01.azurecr.io` |
| AKS cluster | `aks-dev-petcare-cus-01` |
| Managed identity | `id-dev-petcare-cus-01` |
| SQL server / database | `sql-dev-petcare-cus-01.database.windows.net` / `sqldb-dev-petcare-cus-01` |
| Frontend Web App | `app-dev-minibank-cus-01` (site container: `minibank-ui`) |
| Backend DNS label | `minibank-api-cus01-dev.centralus.cloudapp.azure.com` |
| APIM | `apim-dev-petcare-cus-01` (gateway: `https://apim-dev-petcare-cus-01.azure-api.net`) |
| APIM API / product | `minibank-api` / `minibank` (no subscription required) |
| Azure DevOps | `dev.azure.com/cloudiq/AI Projects/_git/minibank` |
| Service connection | `sc-dev-petcare-cus-01` |
| Demo customer login | `alice.morgan@example.com` / `password123` (and 4 other seeded customers, same password) |
| Demo employee login | `admin@minibank.com` / `admin123` |
