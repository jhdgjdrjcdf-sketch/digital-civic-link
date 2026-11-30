
use crate::{error::AppError, state::AppState};

pub async fn run_retention_policy(
    state: &AppState,
) -> Result<u64, AppError> {
    let days = state.config.identity_retention_days;

    // Zero means automatic deletion is disabled.
    if days == 0 {
        return Ok(0);
    }

    let result = sqlx::query(
        r#"
        DELETE FROM identity_vault
        WHERE created_at < NOW() - ($1 * INTERVAL '1 day')
        "#
    )
    .bind(days as f64)
    .execute(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(result.rows_affected())
}
