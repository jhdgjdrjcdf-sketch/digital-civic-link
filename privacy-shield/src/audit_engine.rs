
use crate::{error::AppError, state::AppState};
use uuid::Uuid;

pub async fn record_event(
    state: &AppState,
    actor_id: Option<Uuid>,
    event_type: &str,
    record_id: Option<Uuid>,
) -> Result<(), AppError> {
    if event_type.len() > 80 {
        return Err(AppError::InvalidRequest);
    }

    sqlx::query(
        r#"
        INSERT INTO privacy_audit
            (actor_id, event_type, record_id)
        VALUES ($1, $2, $3)
        "#
    )
    .bind(actor_id)
    .bind(event_type)
    .bind(record_id)
    .execute(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(())
}
