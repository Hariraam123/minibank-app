## Why

MiniBank's Go API is hard-wired to PostgreSQL (lib/pq-style placeholders, `RETURNING` clauses, Postgres casts) while the target deployment is Azure SQL Database, authenticated via Azure AD / AKS workload identity rather than a password. The working tree already has a broken half-attempt at this (`go.mod` requires `github.com/microsoft/go-mssqldb` but `db.go` still imports `pgx` and opens a `"pgx"` connection), so the module doesn't currently build. The existing Azure DevOps pipelines and Helm chart assume AKS/ACR/APIM are already provisioned and only need the data layer and identity wiring to actually work end-to-end.

## What Changes

- **BREAKING**: Replace the Postgres driver (`lib/pq` / `pgx`) with `github.com/microsoft/go-mssqldb`, using its `azuread` connector for token-based auth instead of a username/password DSN.
- Rewrite every SQL query in `api-server/internal/handlers/{users,accounts,transactions,dashboard}.go` from Postgres syntax to T-SQL:
  - `$1`/`$2` positional placeholders → `@p1`/`@p2`
  - `INSERT ... RETURNING col` → `INSERT ... OUTPUT INSERTED.col ... VALUES ...`
  - `::float8` / `::int` casts → `CAST(x AS FLOAT)` / `CAST(x AS INT)`
  - `a || ' ' || b` string concatenation → `a + ' ' + b`
  - `LIMIT $1 OFFSET $2` → `OFFSET $2 ROWS FETCH NEXT $1 ROWS ONLY`
  - bare `LIMIT $1` → `SELECT TOP (@p1) ...`
- Fix the duplicate-email detection in `CreateUser`, which currently matches Postgres's unique-violation error text (`"unique"`) — replace with a driver-appropriate check against SQL Server error number 2627/2601.
- Add a hand-written T-SQL DDL script defining the `users`, `accounts`, and `transactions` tables (identity columns, `CHECK` constraints in place of native enums, `DATETIME2 DEFAULT SYSUTCDATETIME()`), since Drizzle ORM has no official SQL Server dialect and `database/schema/*.ts` (Postgres `pg-core`) cannot simply be retargeted. The `.ts` files are retired as the schema source of truth for the Azure SQL path; a README note documents that they reflect the original Postgres design only.
- Switch database authentication from a `DATABASE_URL` connection-string secret to Azure AD token auth: enable AKS workload identity federation on the target namespace, provision a user-assigned managed identity with an appropriate Azure SQL AAD role, and update `db.go` to acquire tokens via the `azuread` connector instead of reading a DSN from an env var.
- Update `deploy/helm/minibank-api` to support the identity-based auth path: add service account annotations for workload identity (client ID, tenant ID), and remove/replace the `secrets.databaseUrl` pattern with the SQL server/database name plus identity configuration (no password material).
- Update `azure-pipelines-backend.yml` and its documented one-time setup where the current comments/variables assume a `databaseUrl` secret, so they instead reflect the managed-identity configuration (server name, managed identity client ID) needed at deploy time.

## Capabilities

### New Capabilities
- `azure-sql-data-access`: The Go API's data-access behavior against Azure SQL Database — connection/auth method, query dialect, and error handling for the users/accounts/transactions domain.
- `azure-sql-schema`: The T-SQL schema definition (tables, constraints, defaults) that the API depends on, replacing the Postgres Drizzle schema as the source of truth for the Azure SQL deployment target.
- `aks-workload-identity-auth`: AKS-to-Azure-SQL authentication via workload identity federation and a user-assigned managed identity, replacing connection-string-based secrets for this deployment.

### Modified Capabilities
(none — no existing specs predate this change)

## Impact

- **Code**: `api-server/go.mod`, `api-server/internal/db/db.go`, all files in `api-server/internal/handlers/`.
- **Schema**: New T-SQL DDL script (location TBD in design.md); `database/schema/*.ts` retired from the Azure SQL path.
- **Deployment**: `deploy/helm/minibank-api/` (values, templates for service account/identity), `azure-pipelines-backend.yml` (variable group contents and one-time setup docs).
- **Azure resources**: Requires an Azure SQL Database, a user-assigned managed identity, workload identity federation enabled on the AKS cluster/namespace, and an AAD role grant on the SQL database for that identity. No new AKS/ACR/APIM provisioning — those already exist.
- **Frontend**: No changes — the Angular app talks to the API via relative `/api/*` paths regardless of the backend's database.
