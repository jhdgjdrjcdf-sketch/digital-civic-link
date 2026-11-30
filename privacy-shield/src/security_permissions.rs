
use axum::{
    extract::{Path, State},
    http::HeaderMap,
    Json,
};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    access_gateway,
    auth,
    error::AppError,
    state::AppState,
};

const ALLOWED_PERMISSIONS: &[&str] = &[
    "security.dashboard.view",
    "security.events.view",
    "security.alerts.view",
    "security.alerts.manage",
    "security.audit.view",
    "security.admins.view",
    "security.admins.manage",
    "security.permissions.manage",
];

#[derive(Debug, Serialize, FromRow)]
pub struct AdminPermission {
    pub user_id: Uuid,
    pub permission_key: String,
    pub granted_by: Uuid,
    pub granted_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Deserialize)]
pub struct ReplacePermissionsRequest {
    pub permissions: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct ReplacePermissionsResponse {
    pub success: bool,
    pub user_id: Uuid,
    pub permissions: Vec<String>,
}

async fn authorize_owner(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<auth::AuthUser, AppError> {
    let actor = auth::authenticate(state, headers).await?;

    // Require an active security administrator and AAL2.
    access_gateway::require_privacy_admin(state, &actor).await?;

    let is_owner = sqlx::query_scalar::<_, bool>(
        r#"
        SELECT EXISTS (
            SELECT 1
            FROM privacy_security_owners
            WHERE user_id = $1
        )
        "#,
    )
    .bind(actor.id)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    if !is_owner {
        return Err(AppError::Forbidden);
    }

    state
        .rate_limiter
        .check(
            &format!("security-permissions-owner:{}", actor.id),
            20,
            60,
        )
        .await?;

    Ok(actor)
}

/// List permissions assigned to one existing security admin.
pub async fn list_permissions(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(target_user_id): Path<Uuid>,
) -> Result<Json<Vec<AdminPermission>>, AppError> {
    let _actor = authorize_owner(&state, &headers).await?;

    let target_exists = sqlx::query_scalar::<_, bool>(
        r#"
        SELECT EXISTS (
            SELECT 1
            FROM privacy_admins
            WHERE user_id = $1
        )
        "#,
    )
    .bind(target_user_id)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    if !target_exists {
        return Err(AppError::NotFound);
    }

    let rows = sqlx::query_as::<_, AdminPermission>(
        r#"
        SELECT
            user_id,
            permission_key,
            granted_by,
            granted_at
        FROM privacy_admin_permissions
        WHERE user_id = $1
        ORDER BY permission_key ASC
        "#,
    )
    .bind(target_user_id)
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(rows))
}

/// Replace the complete permission set for an existing admin.
pub async fn replace_permissions(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(target_user_id): Path<Uuid>,
    Json(request): Json<ReplacePermissionsRequest>,
) -> Result<Json<ReplacePermissionsResponse>, AppError> {
    let actor = authorize_owner(&state, &headers).await?;

    if request.permissions.len() > ALLOWED_PERMISSIONS.len() {
        return Err(AppError::InvalidRequest);
    }

    // Reject unknown permissions and duplicates.
    let mut unique = std::collections::HashSet::new();

    for permission in &request.permissions {
        if !ALLOWED_PERMISSIONS.contains(&permission.as_str())
            || !unique.insert(permission)
        {
            return Err(AppError::InvalidRequest);
        }
    }

    let target_exists = sqlx::query_scalar::<_, bool>(
        r#"
        SELECT EXISTS (
            SELECT 1
            FROM privacy_admins
            WHERE user_id = $1
        )
        "#,
    )
    .bind(target_user_id)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    if !target_exists {
        return Err(AppError::NotFound);
    }

    let mut tx = state.db.begin().await
        .map_err(|_| AppError::Internal)?;

    // Replace permissions atomically.
    sqlx::query(
        r#"
        DELETE FROM privacy_admin_permissions
        WHERE user_id = $1
        "#,
    )
    .bind(target_user_id)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    for permission in &request.permissions {
        sqlx::query(
            r#"
            INSERT INTO privacy_admin_permissions
                (user_id, permission_key, granted_by)
            VALUES ($1, $2, $3)
            "#,
        )
        .bind(target_user_id)
        .bind(permission)
        .bind(actor.id)
        .execute(&mut *tx)
        .await
        .map_err(|_| AppError::Internal)?;
    }

    sqlx::query(
        r#"
        INSERT INTO security_audit_logs
            (actor_id, action, target_id)
        VALUES ($1, $2, $3)
        "#,
    )
    .bind(actor.id)
    .bind("security_permissions_replaced")
    .bind(target_user_id)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    tx.commit()
        .await
        .map_err(|_| AppError::Internal)?;

    Ok(Json(ReplacePermissionsResponse {
        success: true,
        user_id: target_user_id,
        permissions: request.permissions,
    }))
}
