
use axum::{
    extract::{Path, Query, State},
    http::HeaderMap,
    Json,
};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    access_gateway,
    auth,
    error::AppError,
    security_audit,
    state::AppState,
};

/// Authenticates the user, verifies administrator permissions,
/// and applies a per-user request limit.

 async fn authorize(
    state: &AppState,
    headers: &HeaderMap,
    permission: &str,
) -> Result<auth::AuthUser, AppError> {
    let user = auth::authenticate(state, headers).await?;

    crate::security_policy::require_permission(
        state,
        &user,
        permission,
    ).await?;

    state.rate_limiter.check(
        &format!("security-admin:{}", user.id),
        60,
        60,
    ).await?;

    Ok(user)
}
    state
        .rate_limiter
        .check(
            &format!("security-admin:{}", user.id),
            60,
            60,
        )
        .await?;

    Ok(user)
}

#[derive(Debug, Serialize, FromRow)]
pub struct SecurityEvent {
    pub id: Uuid,
    pub event_type: String,
    pub risk_level: String,
    pub summary: String,
    pub acknowledged_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct SecuritySummary {
    pub total_24h: i64,
    pub high_risk: i64,
    pub critical_risk: i64,
    pub unacknowledged: i64,
}

#[derive(Debug, Deserialize)]
pub struct EventsQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct AcknowledgeResponse {
    pub success: bool,
    pub event_id: Uuid,
}

/// Returns the security dashboard summary.
pub async fn summary(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<SecuritySummary>, AppError> {
    let _user = authorize(
    &state,
    &headers,
    "security.dashboard.view",
).await?;

    let result = sqlx::query_as::<
        _,
        (i64, i64, i64, i64),
    >(
        r#"
        SELECT
            COUNT(*) FILTER (
                WHERE created_at > NOW() - INTERVAL '24 hours'
            )::BIGINT,

            COUNT(*) FILTER (
                WHERE risk_level = 'high'
                  AND created_at > NOW() - INTERVAL '24 hours'
            )::BIGINT,

            COUNT(*) FILTER (
                WHERE risk_level = 'critical'
                  AND created_at > NOW() - INTERVAL '24 hours'
            )::BIGINT,

            COUNT(*) FILTER (
                WHERE acknowledged_at IS NULL
            )::BIGINT

        FROM security_events
        "#,
    )
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(SecuritySummary {
        total_24h: result.0,
        high_risk: result.1,
        critical_risk: result.2,
        unacknowledged: result.3,
    }))
}

/// Returns recent security events.
pub async fn events(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<EventsQuery>,
) -> Result<Json<Vec<SecurityEvent>>, AppError> {
    let _user = authorize(
    &state,
    &headers,
    "security.events.view",
).await?;

    let limit = query
        .limit
        .unwrap_or(50)
        .clamp(1, 100);

    let records = sqlx::query_as::<
        _,
        SecurityEvent,
    >(
        r#"
        SELECT
            id,
            event_type,
            risk_level,
            summary,
            acknowledged_at,
            created_at
        FROM security_events
        ORDER BY created_at DESC
        LIMIT $1
        "#,
    )
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(records))
}

/// Marks a security event as acknowledged and records the admin action.
pub async fn acknowledge(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(event_id): Path<Uuid>,
) -> Result<Json<AcknowledgeResponse>, AppError> {
   
  let _user = authorize(
    &state,
    &headers,
    "security.events.view",
).await?;

    let result = sqlx::query(
        r#"
        UPDATE security_events
        SET acknowledged_at = COALESCE(
            acknowledged_at,
            NOW()
        )
        WHERE id = $1
        "#,
    )
    .bind(event_id)
    .execute(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    // Record who acknowledged this event.
    security_audit::record(
        &state,
        user.id,
        "security_event_acknowledged",
        Some(event_id),
    )
    .await?;

    Ok(Json(AcknowledgeResponse {
        success: true,
        event_id,
    }))
}
