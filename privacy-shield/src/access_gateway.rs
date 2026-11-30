
use crate::{
    auth::AuthUser,
    error::AppError,
    state::AppState,
};

pub async fn require_privacy_admin(
    state: &AppState,
    user: &AuthUser,
) -> Result<(), AppError> {
    if user.aal.as_deref() != Some("aal2") {
        return Err(AppError::Forbidden);
    }

    let allowed = sqlx::query_scalar::<_, bool>(
        r#"
        SELECT EXISTS (
            SELECT 1
            FROM privacy_admins
            WHERE user_id = $1
              AND enabled = TRUE
        )
        "#
    )
    .bind(user.id)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    if !allowed {
        return Err(AppError::Forbidden);
    }

    Ok(())
}
