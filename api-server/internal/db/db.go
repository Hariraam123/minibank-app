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

	db := sql.OpenDB(connector)
	if err := db.Ping(); err != nil {
		return nil, fmt.Errorf("failed to ping db: %w", err)
	}
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(5)
	return db, nil
}
