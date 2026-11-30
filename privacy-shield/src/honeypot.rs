
use axum::{
    extract::State,
    http::StatusCode,
    Json,
};
use serde::Serialize;
use uuid::Uuid;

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
) -> Result<(StatusCode, Json<DecoyResponse>), AppError> {
    const EVENT_TYPE: &str = "honeypot_probe";

    // A temporary process-wide limit for decoy traffic.
    state
        .rate_limiter
        .check("honeypot:global", 120, 60)
        .await?;

    let recent_count = sqlx::query_scalar::<_, i64>(
        r#"
        SELECT COUNT(*)::BIGINT
        FROM security_events
        WHERE event_type = $1
          AND created_at > NOW() - INTERVAL '15 minutes'
        "#,
    )
    .bind(EVENT_TYPE)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    let risk_level = security_engine::evaluate_risk(
        EVENT_TYPE,
        recent_count,
    )
    .await;

    // Only a fixed event description is stored.
    let event_id = sqlx::query_scalar::<_, Uuid>(
        r#"
        INSERT INTO security_events (
            event_type,
            risk_level,
            summary
        )
        VALUES ($1, $2, $3)
        RETURNING id
        "#,
    )
    .bind(EVENT_TYPE)
    .bind(&risk_level)
    .bind("Request reached an isolated decoy endpoint")
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    if risk_level == "high" || risk_level == "critical" {
        let (title, message) = if risk_level == "critical" {
            (
                "حدث أمني حرج",
                "تم تسجيل حدث صنّفه محرك التقييم على أنه حرج.",
            )
        } else {
            (
                "حدث أمني مرتفع الخطورة",
                "تم تسجيل حدث صنّفه محرك التقييم على أنه مرتفع.",
            )
        };

        sqlx::query(
            r#"
            INSERT INTO security_alerts (
                event_id,
                severity,
                title,
                message
            )
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (event_id) DO NOTHING
            "#,
        )
        .bind(event_id)
        .bind(&risk_level)
        .bind(title)
        .bind(message)
        .execute(&state.db)
        .await
        .map_err(|_| AppError::Internal)?;
    }

    Ok((
        StatusCode::NOT_FOUND,
        Json(DecoyResponse {
            error: "Not found",
        }),
    ))
}
