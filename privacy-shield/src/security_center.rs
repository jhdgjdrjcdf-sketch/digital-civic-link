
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
    state::AppState,
};

async fn authorize(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<(), AppError> {

    let user = auth::authenticate(
        state,
        headers,
    ).await?;

    access_gateway::require_privacy_admin(
        state,
        &user,
    ).await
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

pub async fn summary(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<SecuritySummary>, AppError> {

    authorize(&state, &headers).await?;

    let result = sqlx::query_as::<
        _,
        (i64, i64, i64, i64)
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
        "#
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

pub async fn events(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<EventsQuery>,
) -> Result<Json<Vec<SecurityEvent>>, AppError> {

    authorize(&state, &headers).await?;

    let limit = query.limit
        .unwrap_or(50)
        .clamp(1, 100);

    let records = sqlx::query_as::<
        _,
        SecurityEvent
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
        "#
    )
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(records))
}

pub async fn acknowledge(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(event_id): Path<Uuid>,
) -> Result<Json<AcknowledgeResponse>, AppError> {

    authorize(&state, &headers).await?;

    let result = sqlx::query(
        r#"
        UPDATE security_events
        SET acknowledged_at = COALESCE(
            acknowledged_at,
            NOW()
        )
        WHERE id = $1
        "#
    )
    .bind(event_id)
    .execute(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }

    Ok(Json(AcknowledgeResponse {
        success: true,
        event_id,
    }))
}
