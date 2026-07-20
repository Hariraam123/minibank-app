## ADDED Requirements

### Requirement: Frontend deploys to an Azure App Service Web App
The Angular frontend SHALL be built and deployed as a container image to an Azure App Service Web App (Linux, custom container), replacing the previous Azure Static Web Apps deployment target.

#### Scenario: Pipeline builds and pushes the frontend container image
- **WHEN** the frontend Release pipeline runs after a change under `frontend/*`
- **THEN** the Angular app is built in production configuration, packaged into a container image via the frontend `Dockerfile`, and pushed to the Azure Container Registry already used by the backend pipeline

#### Scenario: Pipeline updates the Web App to the new image
- **WHEN** the frontend Release stage runs after a successful image push
- **THEN** the target Azure App Service Web App is updated to run the newly pushed image tag, without requiring a Static Web Apps deployment token

### Requirement: Web App serves the Angular SPA with client-side route fallback
The container served by the Web App SHALL serve `index.html` for any path that does not match a static asset, so that direct navigation to any of the Angular app's client-side routes succeeds.

#### Scenario: Direct navigation to a client-side route
- **WHEN** a browser requests a path corresponding to one of the Angular app's lazy-loaded routes (e.g. `/accounts/123`) directly, rather than via in-app navigation
- **THEN** the Web App responds with `index.html` (HTTP 200) instead of a 404, and the Angular router resolves the route client-side

### Requirement: Web App listens on the configured container port
The Web App SHALL be configured with a `WEBSITES_PORT` app setting matching the port the frontend container listens on, so App Service correctly proxies traffic to the container.

#### Scenario: Container port matches Web App configuration
- **WHEN** the frontend container starts inside the Web App
- **THEN** it listens on port 8080, and the Web App's `WEBSITES_PORT` app setting is set to `8080`
