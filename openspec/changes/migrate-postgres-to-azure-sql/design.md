## Context

MiniBank's Go API (`api-server/`) currently assumes PostgreSQL end-to-end: `$N` placeholders, `RETURNING` clauses, `::type` casts, and a Drizzle `pg-core` schema. The deployment target is Azure SQL Database, and the working tree already has a broken half-migration (`go.mod` requires `go-mssqldb`, but `db.go` still opens a `pgx` connection). AKS, ACR, and an APIM instance already exist in the target subscription; the Helm chart (`deploy/helm/minibank-api`) and Azure DevOps pipelines (`azure-pipelines-backend.yml`, `azure-pipelines-frontend.yml`) already implement the build/release mechanics, but assume SQL-auth via a `DATABASE_URL` secret. The user has chosen Azure AD / AKS workload identity over a connection-string secret, which changes both the Go connection code and the Helm/pipeline wiring.

## Goals / Non-Goals

**Goals:**
- A working Go API against Azure SQL Database with T-SQL queries that preserve current API behavior/response shapes exactly.
- Passwordless authentication: the pod obtains an Azure AD token via AKS workload identity federation and a user-assigned managed identity — no DB password anywhere in Helm values, secrets, or pipeline variables.
- A DDL script that stands up the required schema on Azure SQL Database.
- Helm chart and `azure-pipelines-backend.yml` updated to match the new auth model.

**Non-Goals:**
- Provisioning AKS, ACR, or APIM — these already exist and are out of scope.
- Migrating existing Postgres data into Azure SQL (this is a schema/DDL bring-up, not a data migration; assume a fresh Azure SQL Database).
- Giving Drizzle a SQL Server dialect — it doesn't have one; `database/schema/*.ts` is retired as the source of truth for this deployment target, not rewritten.
- Frontend changes — the Angular app is DB-agnostic (talks to `/api/*` only).
- Connection pooling/HA tuning beyond carrying over the existing `SetMaxOpenConns(25)` / `SetMaxIdleConns(5)` baseline.

## Decisions

**Driver & auth mechanism**: Use `github.com/microsoft/go-mssqldb`. Rejected plain SQL-auth (username/password DSN) per the user's explicit choice of Azure AD auth — a password-based secret is both extra operational surface and a worse fit for a banking demo meant to show good practice.

`go-mssqldb`'s DSN-based `fedauth=ActiveDirectoryManagedIdentity` mode is built for IMDS-based managed identity (a VM/node-level identity) and is **not** the right mode for AKS workload identity federation. Verified against the `azuread` package source (`configuration.go`): it has a distinct, purpose-built mode, `fedauth=ActiveDirectoryWorkloadIdentity`, which internally calls `azidentity.NewWorkloadIdentityCredential()` and resolves its client ID, tenant ID, and federated token file path from the standard `AZURE_CLIENT_ID` / `AZURE_TENANT_ID` / `AZURE_FEDERATED_TOKEN_FILE` environment variables — exactly what the AKS workload identity mutating webhook injects into the pod when its service account is annotated correctly.

Rather than use that mode directly, the implementation uses `fedauth=ActiveDirectoryDefault`, which resolves to `azidentity.NewDefaultAzureCredential()`. That credential's chain tries `WorkloadIdentityCredential` (using the same AKS-injected env vars) before falling back to `AzureCLICredential` (an `az login` session) and a few other sources. Using `ActiveDirectoryDefault` instead of `ActiveDirectoryWorkloadIdentity` directly means the exact same binary and DSN work unchanged both in the AKS pod (workload identity) and on a developer's laptop (`az login`) — no separate local-auth code path, env var, or build tag. This was identified as a real gap during implementation: hard-coding `ActiveDirectoryWorkloadIdentity` would have made local development impossible without a second connection path, since that mode only functions inside a correctly annotated AKS pod.

Either way, `azuread.NewConnector("server=...;database=...;fedauth=...")` passed to `sql.OpenDB` is the whole implementation — no custom token-provider plumbing needed in application code. That corrects this design's original assumption (going in) that a custom `azidentity` + token-provider-callback connector would be required; no such API exists in this package, and none is needed.

**Query rewrite approach**: Mechanical per-call-site translation (placeholders, `OUTPUT INSERTED`, casts, pagination), keeping the existing handler structure and one-query-per-operation style. Rejected introducing a query builder or ORM — that's a bigger rewrite than this change needs, and the app has no existing abstraction to build on.

**Insert-and-return pattern**: Use `OUTPUT INSERTED.col, ...` placed between the column list and `VALUES`, preserving the current single-round-trip "insert and get the row back" semantics of Postgres `RETURNING`. Applies to `CreateUser`, `CreateAccount`, `Deposit`, `Withdraw`, and both inserts in `Transfer`.

**Pagination**: `ORDER BY created_at DESC OFFSET @p2 ROWS FETCH NEXT @p1 ROWS ONLY` for `ListTransactions` (has both limit and offset); `SELECT TOP (@p1) ...` for `GetRecentActivity` (limit only, no offset today).

