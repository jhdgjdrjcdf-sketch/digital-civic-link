
use axum::{
    extract::{Query, State},
    routing::{get, post, put},
    Json,
    Router,
};
use serde::{Deserialize, Serialize};

use crate::{
    error::AppError,
    honeypot,
    security_center,
    security_admins,
    security_incidents,
    database_change_monitor,
    security_permissions,
    security_reports,
    security_anomalies,
    security_integration,
    security_operations,
    state::AppState,
    verification_service,
};

#[derive(Deserialize)]
struct VerifyQuery {
    token: String,
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
}

#[derive(Serialize)]
struct VerifyResponse {
    valid: bool,
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse { status: "ok" })
}

async fn verify(
    State(state): State<AppState>,
    Query(query): Query<VerifyQuery>,
) -> Result<Json<VerifyResponse>, AppError> {
    let valid =
        verification_service::verify_token(&state, &query.token).await?;

    Ok(Json(VerifyResponse { valid }))
}

pub fn create_router(state: AppState) -> Router {
    Router::new()
        // Health
        .route("/health", get(health))

        // Membership verification
        .route("/api/v1/verify", get(verify))

        // Honeypot endpoints
        .route(
            "/decoy/admin",
            get(honeypot::trap).post(honeypot::trap),
        )
        .route(
            "/decoy/api/config",
            get(honeypot::trap).post(honeypot::trap),
        )
        .route(
            "/decoy/login",
            get(honeypot::trap).post(honeypot::trap),
        )

        // Security Center
        .route(
            "/api/v1/security/summary",
            get(security_center::summary),
        )
        .route(
            "/api/v1/security/events",
            get(security_center::events),
        )
        .route(
            "/api/v1/security/events/{event_id}/ack",
            post(security_center::acknowledge),
        )

        // Security Operations
        .route(
            "/api/v1/security/alerts/{alert_id}/ack",
            post(security_operations::acknowledge_alert),
        )
        .route(
            "/api/v1/security/audit",
            get(security_operations::audit),
        )

// Security Administrators Management
.route(
    "/api/v1/security/admins",
    get(security_admins::list_admins),
)
.route(
    "/api/v1/security/admins/{target_user_id}/status",
    post(security_admins::update_admin_status),
)

// Fine-grained Security Permissions
.route(
    "/api/v1/security/admins/{target_user_id}/permissions",
    get(security_permissions::list_permissions)
        .put(security_permissions::replace_permissions),
)

// Database Change Monitoring
.route(
    "/api/v1/security/database-changes",
    get(database_change_monitor::list_changes),
)

// Security Anomaly Detection
.route(
    "/api/v1/security/anomalies",
    get(security_anomalies::list_anomalies),
)

// Security Incident Management
.route(
    "/api/v1/security/incidents",
    get(security_incidents::list_incidents),
)
.route(
    "/api/v1/security/alerts/{alert_id}/incident",
    post(security_incidents::create_from_alert),
)
.route(
    "/api/v1/security/incidents/{incident_id}",
    put(security_incidents::update_incident),
)

// Security Reports & Analytics
.route(
    "/api/v1/security/reports/overview",
    get(security_reports::overview),
)
.route(
    "/api/v1/security/reports/events",
    get(security_reports::event_breakdown),
)

// Security Integration Bridge
.route(
    "/api/v1/security/integration/events",
    get(security_integration::list_events)
        .post(security_integration::receive_event),
)

        .with_state(state)
}
