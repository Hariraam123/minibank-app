## 1. Schema

- [x] 1.1 Write `database/azure-sql/schema.sql`: `users`, `accounts`, `transactions` tables with `INT IDENTITY(1,1)` primary keys, `DECIMAL(15,2)` money columns, `CHECK` constraints for `account_type`, `account_status`, `transaction_type`, `DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()` timestamps, and a unique constraint on `users.email`
- [x] 1.2 Make the script idempotent (`IF OBJECT_ID(...) IS NULL` guards around each `CREATE TABLE`)
- [x] 1.3 Add a short header comment to each file in `database/schema/*.ts` noting it describes the original Postgres design and is not used for the Azure SQL deployment target
- [ ] 1.4 Run the script against a dev/test Azure SQL Database and confirm all constraints (FKs, CHECKs, unique) behave as expected — **requires live Azure access, not done here**

## 2. Driver and Connection

- [x] 2.1 Update `api-server/go.mod`: remove any stray `pgx`/`lib/pq` requirement, keep only `github.com/microsoft/go-mssqldb` (its `azuread` subpackage covers workload identity — no separate `azidentity` direct dependency needed)
- [x] 2.2 Rewrite `api-server/internal/db/db.go` to use `azuread.NewConnector` with `fedauth=ActiveDirectoryWorkloadIdentity` in the DSN, reading SQL server FQDN and database name from env vars — not a `DATABASE_URL` DSN. (Verified against package source: this mode resolves identity from `AZURE_CLIENT_ID`/`AZURE_TENANT_ID`/`AZURE_FEDERATED_TOKEN_FILE`, which the AKS webhook injects — no custom token-provider code needed; see design.md correction.)
- [x] 2.3 Fail fast with a clear error at startup if `SQL_SERVER_FQDN`/`SQL_DATABASE_NAME` or the workload-identity env vars (`AZURE_CLIENT_ID`/`AZURE_FEDERATED_TOKEN_FILE`) are missing
- [ ] 2.4 Verify token acquisition succeeds against the real AKS pod + managed identity — **requires live Azure/AKS access, not done here**

## 3. Query Rewrites — users.go

- [x] 3.1 `ListUsers`: no placeholder/cast changes needed (plain SELECT), verify column list still matches
- [x] 3.2 `CreateUser`: rewrite `$1..$5` → `@p1..@p5`, `RETURNING ...` → `OUTPUT INSERTED.id, INSERTED.first_name, ... VALUES (...)`
- [x] 3.3 `CreateUser`: replace `strings.Contains(err.Error(), "unique")` with `isUniqueViolation` checking `mssql.Error.SQLErrorNumber()` (2627 or 2601)
- [x] 3.4 `GetUser`: rewrite `$1` → `@p1`
- [x] 3.5 `GetUserAccounts`: rewrite `$1` → `@p1`, `balance::float8` → `CAST(balance AS FLOAT)`
- [x] 3.6 `GetUserSummary`: rewrite both queries' placeholders and casts, including the `COALESCE(SUM(CASE ...))` aggregate query

## 4. Query Rewrites — accounts.go

- [x] 4.1 `ListAccounts`: rewrite `balance::float8` cast
- [x] 4.2 `CreateAccount`: rewrite `$1..$4` → `@p1..@p4`, `RETURNING ...` → `OUTPUT INSERTED....`
- [x] 4.3 `GetAccount`: rewrite `$1` → `@p1`, cast
- [x] 4.4 `GetAccountTransactions`: rewrite `$1` → `@p1`, casts on `amount`/`balance_after`

## 5. Query Rewrites — transactions.go

- [x] 5.1 `ListTransactions`: rewrite `LIMIT $1 OFFSET $2` → `OFFSET @p2 ROWS FETCH NEXT @p1 ROWS ONLY`, casts
- [x] 5.2 `Deposit`: rewrite balance/status SELECT placeholder and cast, `UPDATE` placeholder, `INSERT ... RETURNING` → `OUTPUT INSERTED....`
- [x] 5.3 `Withdraw`: same shape as `Deposit`
- [x] 5.4 `Transfer`: rewrite both account SELECTs, both balance `UPDATE`s, and both `INSERT ... RETURNING` → `OUTPUT INSERTED....` (debit and credit legs)

