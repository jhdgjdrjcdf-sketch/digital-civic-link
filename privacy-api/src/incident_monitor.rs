use sqlx::PgPool;
use uuid::Uuid;

/// Security events are intentionally metadata-only: never pass tokens, PII, document bytes or raw IPs.
pub async fn record(pool: &PgPool, actor_id: Option<Uuid>, event_type: &'static str) {
    let _ = sqlx::query("INSERT INTO privacy_security_events(actor_id, event_type) VALUES($1, $2)")
        .bind(actor_id).bind(event_type).execute(pool).await;
}
