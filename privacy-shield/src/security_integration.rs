
use axum::{
    extract::State,
    http::HeaderMap,
    Json,
};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use axum::extract::Query;
use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::FromRow;

use crate::{auth, security_policy};

use crate::{
    error::AppError,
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
}

pub async fn receive_event(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(event): Json<IntegrationEvent>,
) -> Result<Json<serde_json::Value>, AppError> {
    // لا تقبل الطلبات إذا لم يتم إعداد المفتاح السري.
    let secret = std::env::var("SECURITY_INTEGRATION_KEY")
        .map_err(|_| AppError::Unavailable)?;

    if secret.len() < 32 {
        tracing::error!("Security integration key is too short");
        return Err(AppError::Unavailable);
    }

    // التحقق من مفتاح الاتصال بين الخوادم.
    let provided = headers
        .get("x-dcl-integration-key")
        .and_then(|value| value.to_str().ok())
        .ok_or(AppError::Unauthorized)?;

    let expected_hash = Sha256::digest(secret.as_bytes());
    let provided_hash = Sha256::digest(provided.as_bytes());

    if expected_hash[..].ct_eq(&provided_hash[..]).unwrap_u8() != 1 {
        return Err(AppError::Unauthorized);
    }

    // تحديد معدل استقبال الأحداث.
    state
        .rate_limiter
        .check("security-integration-bridge", 300, 60)
        .await
        .map_err(|_| AppError::RateLimited)?;

    // التحقق من محتوى الحدث.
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

    // تخزين الحدث في سجل التكامل المركزي.
    sqlx::query(
        r#"
        INSERT INTO security_integration_events (
            section,
            action,
            risk_level,
            summary
        )
        VALUES ($1, $2, $3, $4)
        "#
    )
    .bind(section)
    .bind(action)
    .bind(risk)
    .bind(summary)
    .execute(&state.db)
    .await
    .map_err(|error| {
        tracing::error!("Integration event insert failed: {}", error);
        AppError::Internal
    })?;

    Ok(Json(serde_json::json!({
        "success": true,
        "message": "Security event received"
    })))
}
