
use axum::{
    extract::State,
    http::StatusCode,
    Json,
};

use serde::Serialize;

use crate::{
    error::AppError,
    security_engine,
    state::AppState,
};

#[derive(Serialize)]
pub struct DecoyResponse {
    error: &'static str,
}

pub async fn trap(
    State(state): State<AppState>,
) -> Result<
    (StatusCode, Json<DecoyResponse>),
    AppError
> {
    const EVENT_TYPE: &str = "honeypot_probe";

    // Count recent attempts without storing raw IP addresses.
    let recent_count = sqlx::query_scalar::<_, i64>(
        r#"
        SELECT COUNT(*)::BIGINT
        FROM security_events
        WHERE event_type = $1
          AND created_at > NOW() - INTERVAL '15 minutes'
        "#
    )
    .bind(EVENT_TYPE)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    // C++ risk engine. Falls back to medium if unavailable.
    let risk_level = security_engine::evaluate_risk(
        EVENT_TYPE,
        recent_count,
    ).await;

    // Never save request bodies, credentials, or personal data.
    sqlx::query(
        r#"
        INSERT INTO security_events (
            event_type,
            risk_level,
            summary
        )
        VALUES ($1, $2, $3)
        "#
    )
    .bind(EVENT_TYPE)
    .bind(risk_level)
    .bind("Request reached an isolated decoy endpoint")
    .execute(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok((
        StatusCode::NOT_FOUND,
        Json(DecoyResponse {
            error: "Not found",
        }),
    ))
}
