package db

import (
	"database/sql"
	"fmt"
	"os"

	"github.com/microsoft/go-mssqldb/azuread"
)

func Connect() (*sql.DB, error) {
	serverFQDN := os.Getenv("SQL_SERVER_FQDN")
	databaseName := os.Getenv("SQL_DATABASE_NAME")
	if serverFQDN == "" || databaseName == "" {
		return nil, fmt.Errorf("SQL_SERVER_FQDN and SQL_DATABASE_NAME must both be set")
	}

	// ActiveDirectoryDefault resolves to azidentity.NewDefaultAzureCredential(),
	// whose credential chain tries WorkloadIdentityCredential (using the
	// AZURE_CLIENT_ID / AZURE_TENANT_ID / AZURE_FEDERATED_TOKEN_FILE env vars
	// the AKS webhook injects when the pod's service account is annotated —
	// see deploy/helm/minibank-api) before falling back to AzureCLICredential
	// (`az login`), which is what makes this work unchanged in AKS and on a
	// developer's laptop with no separate local-auth code path.
	dsn := fmt.Sprintf("server=%s;database=%s;fedauth=ActiveDirectoryDefault", serverFQDN, databaseName)
	connector, err := azuread.NewConnector(dsn)
	if err != nil {
		return nil, fmt.Errorf("failed to create Azure SQL connector: %w", err)
	}

	// sql.OpenDB is lazy — it doesn't open a connection until first used, so
	// there's no eager Ping here. That matters for this app's rollout order:
	// the API server (and its DB-independent /api/healthz) must be able to
	// start and become ready in AKS before the Azure SQL managed-identity
	// grant (CREATE USER ... FROM EXTERNAL PROVIDER) has necessarily been
	// applied. Endpoints that actually query the database will surface their
	// own connection errors per-request until that grant exists.
	db := sql.OpenDB(connector)
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(5)
	return db, nil
}
