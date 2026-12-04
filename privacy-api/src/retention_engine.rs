use sqlx::Row;
use std::time::Duration;
use tokio::time::interval;
use tracing::{info, warn};
use uuid::Uuid;

use crate::{audit_engine, state::AppState};

pub async fn run(state: AppState) {
    if state.retention_days == 0 {
        warn!("Identity retention purge is disabled: set IDENTITY_RETENTION_DAYS only after approving a documented retention policy");
        return;
    }
    let mut ticker = interval(Duration::from_secs(24 * 60 * 60));
    loop {
        ticker.tick().await;
        match purge_expired(&state).await {
            Ok(count) => info!(purged_identity_records = count, "retention cycle completed"),
            Err(_) => warn!("retention cycle failed; no sensitive data was logged"),
        }
    }
}

async fn purge_expired(state: &AppState) -> Result<usize, sqlx::Error> {
    let rows = sqlx::query("DELETE FROM identity_vault WHERE expires_at IS NOT NULL AND expires_at <= NOW() RETURNING membership_id")
        .fetch_all(&state.db).await?;
    for row in &rows {
        let membership_id: Uuid = row.try_get("membership_id")?;
        audit_engine::write_event_pool(&state.db, None, Some(membership_id), "IDENTITY_PURGED_BY_RETENTION").await;
    }
    Ok(rows.len())
}
