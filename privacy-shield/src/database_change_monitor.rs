
use axum::{
    extract::{Query, State},
    http::HeaderMap,
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    access_gateway,
    auth,
    error::AppError,
    state::AppState,
};

#[derive(Debug, Deserialize)]
pub struct ChangeQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct DatabaseChange {
    pub id: Uuid,
    pub table_name: String,
    pub operation: String,
    pub target_id: Option<Uuid>,
    pub changed_columns: Vec<String>,
    pub database_role: String,
    pub transaction_id: i64,
    pub created_at: DateTime<Utc>,
}

async fn authorize(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<(), AppError> {
    let user = auth::authenticate(state, headers).await?;

    access_gateway::require_privacy_admin(state, &user).await?;

    state
        .rate_limiter
        .check(
            &format!("database-change-monitor:{}", user.id),
            30,
            60,
        )
        .await?;

    Ok(())
}

/// Returns recent metadata-only database change records.
pub async fn list_changes(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<ChangeQuery>,
) -> Result<Json<Vec<DatabaseChange>>, AppError> {
    authorize(&state, &headers).await?;

    let limit = query.limit.unwrap_or(50).clamp(1, 100);

    let changes = sqlx::query_as::<_, DatabaseChange>(
        r#"
        SELECT
            id,
            table_name,
            operation,
            target_id,
            changed_columns,
            database_role,
            transaction_id,
            created_at
        FROM security_database_changes
        ORDER BY created_at DESC
        LIMIT $1
        "#,
    )
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(changes))
}
