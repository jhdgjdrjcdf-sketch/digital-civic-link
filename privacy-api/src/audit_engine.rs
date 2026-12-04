use sqlx::{Postgres, Transaction};
use uuid::Uuid;

pub async fn write_event(
    tx: &mut Transaction<'_, Postgres>,
    actor_id: Option<Uuid>,
    membership_id: Option<Uuid>,
    event_type: &'static str,
) -> Result<(), sqlx::Error> {
    sqlx::query("INSERT INTO privacy_audit_events(actor_id, membership_id, event_type) VALUES($1, $2, $3)")
        .bind(actor_id).bind(membership_id).bind(event_type)
        .execute(&mut **tx).await?;
    Ok(())
}

pub async fn write_event_pool(
    pool: &sqlx::PgPool,
    actor_id: Option<Uuid>,
    membership_id: Option<Uuid>,
    event_type: &'static str,
) {
    let _ = sqlx::query("INSERT INTO privacy_audit_events(actor_id, membership_id, event_type) VALUES($1, $2, $3)")
        .bind(actor_id).bind(membership_id).bind(event_type)
        .execute(pool).await;
}