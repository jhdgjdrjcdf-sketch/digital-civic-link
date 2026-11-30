
use axum::{
    extract::{Query, State},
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

#[derive(Debug, Deserialize)]
pub struct ListQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct SecurityAlert {
    pub id: Uuid,
    pub event_id: Uuid,
    pub severity: String,
    pub title: String,
    pub message: String,
    pub acknowledged_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct AuditRecord {
    pub id: Uuid,
    pub actor_id: Uuid,
    pub action: String,
    pub target_id: Option<Uuid>,
    pub created_at: DateTime<Utc>,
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
            &format!("security-admin:{}", user.id),
            60,
            60,
        )
        .await
}

pub async fn alerts(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<ListQuery>,
) -> Result<Json<Vec<SecurityAlert>>, AppError> {
    authorize(&state, &headers).await?;

    let limit = query.limit.unwrap_or(50).clamp(1, 100);

    let rows = sqlx::query_as::<_, SecurityAlert>(
        r#"
        SELECT
            id,
            event_id,
            severity,
            title,
            message,
            acknowledged_at,
            created_at
        FROM security_alerts
        ORDER BY created_at DESC
        LIMIT $1
        "#,
    )
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(rows))
}

pub async fn audit(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<ListQuery>,
) -> Result<Json<Vec<AuditRecord>>, AppError> {
    authorize(&state, &headers).await?;

    let limit = query.limit.unwrap_or(50).clamp(1, 100);

    let rows = sqlx::query_as::<_, AuditRecord>(
        r#"
        SELECT
            id,
            actor_id,
            action,
            target_id,
            created_at
        FROM security_audit_logs
        ORDER BY created_at DESC
        LIMIT $1
        "#,
    )
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(rows))
}
