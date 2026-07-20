# MiniBank — Three-Tier Banking Application

A full-stack banking demo built with **Angular 19** (frontend), **Go** (REST API), and **Azure SQL Database**.

---

## Architecture

```
┌─────────────────────┐     HTTP/JSON      ┌──────────────────────┐   T-SQL / Azure AD  ┌──────────────────┐
│  Angular 19 Frontend│ ─────────────────► │  Go REST API (stdlib) │ ──────────────────► │  Azure SQL       │
│  (ng serve / SSR)   │                    │  net/http +           │  (workload identity, │  Database        │
│  Port: 19060        │                    │  go-mssqldb/azuread    │   no password)       │                  │
└─────────────────────┘                    │  Port: 8080           │                      └──────────────────┘
                                            └──────────────────────┘
```

The pod authenticates to Azure SQL Database via AKS workload identity federation and a
user-assigned managed identity — see `deploy/helm/minibank-api` and
`api-server/internal/db/db.go`. No database password is stored anywhere in this repo.

---

## Directory Structure

```
minibank-source/
├── api-server/                   # Go REST API
│   ├── go.mod
│   ├── go.sum
│   ├── cmd/server/main.go        # Entry point, CORS middleware
│   └── internal/
│       ├── db/db.go              # Azure SQL connection pool (go-mssqldb/azuread, workload identity)
│       ├── models/models.go      # Shared data structs
│       └── handlers/
│           ├── handlers.go       # Router wiring + helpers
│           ├── users.go          # User CRUD
│           ├── accounts.go       # Account CRUD
│           ├── transactions.go   # Deposit / Withdraw / Transfer
│           └── dashboard.go      # Summary + recent activity
│
├── frontend/                     # Angular 19 standalone app
│   ├── package.json
│   ├── angular.json
│   ├── tsconfig.json
│   ├── tsconfig.app.json
│   └── src/
│       ├── index.html
│       ├── main.ts
│       ├── styles.css            # Global dark-theme design system
│       └── app/
│           ├── app.component.*   # Root shell with sidebar nav
│           ├── app.config.ts     # provideRouter + provideHttpClient
│           ├── app.routes.ts     # 7 lazy-loaded routes
│           ├── models/models.ts  # TypeScript interfaces
│           ├── services/bank.service.ts  # All API calls
│           └── pages/
│               ├── dashboard/    # Overview stats + recent activity
│               ├── customers/    # Customer list + create form
│               ├── customer-detail/  # Profile + accounts summary
│               ├── accounts/     # Account list + open-account form
│               ├── account-detail/   # Account info + tx history
│               ├── transactions/ # Global ledger, paginated
│               └── transfer/     # Tabbed Transfer / Deposit / Withdraw
│
└── database/
    ├── schema/                   # Drizzle ORM schema (TypeScript) — describes the
    │   │                         # original PostgreSQL design only, not used for Azure SQL
    │   ├── users.ts
    │   ├── accounts.ts
    │   └── transactions.ts
    └── azure-sql/
        └── schema.sql             # Authoritative T-SQL DDL for the Azure SQL deployment target
```

---

## API Endpoints (Go — port 8080)

| Method | Path | Description |
|--------|------|-------------|
| GET | /api/healthz | Health check |
| GET | /api/users | List all users |
| POST | /api/users | Create user |
| GET | /api/users/{userId} | Get user |
| GET | /api/users/{userId}/accounts | User's accounts |
| GET | /api/users/{userId}/summary | User financial summary |
| GET | /api/accounts | List all accounts |
| POST | /api/accounts | Open account |
| GET | /api/accounts/{accountId} | Get account |
| GET | /api/accounts/{accountId}/transactions | Account transactions |
| GET | /api/transactions | Global ledger (limit/offset) |
| POST | /api/transactions/deposit | Deposit |
| POST | /api/transactions/withdraw | Withdraw |
| POST | /api/transactions/transfer | Transfer (debit + credit) |
| GET | /api/dashboard/summary | Bank-wide stats |
| GET | /api/dashboard/recent-activity | Recent transactions |

---

## Key Technical Notes

- **Go router**: Uses Go 1.22+ `net/http.ServeMux` with method+path patterns — no external router needed.
- **DB driver**: `github.com/microsoft/go-mssqldb`, using its `azuread` subpackage with `fedauth=ActiveDirectoryWorkloadIdentity`. No password anywhere — the pod's Azure AD identity comes from AKS workload identity federation (see `deploy/helm/minibank-api`).
- **Angular**: Standalone components with lazy-loading. `NG_CLI_ANALYTICS=false` must be set in the dev script or the CLI hangs on an interactive prompt.
- **CORS**: Applied as a middleware wrapper in `main.go` — `Access-Control-Allow-Origin: *`.
- **Money**: Stored as `DECIMAL(15,2)` in Azure SQL, cast to `FLOAT` in T-SQL queries for Go scanning.

---

## Running Locally

### Prerequisites
- Go 1.22+
- Node.js 20+ with pnpm
- An Azure SQL Database you can reach (dev/test instance is fine)
- Azure CLI (`az login`) with a user that has `db_datareader`/`db_datawriter` on that database

### 1. Database
Run `database/azure-sql/schema.sql` against your Azure SQL Database (e.g. via `sqlcmd`, Azure Data Studio, or the Azure Portal query editor) to create the tables.

Then set the server/database env vars and sign in with the Azure CLI — the API's `ActiveDirectoryDefault` auth mode picks up your `az login` session automatically (the same code path that uses AKS workload identity in production, see `api-server/internal/db/db.go`):
```bash
az login
export SQL_SERVER_FQDN="myserver.database.windows.net"
export SQL_DATABASE_NAME="minibank"
```

### 2. Go API
```bash
cd api-server
go run ./cmd/server
# Listens on :8080 by default (set PORT env var to override)
```

### 3. Angular Frontend
```bash
cd frontend
npm install
NG_CLI_ANALYTICS=false npx ng serve --host 0.0.0.0 --port 4200
# Open http://localhost:4200
# The frontend proxies /api/* to http://localhost:8080
```
