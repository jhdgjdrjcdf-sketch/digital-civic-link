
use axum::{
    extract::{Query, State},
    http::HeaderMap,
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use subtle::ConstantTimeEq;
use uuid::Uuid;

use crate::{
    auth,
    error::AppError,
    security_policy,
    state::AppState,
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SecuritySection {
    Membership,
    Academy,
    News,
    Offices,
    Polls,
    AdminPanel,
}

impl SecuritySection {
    fn as_str(&self) -> &'static str {
        match self {
            Self::Membership => "membership",
            Self::Academy => "academy",
            Self::News => "news",
            Self::Offices => "offices",
            Self::Polls => "polls",
            Self::AdminPanel => "admin_panel",
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SecurityAction {
    LoginFailed,
    PermissionChanged,
    RecordCreated,
    RecordUpdated,
    RecordDeleted,
    PrivilegedAction,
}

impl SecurityAction {
    fn as_str(&self) -> &'static str {
        match self {
            Self::LoginFailed => "login_failed",
            Self::PermissionChanged => "permission_changed",
            Self::RecordCreated => "record_created",
            Self::RecordUpdated => "record_updated",
            Self::RecordDeleted => "record_deleted",
            Self::PrivilegedAction => "privileged_action",
        }
    }

    fn risk_level(&self) -> &'static str {
        match self {
            Self::LoginFailed => "medium",
            Self::PermissionChanged => "high",
            Self::RecordDeleted => "medium",
            Self::PrivilegedAction => "high",
            Self::RecordCreated | Self::RecordUpdated => "low",
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct IntegrationEvent {
    pub section: SecuritySection,
    pub action: SecurityAction,
    pub summary: String,
    pub actor_id: Option<Uuid>,
}

pub async fn receive_event(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(event): Json<IntegrationEvent>,
) -> Result<Json<serde_json::Value>, AppError> {
    let secret = std::env::var("SECURITY_INTEGRATION_KEY")
        .map_err(|_| AppError::Unavailable)?;

    if secret.len() < 32 {
        tracing::error!("Security integration key is too short");
        return Err(AppError::Unavailable);
    }

    let provided = headers
        .get("x-dcl-integration-key")
        .and_then(|value| value.to_str().ok())
        .ok_or(AppError::Unauthorized)?;

    let expected_hash = Sha256::digest(secret.as_bytes());
    let provided_hash = Sha256::digest(provided.as_bytes());

    if expected_hash
        .as_slice()
        .ct_eq(provided_hash.as_slice())
        .unwrap_u8() != 1
    {
        return Err(AppError::Unauthorized);
    }

    state
        .rate_limiter
        .check("security-integration-bridge", 300, 60)
        .await?;

    let summary = event.summary.trim();

    if summary.is_empty()
        || summary.chars().count() > 160
        || summary.chars().any(char::is_control)
    {
        return Err(AppError::InvalidRequest);
    }

    let section = event.section.as_str();
    let action = event.action.as_str();
    let risk = event.action.risk_level();

    sqlx::query(
        r#"
        INSERT INTO security_integration_events (
            section,
            action,
            risk_level,
            summary,
            actor_id
        )
        VALUES ($1, $2, $3, $4, $5)
        "#,
    )
    .bind(section)
    .bind(action)
    .bind(risk)
    .bind(summary)
    .bind(event.actor_id)
    .execute(&state.db)
    .await
    .map_err(|error| {
        tracing::error!("Integration event insert failed: {}", error);
        AppError::Internal
    })?;

    Ok(Json(serde_json::json!({
        "success": true
    })))
}

#[derive(Debug, Deserialize)]
pub struct IntegrationEventsQuery {
    pub section: Option<String>,
    pub risk_level: Option<String>,
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct IntegrationEventRecord {
    pub id: Uuid,
    pub section: String,
    pub action: String,
    pub risk_level: String,
    pub summary: String,
    pub actor_id: Option<Uuid>,
    pub created_at: DateTime<Utc>,
}

pub async fn list_events(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<IntegrationEventsQuery>,
) -> Result<Json<Vec<IntegrationEventRecord>>, AppError> {
    let user = auth::authenticate(&state, &headers).await?;

    security_policy::require_permission(
        &state,
        &user,
        "security.events.view",
    )
    .await?;

    state
        .rate_limiter
        .check(
            &format!("security-integration-list:{}", user.id),
            60,
            60,
        )
        .await?;

    if let Some(section) = &query.section {
        let allowed = [
            "membership",
            "academy",
            "news",
            "offices",
            "polls",
            "admin_panel",
        ];

        if !allowed.contains(&section.as_str()) {
            return Err(AppError::InvalidRequest);
        }
    }

    if let Some(risk) = &query.risk_level {
        let allowed = ["low", "medium", "high", "critical"];

        if !allowed.contains(&risk.as_str()) {
            return Err(AppError::InvalidRequest);
        }
    }

    let limit = query.limit.unwrap_or(50).clamp(1, 100);

    let records = sqlx::query_as::<_, IntegrationEventRecord>(
        r#"
        SELECT
            id,
            section,
            action,
            risk_level,
            summary,
            actor_id,
            created_at
        FROM security_integration_events
        WHERE ($1::TEXT IS NULL OR section = $1)
          AND ($2::TEXT IS NULL OR risk_level = $2)
        ORDER BY created_at DESC
        LIMIT $3
        "#,
    )
    .bind(query.section)
    .bind(query.risk_level)
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(|error| {
        tracing::error!("Could not load integration events: {}", error);
        AppError::Internal
    })?;

    Ok(Json(records))
}
