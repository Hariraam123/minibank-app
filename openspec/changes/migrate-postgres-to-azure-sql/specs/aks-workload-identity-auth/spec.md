## ADDED Requirements

### Requirement: Passwordless Pod Authentication via Workload Identity
The `minibank-api` pod SHALL authenticate to Azure SQL Database using AKS workload identity federation and a user-assigned managed identity. No database password SHALL be stored as a Kubernetes secret, Helm value, or pipeline variable.

#### Scenario: Pod acquires a federated token
- **WHEN** the `minibank-api` pod starts with its service account annotated and labeled for workload identity
- **THEN** it SHALL exchange its projected service-account OIDC token for an Azure AD access token via the configured user-assigned managed identity, without reading any `DATABASE_URL` or other DB password secret

#### Scenario: Identity misconfiguration surfaces clearly
- **WHEN** the pod's service account lacks the workload identity annotation/label, or the referenced managed identity does not exist
- **THEN** token acquisition SHALL fail with an error that is surfaced in the pod's logs/readiness state, rather than the pod silently retrying against no credential

### Requirement: Least-Privilege Managed Identity Authorization
The user-assigned managed identity used by the pod SHALL be granted only the Azure SQL database roles required for the API's read/write operations, and SHALL NOT be granted database ownership or server-admin roles.

#### Scenario: Identity has read/write but not admin
- **WHEN** the managed identity's contained database user in Azure SQL is inspected
- **THEN** it SHALL be a member of `db_datareader` and `db_datawriter` only

### Requirement: Helm Chart Support for Identity-Based Auth
The `minibank-api` Helm chart SHALL expose values for the managed identity client ID and tenant ID and the Azure SQL server/database names, and SHALL configure the pod's service account with the workload identity label and annotation when these values are set — with no `databaseUrl`-style secret field remaining in the chart.

#### Scenario: Deploying with identity values set
- **WHEN** `helm upgrade --install` is run with `identity.clientId`, `identity.tenantId`, `sql.serverFqdn`, and `sql.databaseName` set
- **THEN** the rendered Deployment SHALL include the `azure.workload.identity/use: "true"` pod label, and the ServiceAccount SHALL carry the `azure.workload.identity/client-id` annotation with the given client ID
- **AND** no `databaseUrl` secret SHALL be referenced anywhere in the rendered manifests
