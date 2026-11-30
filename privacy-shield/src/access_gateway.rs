
use crate::{
    auth::AuthUser,
    error::AppError,
    security_event_logger,
    state::AppState,
};

pub async fn require_privacy_admin(
    state: &AppState,
    user: &AuthUser,
) -> Result<(), AppError> {
    // يجب أن يكون التحقق الثنائي مفعلاً.
    if user.aal.as_deref() != Some("aal2") {
        security_event_logger::admin_access_denied(state).await;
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
        security_event_logger::admin_access_denied(state).await;
        return Err(AppError::Forbidden);
    }

    Ok(())
}
