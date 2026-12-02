
use axum::{
    extract::{Path, State},
    http::HeaderMap,
    Json,
};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    auth,
    error::AppError,
    state::AppState,
};

#[derive(Debug, Serialize, FromRow)]
pub struct SecurityAdmin {
    pub user_id: Uuid,
    pub enabled: bool,
}

#[derive(Debug, Deserialize)]
pub struct UpdateAdminStatusRequest {
    pub enabled: bool,
}

#[derive(Debug, Serialize)]
pub struct UpdateAdminStatusResponse {
    pub success: bool,
    pub user_id: Uuid,
    pub enabled: bool,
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

    state
        .rate_limiter
        .check(
            &format!("security-admin-management:{}", user.id),
            30,
            60,
        )
        .await?;

    Ok(user)
}

/// عرض مسؤولي الأمن وحالة تفعيل كل حساب.
pub async fn list_admins(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<SecurityAdmin>>, AppError> {
    let _user = authorize(
    &state,
    &headers,
    "security.admins.view",
).await?;

    let admins = sqlx::query_as::<_, SecurityAdmin>(
        r#"
        SELECT user_id, enabled
        FROM privacy_admins
        ORDER BY enabled DESC, user_id ASC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(admins))
}

/// تفعيل أو تعطيل مسؤول أمن موجود.
pub async fn update_admin_status(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(target_user_id): Path<Uuid>,
    Json(request): Json<UpdateAdminStatusRequest>,
) -> Result<Json<UpdateAdminStatusResponse>, AppError> {
    let actor = authorize(
    &state,
    &headers,
    "security.admins.manage",
).await?;

    // منع المسؤول من تعطيل حسابه بنفسه.
    if actor.id == target_user_id && !request.enabled {
        return Err(AppError::InvalidRequest);
    }

    let mut tx = state.db.begin().await
        .map_err(|_| AppError::Internal)?;

    // قفل الجدول أثناء التغيير لمنع تعطيل آخر مسؤول
    // نتيجة طلبين متزامنين.
    sqlx::query(
        "LOCK TABLE privacy_admins IN SHARE ROW EXCLUSIVE MODE"
    )
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    let current_status = sqlx::query_scalar::<_, bool>(
        r#"
        SELECT enabled
        FROM privacy_admins
        WHERE user_id = $1
        "#,
    )
    .bind(target_user_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    let Some(current_status) = current_status else {
        return Err(AppError::NotFound);
    };

    // لا تسمح بتعطيل آخر مسؤول أمن فعّال.
    if current_status && !request.enabled {
        let active_count = sqlx::query_scalar::<_, i64>(
            r#"
            SELECT COUNT(*)
            FROM privacy_admins
            WHERE enabled = TRUE
            "#,
        )
        .fetch_one(&mut *tx)
        .await
        .map_err(|_| AppError::Internal)?;

        if active_count <= 1 {
            return Err(AppError::InvalidRequest);
        }
    }

    sqlx::query(
        r#"
        UPDATE privacy_admins
        SET enabled = $1
        WHERE user_id = $2
        "#,
    )
    .bind(request.enabled)
    .bind(target_user_id)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    // تسجيل التغيير داخل المعاملة نفسها.
    let audit_action = if request.enabled {
        "security_admin_enabled"
    } else {
        "security_admin_disabled"
    };

    sqlx::query(
        r#"
        INSERT INTO security_audit_logs
            (actor_id, action, target_id)
        VALUES ($1, $2, $3)
        "#,
    )
    .bind(actor.id)
    .bind(audit_action)
    .bind(target_user_id)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    tx.commit()
        .await
        .map_err(|_| AppError::Internal)?;

    Ok(Json(UpdateAdminStatusResponse {
        success: true,
        user_id: target_user_id,
        enabled: request.enabled,
    }))
}
