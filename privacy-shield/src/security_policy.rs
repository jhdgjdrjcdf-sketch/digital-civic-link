
use crate::{
    auth::AuthUser,
    error::AppError,
    state::AppState,
    access_gateway,
};

/// Checks whether an administrator owns the security system.
async fn is_security_owner(
    state: &AppState,
    user_id: uuid::Uuid,
) -> Result<bool, AppError> {
    sqlx::query_scalar::<_, bool>(
        r#"
        SELECT EXISTS (
            SELECT 1
            FROM privacy_security_owners
            WHERE user_id = $1
        )
        "#,
    )
    .bind(user_id)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)
}

/// Enforces one fine-grained security permission.
///
/// Security owners retain full access.
/// Other administrators must have the exact permission assigned.
pub async fn require_permission(
    state: &AppState,
    user: &AuthUser,
    permission_key: &str,
) -> Result<(), AppError> {
    access_gateway::require_privacy_admin(state, user).await?;

    let owner = is_security_owner(state, user.id).await?;

    if owner {
        return Ok(());
    }

    let allowed = sqlx::query_scalar::<_, bool>(
        r#"
        SELECT EXISTS (
            SELECT 1
            FROM privacy_admin_permissions
            WHERE user_id = $1
              AND permission_key = $2
        )
        "#,
    )
    .bind(user.id)
    .bind(permission_key)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    if !allowed {
        return Err(AppError::Forbidden);
    }

    Ok(())
}