**Duplicate-email detection**: Replace `strings.Contains(err.Error(), "unique")` with a type assertion to `mssql.Error` and a check on `.Number` (2627 for constraint violation, 2601 for duplicate key on unique index), since SQL Server's error text doesn't contain "unique" the way Postgres's does.

**Schema DDL location**: New file `database/azure-sql/schema.sql` — a single idempotent script (`IF OBJECT_ID(...) IS NULL` guards) creating `users`, `accounts`, `transactions` with `INT IDENTITY(1,1)` primary keys, `DECIMAL(15,2)` for money, `CHECK` constraints in place of the Postgres enums (`account_type`, `account_status`, `transaction_type`), and `DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()` for timestamps. `database/schema/*.ts` stays in place but gets a short header comment noting it describes the original Postgres design and is not used for the Azure SQL deployment target.

**Helm chart**: Add an `identity` values block (`clientId`, `tenantId`) and a `sql` block (`serverFqdn`, `databaseName`) — all non-secret. Add the `azure.workload.identity/use: "true"` pod label and a service account with the `azure.workload.identity/client-id` annotation. Remove `secrets.databaseUrl` and the `existingSecretName` fallback — there's no password to store.

**Pipeline**: `azure-pipelines-backend.yml`'s variable group changes from `databaseUrl` (secret) to `sqlServerFqdn`, `sqlDatabaseName`, `managedIdentityClientId`, `managedIdentityTenantId` (all plain, non-secret variables), and the `helm upgrade` step's `--set-string secrets.databaseUrl=...` becomes `--set identity.clientId=... --set identity.tenantId=... --set sql.serverFqdn=... --set sql.databaseName=...`. The comment block documenting one-time setup is updated to describe granting the managed identity a contained database user in Azure SQL instead of creating a DB secret.

## Risks / Trade-offs

- **[Risk]** `go-mssqldb`'s DSN-based fedauth doesn't support workload identity federation directly, and this is an easy detail to get wrong → **Mitigation**: design explicitly calls out the `azidentity.NewWorkloadIdentityCredential` + `azuread.NewAccessTokenConnector` pairing; tasks.md should include a dedicated verification step (token acquisition succeeds before wiring the rest of the connection).
- **[Risk]** ~30 hand-translated query call sites, no existing automated tests → **Mitigation**: tasks.md enumerates every call site individually; recommend a manual smoke-test pass over every endpoint against a real Azure SQL Database (or a `mcr.microsoft.com/mssql/server` container for a faster local loop) before the pipeline deploys to the shared environment.
- **[Risk]** Retiring `database/schema/*.ts` as source-of-truth could mislead a future contributor into thinking Drizzle still drives the schema → **Mitigation**: header comment in those files plus a note in `README.md`'s directory structure section.
- **[Risk]** This is a breaking, one-way change for anyone still depending on the Postgres path (local dev instructions in `README.md` currently document Postgres) → **Mitigation**: since this is a single-deployment demo app, treat it as fully breaking; update `README.md`'s "Running Locally" section as part of this change rather than maintaining both paths.
- **[Risk]** Floating-point drift from `CAST(... AS FLOAT)` on money columns is inherited from the current Postgres code (`::float8`), not introduced by this change, but worth naming so it isn't mistaken for a new regression during review.

## Migration Plan

1. Land driver swap, query rewrites, and `database/azure-sql/schema.sql` on a branch. Validate against a local/dev Azure SQL Database using ordinary SQL auth first (isolates query-correctness bugs from identity-plumbing bugs).
2. Run `database/azure-sql/schema.sql` against the target Azure SQL Database.
3. Confirm (outside this change's automation — an infra/DBA step) that AKS workload identity federation is enabled for the target namespace/service account and that a user-assigned managed identity exists.
4. Grant the managed identity a contained database user in Azure SQL (`CREATE USER [<identity-name>] FROM EXTERNAL PROVIDER;`) and add it to `db_datareader` + `db_datawriter`.
5. Switch `db.go` to the workload-identity connector, update the Helm chart and pipeline variable group, and deploy via the existing `azure-pipelines-backend.yml`.
6. Smoke-test every endpoint in `README.md`'s API table against the deployed pod.

**Rollback**: Keep the previous Postgres-backed image/Helm release available; `helm rollback minibank-api` to the last known-good revision if the Azure SQL path fails post-deploy. Don't decommission the Postgres database until the Azure SQL path is verified in the target environment.

## Open Questions

- Azure SQL server FQDN and database name aren't yet known — needed before the pipeline variable group can be filled in.
- Should this change also add a minimal integration test suite (e.g., against a `mcr.microsoft.com/mssql/server` container in CI) or is manual smoke-testing sufficient for a demo app? Left to tasks.md / user judgment.
- Exact Azure SQL role grant for the managed identity (`db_datareader`+`db_datawriter` vs. a narrower custom role) may need sign-off outside this change.
- Whether to delete `database/schema/*.ts` outright vs. keep with a documentation note — this design assumes "keep with a note," but that's reversible.
