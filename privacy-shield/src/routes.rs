
use axum::{
    extract::State,
    routing::{get, post},
    Json,
    Router,
};

use serde::Serialize;

use crate::{
    error::AppError,
    honeypot,
    security_center,
    state::AppState,
    verification_service,
};

use axum::extract::{Path, Query};

use serde::Deserialize;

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
    Json(HealthResponse {
        status: "ok",
    })
}

async fn verify(
    State(state): State<AppState>,
    Query(query): Query<VerifyQuery>,
) -> Result<Json<VerifyResponse>, AppError> {

    let valid = verification_service::verify_token(
        &state,
        &query.token,
    ).await?;

    Ok(Json(VerifyResponse { valid }))
}

pub fn create_router(state: AppState) -> Router {

    Router::new()

        // Health
        .route("/health", get(health))

        // Existing certificate verification
        .route("/api/v1/verify", get(verify))

        // Defensive decoy endpoints
        .route(
            "/decoy/admin",
            get(honeypot::trap).post(honeypot::trap)
        )
        .route(
            "/decoy/api/config",
            get(honeypot::trap).post(honeypot::trap)
        )
        .route(
            "/decoy/login",
            get(honeypot::trap).post(honeypot::trap)
        )

        // Protected security center
        .route(
            "/api/v1/security/summary",
            get(security_center::summary)
        )
        .route(
            "/api/v1/security/events",
            get(security_center::events)
        )
        .route(
            "/api/v1/security/events/{event_id}/ack",
            post(security_center::acknowledge)
        )

        .with_state(state)
}
