## ADDED Requirements

### Requirement: Schema application is a repeatable pipeline step
Applying `database/azure-sql/schema.sql` to the target Azure SQL Database SHALL be an automated, repeatable pipeline step, rather than a manual, human-run instruction.

#### Scenario: Pipeline applies the schema to the existing database
- **WHEN** the database deployment pipeline/stage runs against a configured Azure SQL server and database name
- **THEN** it executes `database/azure-sql/schema.sql` against that database using Azure AD authentication (no password/connection-string secret), and the run succeeds whether the tables already exist or not

### Requirement: Schema step is safe to re-run
Because `schema.sql` guards every `CREATE TABLE`/`CREATE INDEX` with an existence check, re-running the schema deployment step SHALL NOT fail or duplicate objects when the schema is already up to date.

#### Scenario: Re-running against an already-migrated database
- **WHEN** the database deployment step runs against a database that already has the `users`, `accounts`, and `transactions` tables and their indexes
- **THEN** the step completes successfully without error and makes no changes

### Requirement: Schema step runs independently of the frontend and backend deploys
The schema deployment step SHALL be runnable on its own, separate from the frontend and backend deployment pipelines, so it can be executed as its own step in the deployment order.

#### Scenario: Running schema deployment after frontend and backend are deployed
- **WHEN** the frontend Web App and backend AKS deployment have already completed
- **THEN** the schema deployment step can be triggered on its own and, once it completes, the backend's data-dependent API endpoints (users/accounts/transactions/dashboard) become functional
