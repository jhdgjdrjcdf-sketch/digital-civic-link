
use axum::{
    extract::State,
    http::HeaderMap,
    Json,
};
use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::FromRow;

use crate::{
    access_gateway,
    auth,
    error::AppError,
    state::AppState,
};

#[derive(Debug, Serialize, FromRow)]
pub struct SecurityOverview {
    pub events_last_24h: i64,
    pub events_previous_24h: i64,
    pub alerts_last_24h: i64,
    pub unacknowledged_alerts: i64,
    pub open_incidents: i64,
    pub investigating_incidents: i64,
    pub resolved_incidents_last_24h: i64,
    pub critical_events_last_24h: i64,
    pub generated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct EventBreakdown {
    pub event_type: String,
    pub risk_level: String,
    pub total: i64,
}

async fn authorize(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<(), AppError> {
    let user = auth::authenticate(state, headers).await?;

    access_gateway::require_privacy_admin(state, &user).await?;

    state
        .rate_limiter
        .check(
            &format!("security-reports:{}", user.id),
            20,
            60,
        )
        .await?;

    Ok(())
}

/// Returns a 24-hour security overview.
pub async fn overview(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<SecurityOverview>, AppError> {
    authorize(&state, &headers).await?;

    let report = sqlx::query_as::<_, SecurityOverview>(
        r#"
        SELECT
            (
                SELECT COUNT(*)::BIGINT
                FROM security_events
                WHERE created_at >= NOW() - INTERVAL '24 hours'
            ) AS events_last_24h,

            (
                SELECT COUNT(*)::BIGINT
                FROM security_events
                WHERE created_at >= NOW() - INTERVAL '48 hours'
                  AND created_at < NOW() - INTERVAL '24 hours'
            ) AS events_previous_24h,

            (
                SELECT COUNT(*)::BIGINT
                FROM security_alerts
                WHERE created_at >= NOW() - INTERVAL '24 hours'
            ) AS alerts_last_24h,

            (
                SELECT COUNT(*)::BIGINT
                FROM security_alerts
                WHERE acknowledged_at IS NULL
            ) AS unacknowledged_alerts,

            (
                SELECT COUNT(*)::BIGINT
                FROM security_incidents
                WHERE status IN ('open', 'contained')
            ) AS open_incidents,

            (
                SELECT COUNT(*)::BIGINT
                FROM security_incidents
                WHERE status = 'investigating'
            ) AS investigating_incidents,

            (
                SELECT COUNT(*)::BIGINT
                FROM security_incidents
                WHERE status = 'resolved'
                  AND closed_at >= NOW() - INTERVAL '24 hours'
            ) AS resolved_incidents_last_24h,

            (
                SELECT COUNT(*)::BIGINT
                FROM security_events
                WHERE created_at >= NOW() - INTERVAL '24 hours'
                  AND risk_level = 'critical'
            ) AS critical_events_last_24h,

            NOW() AS generated_at
        "#,
    )
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(report))
}

/// Groups recent security events by event type and risk level.
pub async fn event_breakdown(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<EventBreakdown>>, AppError> {
    authorize(&state, &headers).await?;

    let rows = sqlx::query_as::<_, EventBreakdown>(
        r#"
        SELECT
            event_type,
            risk_level,
            COUNT(*)::BIGINT AS total
        FROM security_events
        WHERE created_at >= NOW() - INTERVAL '24 hours'
        GROUP BY event_type, risk_level
        ORDER BY total DESC
        LIMIT 50
        "#,
    )
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(rows))
}
