## ADDED Requirements

### Requirement: T-SQL Schema as Source of Truth
The Azure SQL Database schema SHALL be defined by a versioned, idempotent T-SQL DDL script that is authoritative for the `users`, `accounts`, and `transactions` tables when deploying against Azure SQL Database, superseding the Postgres-only Drizzle schema (`database/schema/*.ts`) for this deployment target.

#### Scenario: Fresh database provisioning
- **WHEN** the DDL script is run against an empty Azure SQL Database
- **THEN** it SHALL create the `users`, `accounts`, and `transactions` tables with `IDENTITY` primary keys, foreign keys (`accounts.user_id` → `users.id`; `transactions.account_id`/`related_account_id` → `accounts.id`), and default timestamp columns

#### Scenario: Re-running the script is safe
- **WHEN** the DDL script is run again against a database where the tables already exist
- **THEN** it SHALL detect the existing objects and make no changes, without erroring or duplicating tables/constraints

### Requirement: Money and Enum Column Representation
Monetary columns SHALL use `DECIMAL(15,2)`, and columns that were Postgres native enums (`account_type`, `status` on accounts, `type` on transactions) SHALL use a constrained text column enforced by a `CHECK` constraint with the same allowed values as today (`checking`/`savings`; `active`/`frozen`/`closed`; `deposit`/`withdrawal`/`transfer_in`/`transfer_out`).

#### Scenario: Invalid account type rejected
- **WHEN** an `INSERT` attempts to set `accounts.account_type` to a value outside `('checking','savings')`
- **THEN** the database SHALL reject the insert via the `CHECK` constraint

#### Scenario: Invalid transaction type rejected
- **WHEN** an `INSERT` attempts to set `transactions.type` to a value outside `('deposit','withdrawal','transfer_in','transfer_out')`
- **THEN** the database SHALL reject the insert via the `CHECK` constraint

### Requirement: Unique Email Constraint
The `users` table SHALL enforce a uniqueness constraint on `email`, matching the current Postgres schema's `unique()` modifier.

#### Scenario: Duplicate email insert fails at the database level
- **WHEN** an `INSERT` attempts to add a user with an `email` value already present in the table
- **THEN** the database SHALL reject the insert with a unique-constraint violation (error number 2627 or 2601)
