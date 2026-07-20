# MiniBank — Three-Tier Banking Application

A full-stack banking demo built with **Angular 19** (frontend), **Go** (REST API), and **PostgreSQL** (database).

---

## Architecture

```
┌─────────────────────┐     HTTP/JSON      ┌──────────────────────┐     SQL      ┌──────────────┐
│  Angular 19 Frontend│ ─────────────────► │  Go REST API (stdlib) │ ───────────► │  PostgreSQL  │
│  (ng serve / SSR)   │                    │  net/http + lib/pq    │              │  (Drizzle    │
│  Port: 19060        │                    │  Port: 8080           │              │   schema)    │
└─────────────────────┘                    └──────────────────────┘              └──────────────┘
```

---

## Directory Structure

```
minibank-source/
├── api-server/                   # Go REST API
│   ├── go.mod
│   ├── go.sum
│   ├── cmd/server/main.go        # Entry point, CORS middleware
│   └── internal/
│       ├── db/db.go              # PostgreSQL connection pool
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
    └── schema/                   # Drizzle ORM schema (TypeScript)
        ├── users.ts
        ├── accounts.ts
        └── transactions.ts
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
- **DB driver**: `github.com/lib/pq` — `pgx` is blocked by Replit's package firewall due to a CVE in a transitive dependency.
- **Angular**: Standalone components with lazy-loading. `NG_CLI_ANALYTICS=false` must be set in the dev script or the CLI hangs on an interactive prompt.
- **CORS**: Applied as a middleware wrapper in `main.go` — `Access-Control-Allow-Origin: *`.
- **Money**: Stored as `NUMERIC(15,2)` in PostgreSQL, cast to `float8` in SQL queries for Go scanning.

---

## Running Locally

### Prerequisites
- Go 1.22+
- Node.js 20+ with pnpm
- PostgreSQL 14+

### 1. Database
Create a PostgreSQL database and set `DATABASE_URL` in your environment:
```bash
export DATABASE_URL="postgres://user:password@localhost:5432/minibank?sslmode=disable"
```

Apply the schema (create tables matching the Drizzle schema in `database/schema/`).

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
