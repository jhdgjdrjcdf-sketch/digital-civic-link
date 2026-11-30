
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

#[derive(Debug, Serialize)]
pub struct AcknowledgeAlertResponse {
    pub success: bool,
    pub alert_id: Uuid,
    pub acknowledged_at: DateTime<Utc>,
}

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

pub async fn alerts(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<ListQuery>,
) -> Result<Json<Vec<SecurityAlert>>, AppError> {
    let _user = authorize(
    &state,
    &headers,
    "security.alerts.view",
).await?;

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
    let _user = authorize(
    &state,
    &headers,
    "security.audit.view",
).await?;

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

/// Acknowledges an alert and records the administrator action.
pub async fn acknowledge_alert(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(alert_id): Path<Uuid>,
) -> Result<Json<AcknowledgeAlertResponse>, AppError> {
    let user = authorize(
    &state,
    &headers,
    "security.alerts.manage",
).await?;

    let acknowledged_at = sqlx::query_scalar::<_, DateTime<Utc>>(
        r#"
        UPDATE security_alerts
        SET acknowledged_at = NOW()
        WHERE id = $1
          AND acknowledged_at IS NULL
        RETURNING acknowledged_at
        "#,
    )
    .bind(alert_id)
    .fetch_optional(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    let Some(acknowledged_at) = acknowledged_at else {
        let exists = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT 1 FROM security_alerts WHERE id = $1)",
        )
        .bind(alert_id)
        .fetch_one(&state.db)
        .await
        .map_err(|_| AppError::Internal)?;

        if !exists {
            return Err(AppError::NotFound);
        }

        return Err(AppError::InvalidRequest);
    };

    security_audit::record(
        &state,
        user.id,
        "security_alert_acknowledged",
        Some(alert_id),
    )
    .await?;

    Ok(Json(AcknowledgeAlertResponse {
        success: true,
        alert_id,
        acknowledged_at,
    }))
}
