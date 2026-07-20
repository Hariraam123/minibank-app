-- Azure SQL Database schema for MiniBank.
-- Authoritative for the Azure SQL deployment target — supersedes the Postgres
-- Drizzle schema in database/schema/*.ts, which Azure SQL / T-SQL cannot use
-- directly (Drizzle has no SQL Server dialect). Safe to re-run.

IF OBJECT_ID(N'dbo.users', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.users (
        id         INT IDENTITY(1,1) PRIMARY KEY,
        first_name NVARCHAR(200)  NOT NULL,
        last_name  NVARCHAR(200)  NOT NULL,
        email      NVARCHAR(320)  NOT NULL,
        phone      NVARCHAR(50)   NOT NULL,
        address    NVARCHAR(500)  NOT NULL,
        created_at DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_users_email UNIQUE (email)
    );
END;
GO

IF OBJECT_ID(N'dbo.accounts', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.accounts (
        id             INT IDENTITY(1,1) PRIMARY KEY,
        user_id        INT             NOT NULL,
        account_number NVARCHAR(50)    NOT NULL,
        account_type   NVARCHAR(20)    NOT NULL,
        balance        DECIMAL(15,2)   NOT NULL DEFAULT 0.00,
        status         NVARCHAR(20)    NOT NULL DEFAULT 'active',
        created_at     DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_accounts_account_number UNIQUE (account_number),
        CONSTRAINT FK_accounts_user FOREIGN KEY (user_id) REFERENCES dbo.users (id),
        CONSTRAINT CK_accounts_account_type CHECK (account_type IN ('checking', 'savings')),
        CONSTRAINT CK_accounts_status CHECK (status IN ('active', 'frozen', 'closed'))
    );
END;
GO

IF OBJECT_ID(N'dbo.transactions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.transactions (
        id                 INT IDENTITY(1,1) PRIMARY KEY,
        account_id         INT             NOT NULL,
        related_account_id INT             NULL,
        type               NVARCHAR(20)    NOT NULL,
        amount             DECIMAL(15,2)   NOT NULL,
        balance_after      DECIMAL(15,2)   NOT NULL,
        description        NVARCHAR(1000)  NOT NULL,
        created_at         DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_transactions_account FOREIGN KEY (account_id) REFERENCES dbo.accounts (id),
        CONSTRAINT FK_transactions_related_account FOREIGN KEY (related_account_id) REFERENCES dbo.accounts (id),
        CONSTRAINT CK_transactions_type CHECK (type IN ('deposit', 'withdrawal', 'transfer_in', 'transfer_out'))
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_transactions_created_at' AND object_id = OBJECT_ID(N'dbo.transactions'))
BEGIN
    CREATE INDEX IX_transactions_created_at ON dbo.transactions (created_at DESC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_transactions_account_id' AND object_id = OBJECT_ID(N'dbo.transactions'))
BEGIN
    CREATE INDEX IX_transactions_account_id ON dbo.transactions (account_id);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_accounts_user_id' AND object_id = OBJECT_ID(N'dbo.accounts'))
BEGIN
    CREATE INDEX IX_accounts_user_id ON dbo.accounts (user_id);
END;
GO

-- Added after dbo.users already existed in some environments, so this is a
-- guarded ALTER rather than part of the CREATE TABLE above. Nullable: rows
-- created before login was backend-verified (or via POST /api/users) have
-- no password and simply can't log in until one is set.
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.users') AND name = 'password_hash')
BEGIN
    ALTER TABLE dbo.users ADD password_hash NVARCHAR(255) NULL;
END;
GO

IF OBJECT_ID(N'dbo.employees', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.employees (
        id            INT IDENTITY(1,1) PRIMARY KEY,
        first_name    NVARCHAR(200)  NOT NULL,
        last_name     NVARCHAR(200)  NOT NULL,
        email         NVARCHAR(320)  NOT NULL,
        password_hash NVARCHAR(255)  NOT NULL,
        role          NVARCHAR(50)   NOT NULL DEFAULT 'employee',
        created_at    DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_employees_email UNIQUE (email)
    );
END;
GO
