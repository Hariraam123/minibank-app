## ADDED Requirements

### Requirement: Passwordless Connection to Azure SQL Database
The API server SHALL connect to Azure SQL Database using the `go-mssqldb` driver authenticated via an Azure AD access token, and SHALL NOT accept or require a username/password connection string.

#### Scenario: Successful connection at startup
- **WHEN** the API server starts with valid workload identity configuration (managed identity client ID, tenant ID, SQL server name, database name)
- **THEN** it SHALL acquire an Azure AD access token and establish a connection pool to Azure SQL Database without reading a `DATABASE_URL` password secret

#### Scenario: Missing identity configuration
- **WHEN** required identity configuration (managed identity client ID, SQL server name, or database name) is absent at startup
- **THEN** the server SHALL fail to start with a clear configuration error rather than attempting an unauthenticated or partially-configured connection

### Requirement: T-SQL Query Dialect
All SQL queries issued by the API SHALL use T-SQL syntax compatible with Azure SQL Database — named parameters, `OUTPUT INSERTED` clauses for insert-and-return operations, and `OFFSET/FETCH` or `TOP` for row limiting — and SHALL NOT use PostgreSQL-specific syntax (`$N` placeholders, `RETURNING`, `::type` casts, `||` concatenation, bare `LIMIT`).

#### Scenario: Creating a user returns the inserted row
- **WHEN** a client calls `POST /api/users` with valid data
- **THEN** the system SHALL insert the row and return the newly created user's fields via a single `OUTPUT INSERTED` clause, matching the current API response shape

#### Scenario: Paginated transaction listing
- **WHEN** a client calls `GET /api/transactions` with `limit` and `offset` query parameters
- **THEN** the system SHALL return exactly that page of results ordered by `created_at` descending, implemented with `OFFSET ... ROWS FETCH NEXT ... ROWS ONLY`

#### Scenario: Recent activity limited without offset
- **WHEN** a client calls `GET /api/dashboard/recent-activity` with a `limit` query parameter
- **THEN** the system SHALL return at most that many rows, implemented with `SELECT TOP (@p)`

#### Scenario: Transfer produces both ledger entries
- **WHEN** a client calls `POST /api/transactions/transfer` with a valid source and destination account
- **THEN** the system SHALL insert both the debit and credit transaction rows using `OUTPUT INSERTED`-based inserts and return both in the response, matching current behavior

### Requirement: Driver-Native Duplicate Email Detection
The system SHALL detect a duplicate-email insert failure by inspecting the SQL Server driver's native error number (2627 or 2601), not by matching driver error message text.

#### Scenario: Duplicate email rejected with a clear error
- **WHEN** a client calls `POST /api/users` with an email address that already exists
- **THEN** the system SHALL respond with HTTP 400 and "Email already registered" rather than a generic HTTP 500 error
