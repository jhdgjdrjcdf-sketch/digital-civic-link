
use uuid::Uuid;

use crate::{
    error::AppError,
    state::AppState,
};

pub async fn record(
    state: &AppState,
    actor_id: Uuid,
    action: &str,
    target_id: Option<Uuid>,
) -> Result<(), AppError> {
    if action.is_empty() || action.len() > 80 {
        return Err(AppError::InvalidRequest);
    }

    sqlx::query(
        r#"
        INSERT INTO security_audit_logs (
            actor_id,
            action,
            target_id
        )
        VALUES ($1, $2, $3)
        "#,
    )
    .bind(actor_id)
    .bind(action)
    .bind(target_id)
    .execute(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(())
}
