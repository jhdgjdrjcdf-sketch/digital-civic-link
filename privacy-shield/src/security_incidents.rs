
use axum::{
    extract::{Path, Query, State},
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
pub struct IncidentQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct SecurityIncident {
    pub id: Uuid,
    pub source_alert_id: Uuid,
    pub severity: String,
    pub title: String,
    pub description: String,
    pub status: String,
    pub resolution_summary: Option<String>,
    pub created_by: Uuid,
    pub updated_by: Uuid,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub closed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateIncidentRequest {
    pub status: String,
    pub resolution_summary: Option<String>,
}

async fn authorize(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<auth::AuthUser, AppError> {
    let user = auth::authenticate(state, headers).await?;

    access_gateway::require_privacy_admin(state, &user).await?;

    state
        .rate_limiter
        .check(
            &format!("security-incidents:{}", user.id),
            30,
            60,
        )
        .await?;

    Ok(user)
}

/// Lists recent security incidents.
pub async fn list_incidents(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<IncidentQuery>,
) -> Result<Json<Vec<SecurityIncident>>, AppError> {
    let _user = authorize(&state, &headers).await?;
    let limit = query.limit.unwrap_or(50).clamp(1, 100);

    let incidents = sqlx::query_as::<_, SecurityIncident>(
        r#"
        SELECT
            id,
            source_alert_id,
            severity,
            title,
            description,
            status,
            resolution_summary,
            created_by,
            updated_by,
            created_at,
            updated_at,
            closed_at
        FROM security_incidents
        ORDER BY updated_at DESC
        LIMIT $1
        "#,
    )
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(incidents))
}

/// Creates an incident from an existing security alert.
/// An alert can be converted into an incident only once.
pub async fn create_from_alert(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(alert_id): Path<Uuid>,
) -> Result<Json<SecurityIncident>, AppError> {
    let user = authorize(&state, &headers).await?;
    let mut tx = state.db.begin().await.map_err(|_| AppError::Internal)?;

    let incident = sqlx::query_as::<_, SecurityIncident>(
        r#"
        INSERT INTO security_incidents (
            source_alert_id,
            severity,
            title,
            description,
            created_by,
            updated_by
        )
        SELECT
            id,
            severity,
            title,
            message,
            $2,
            $2
        FROM security_alerts
        WHERE id = $1
        ON CONFLICT (source_alert_id) DO NOTHING
        RETURNING
            id,
            source_alert_id,
            severity,
            title,
            description,
            status,
            resolution_summary,
            created_by,
            updated_by,
            created_at,
            updated_at,
            closed_at
        "#,
    )
    .bind(alert_id)
    .bind(user.id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    let Some(incident) = incident else {
        tx.rollback().await.map_err(|_| AppError::Internal)?;
        return Err(AppError::InvalidRequest);
    };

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
    .bind(user.id)
    .bind("security_incident_created")
    .bind(incident.id)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    tx.commit().await.map_err(|_| AppError::Internal)?;

    Ok(Json(incident))
}

/// Updates an incident status and records the administrator action.
pub async fn update_incident(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(incident_id): Path<Uuid>,
    Json(input): Json<UpdateIncidentRequest>,
) -> Result<Json<SecurityIncident>, AppError> {
    let user = authorize(&state, &headers).await?;

    let allowed_status = matches!(
        input.status.as_str(),
        "open" | "investigating" | "contained" | "resolved" | "false_positive"
    );

    if !allowed_status {
        return Err(AppError::InvalidRequest);
    }

    let resolution_summary = input
        .resolution_summary
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());

    if matches!(input.status.as_str(), "resolved" | "false_positive")
        && resolution_summary.is_none()
    {
        return Err(AppError::InvalidRequest);
    }

    if resolution_summary
        .is_some_and(|value| value.chars().count() > 1000)
    {
        return Err(AppError::InvalidRequest);
    }

    let mut tx = state.db.begin().await.map_err(|_| AppError::Internal)?;

    let incident = sqlx::query_as::<_, SecurityIncident>(
        r#"
        UPDATE security_incidents
        SET
            status = $2,
            resolution_summary = COALESCE($3, resolution_summary),
            updated_by = $4,
            updated_at = NOW(),
            closed_at = CASE
                WHEN $2 IN ('resolved', 'false_positive')
                    THEN COALESCE(closed_at, NOW())
                ELSE NULL
            END
        WHERE id = $1
        RETURNING
            id,
            source_alert_id,
            severity,
            title,
            description,
            status,
            resolution_summary,
            created_by,
            updated_by,
            created_at,
            updated_at,
            closed_at
        "#,
    )
    .bind(incident_id)
    .bind(&input.status)
    .bind(resolution_summary)
    .bind(user.id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    let Some(incident) = incident else {
        tx.rollback().await.map_err(|_| AppError::Internal)?;
        return Err(AppError::NotFound);
    };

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
    .bind(user.id)
    .bind("security_incident_updated")
    .bind(incident.id)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::Internal)?;

    tx.commit().await.map_err(|_| AppError::Internal)?;

    Ok(Json(incident))
}
