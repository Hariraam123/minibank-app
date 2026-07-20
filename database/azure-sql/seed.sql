-- Demo seed data for MiniBank on Azure SQL.
-- Run this once after schema.sql. Guarded as a single unit — if the demo
-- customer (alice.morgan@example.com) already exists, the whole block is
-- skipped, so it's safe to re-run.
--
-- Provides the accounts backing the frontend's login demo credentials:
--   Customer: alice.morgan@example.com / password123
--   (Employee sign-in is a client-side-only check, not backed by a row here.)

IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE email = 'alice.morgan@example.com')
BEGIN
    DECLARE @aliceId INT, @bobId INT, @carolId INT, @davidId INT, @emmaId INT;

    INSERT INTO dbo.users (first_name, last_name, email, phone, address)
    VALUES ('Alice', 'Morgan', 'alice.morgan@example.com', '+1-555-0101', '12 Willow St, Springfield');
    SET @aliceId = SCOPE_IDENTITY();

    INSERT INTO dbo.users (first_name, last_name, email, phone, address)
    VALUES ('Bob', 'Chen', 'bob.chen@example.com', '+1-555-0102', '88 Oak Ave, Springfield');
    SET @bobId = SCOPE_IDENTITY();

    INSERT INTO dbo.users (first_name, last_name, email, phone, address)
    VALUES ('Carol', 'Davis', 'carol.davis@example.com', '+1-555-0103', '5 Pine Rd, Springfield');
    SET @carolId = SCOPE_IDENTITY();

    INSERT INTO dbo.users (first_name, last_name, email, phone, address)
    VALUES ('David', 'Kim', 'david.kim@example.com', '+1-555-0104', '220 Maple Dr, Springfield');
    SET @davidId = SCOPE_IDENTITY();

    INSERT INTO dbo.users (first_name, last_name, email, phone, address)
    VALUES ('Emma', 'Wilson', 'emma.wilson@example.com', '+1-555-0105', '47 Birch Ln, Springfield');
    SET @emmaId = SCOPE_IDENTITY();

    DECLARE @aliceChecking INT, @aliceSavings INT, @bobChecking INT, @bobSavings INT,
            @carolChecking INT, @carolSavings INT, @davidChecking INT, @davidSavings INT,
            @emmaChecking INT;

    INSERT INTO dbo.accounts (user_id, account_number, account_type, balance)
    VALUES (@aliceId, 'MB0000000001', 'checking', 12450.75);
    SET @aliceChecking = SCOPE_IDENTITY();

    INSERT INTO dbo.accounts (user_id, account_number, account_type, balance)
    VALUES (@aliceId, 'MB0000000002', 'savings', 34200.00);
    SET @aliceSavings = SCOPE_IDENTITY();

    INSERT INTO dbo.accounts (user_id, account_number, account_type, balance)
    VALUES (@bobId, 'MB0000000003', 'checking', 5820.50);
    SET @bobChecking = SCOPE_IDENTITY();

    INSERT INTO dbo.accounts (user_id, account_number, account_type, balance)
    VALUES (@bobId, 'MB0000000004', 'savings', 18000.00);
    SET @bobSavings = SCOPE_IDENTITY();

    INSERT INTO dbo.accounts (user_id, account_number, account_type, balance)
    VALUES (@carolId, 'MB0000000005', 'checking', 2300.20);
    SET @carolChecking = SCOPE_IDENTITY();

    INSERT INTO dbo.accounts (user_id, account_number, account_type, balance)
    VALUES (@carolId, 'MB0000000006', 'savings', 9800.00);
    SET @carolSavings = SCOPE_IDENTITY();

    INSERT INTO dbo.accounts (user_id, account_number, account_type, balance)
    VALUES (@davidId, 'MB0000000007', 'checking', 7150.00);
    SET @davidChecking = SCOPE_IDENTITY();

    INSERT INTO dbo.accounts (user_id, account_number, account_type, balance)
    VALUES (@davidId, 'MB0000000008', 'savings', 22500.00);
    SET @davidSavings = SCOPE_IDENTITY();

    INSERT INTO dbo.accounts (user_id, account_number, account_type, balance)
    VALUES (@emmaId, 'MB0000000009', 'checking', 3475.60);
    SET @emmaChecking = SCOPE_IDENTITY();

    -- Recent activity per account, ending at each account's seeded balance.
    INSERT INTO dbo.transactions (account_id, type, amount, balance_after, description, created_at) VALUES
        (@aliceChecking, 'deposit',    12000.00, 12000.00, 'Payroll deposit',            DATEADD(day, -6, SYSUTCDATETIME())),
        (@aliceChecking, 'deposit',      450.75, 12450.75, 'Interest payment',           DATEADD(day, -1, SYSUTCDATETIME())),
        (@aliceSavings,  'deposit',    34200.00, 34200.00, 'Transfer from checking',     DATEADD(day, -5, SYSUTCDATETIME())),

        (@bobChecking,   'deposit',     6000.00,  6000.00, 'Payroll deposit',            DATEADD(day, -7, SYSUTCDATETIME())),
        (@bobChecking,   'withdrawal',   179.50,  5820.50, 'Utility bill',               DATEADD(day, -2, SYSUTCDATETIME())),
        (@bobSavings,    'deposit',    18000.00, 18000.00, 'Savings contribution',       DATEADD(day, -4, SYSUTCDATETIME())),

        (@carolChecking, 'deposit',     2500.00,  2500.00, 'Freelance payment',          DATEADD(day, -6, SYSUTCDATETIME())),
        (@carolChecking, 'withdrawal',   199.80,  2300.20, 'Internet bill',              DATEADD(day, -3, SYSUTCDATETIME())),
        (@carolSavings,  'deposit',    10000.00, 10000.00, 'Payroll deposit',            DATEADD(day, -5, SYSUTCDATETIME())),
        (@carolSavings,  'withdrawal',   200.00,  9800.00, 'ATM withdrawal',             DATEADD(day, -1, SYSUTCDATETIME())),

        (@davidChecking, 'deposit',     7150.00,  7150.00, 'Payroll deposit',            DATEADD(day, -3, SYSUTCDATETIME())),
        (@davidSavings,  'deposit',    22500.00, 22500.00, 'Bonus deposit',              DATEADD(day, -4, SYSUTCDATETIME())),

        (@emmaChecking,  'deposit',     3600.00,  3600.00, 'Payroll deposit',            DATEADD(day, -2, SYSUTCDATETIME())),
        (@emmaChecking,  'withdrawal',   124.40,  3475.60, 'Grocery withdrawal',         DATEADD(day, -1, SYSUTCDATETIME()));
END;
GO