## 6. Query Rewrites — dashboard.go

- [x] 6.1 `GetDashboardSummary`: rewrite `COUNT(*)::int` and `balance::float8` casts (no placeholders except the `created_at >= $1` filter)
- [x] 6.2 `GetRecentActivity`: rewrite `||` concatenation → `+`, bare `LIMIT $1` → `SELECT TOP (@p1)`, casts on `amount`/`balance_after`

## 7. Helm Chart

- [x] 7.1 Add `identity.clientId` / `identity.tenantId` and `sql.serverFqdn` / `sql.databaseName` values to `deploy/helm/minibank-api/values.yaml`
- [x] 7.2 Remove `secrets.databaseUrl` and `secrets.existingSecretName`; delete `templates/secret.yaml`
- [x] 7.3 Add `templates/serviceaccount.yaml` with the `azure.workload.identity/client-id` (and optional `tenant-id`) annotation; add `minibank-api.serviceAccountName` helper, remove the now-unused `minibank-api.secretName` helper
- [x] 7.4 Add the `azure.workload.identity/use: "true"` label to the pod template and `serviceAccountName` to the pod spec in `templates/deployment.yaml`
- [x] 7.5 Wire `sql.serverFqdn`/`sql.databaseName` into the container's env vars directly in `templates/deployment.yaml` (identity client ID lives on the ServiceAccount annotation; the AKS workload identity webhook injects `AZURE_CLIENT_ID`/`AZURE_TENANT_ID`/`AZURE_FEDERATED_TOKEN_FILE` into the pod automatically — no chart wiring needed for those)

## 8. Pipeline

- [x] 8.1 Update `azure-pipelines-backend.yml`'s variable group documentation: replace `databaseUrl` (secret) with `sqlServerFqdn`, `sqlDatabaseName`, `managedIdentityClientId`, `managedIdentityTenantId` (plain variables)
- [x] 8.2 Update the `helm upgrade --install` step to `--set identity.clientId=... --set identity.tenantId=... --set sql.serverFqdn=... --set sql.databaseName=...` instead of `--set-string secrets.databaseUrl=...`
- [x] 8.3 Update the header comment block describing one-time setup: replace the DB-secret step with granting the managed identity a contained database user in Azure SQL

## 9. Infra (manual, outside pipeline automation)

- [ ] 9.1 Confirm/enable AKS workload identity federation for the target namespace and service account — **requires live Azure/AKS access, not done here**
- [ ] 9.2 Confirm the user-assigned managed identity exists and is federated with the AKS service account — **requires live Azure/AKS access, not done here**
- [ ] 9.3 In Azure SQL Database, run `CREATE USER [<identity-name>] FROM EXTERNAL PROVIDER;` and add it to `db_datareader` and `db_datawriter` — **requires live Azure SQL access; exact command now documented in azure-pipelines-backend.yml's one-time setup comment**

## 10. Documentation

- [x] 10.1 Update `README.md`'s "Running Locally" section to reflect Azure SQL + `ActiveDirectoryDefault` auth (works via `az login` locally, workload identity in AKS) instead of local Postgres
- [x] 10.2 Update `README.md`'s architecture diagram/description (PostgreSQL → Azure SQL Database)

## 11. Verification

- [ ] 11.1 Deploy to the target AKS cluster via the updated pipeline — **requires live Azure/AKS access, not done here**
- [ ] 11.2 Smoke-test every endpoint in `README.md`'s API table against the deployed pod (users, accounts, transactions, deposit/withdraw/transfer, dashboard) — **requires live deployment, not done here**
- [ ] 11.3 Confirm duplicate-email insert returns 400, not 500 — **requires live deployment, not done here**
- [x] 11.4 Confirm no `DATABASE_URL` or password material appears in Helm values, rendered manifests, or pipeline variable groups — verified by inspection: `values.yaml`/`deployment.yaml`/`serviceaccount.yaml`/`azure-pipelines-backend.yml` carry only non-secret identity/server/database names (grepped repo for `DATABASE_URL`/`databaseUrl`/`secrets.databaseUrl` — no remaining references outside historical `openspec/changes` docs)
