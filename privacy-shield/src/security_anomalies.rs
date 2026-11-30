
use axum::{
    extract::State,
    http::HeaderMap,
    Json,
};
use serde::Serialize;
use sqlx::FromRow;

use crate::{
    access_gateway,
    auth,
    error::AppError,
    state::AppState,
};

#[derive(Debug, Serialize, FromRow)]
pub struct SecurityAnomaly {
    pub event_type: String,
    pub current_count: i64,
    pub previous_60m_count: i64,
    pub detection_threshold: i64,
}

/// يسمح فقط لمسؤول أمني مفعّل بالاطلاع على نتائج التحليل.
async fn authorize(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<(), AppError> {
    let user = auth::authenticate(state, headers).await?;

    access_gateway::require_privacy_admin(state, &user).await?;

    state
        .rate_limiter
        .check(
            &format!("security-anomalies:{}", user.id),
            20,
            60,
        )
        .await?;

    Ok(())
}

/// يرصد الارتفاع غير المعتاد في أنواع الأحداث الأمنية خلال آخر 15 دقيقة.
///
/// تتم مقارنة العدد الحالي بعدد الأحداث في الساعة السابقة
/// مع احتساب متوسط تلك الساعة لكل 15 دقيقة.
///
/// لا ينفذ هذا المسار أي حظر أو تعديل على الحسابات.
pub async fn list_anomalies(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<SecurityAnomaly>>, AppError> {
    authorize(&state, &headers).await?;

    let anomalies = sqlx::query_as::<_, SecurityAnomaly>(
        r#"
        WITH current_window AS (
            SELECT
                event_type,
                COUNT(*)::BIGINT AS current_count
            FROM security_events
            WHERE created_at >= NOW() - INTERVAL '15 minutes'
              AND created_at < NOW()
            GROUP BY event_type
        ),
        previous_window AS (
            SELECT
                event_type,
                COUNT(*)::BIGINT AS previous_60m_count
            FROM security_events
            WHERE created_at >= NOW() - INTERVAL '75 minutes'
              AND created_at < NOW() - INTERVAL '15 minutes'
            GROUP BY event_type
        ),
        comparison AS (
            SELECT
                c.event_type,
                c.current_count,
                COALESCE(p.previous_60m_count, 0)::BIGINT
                    AS previous_60m_count
            FROM current_window c
            LEFT JOIN previous_window p
                ON p.event_type = c.event_type
        )
        SELECT
            event_type,
            current_count,
            previous_60m_count,
            GREATEST(
                5::BIGINT,
                CEIL(
                    (previous_60m_count::NUMERIC / 4) * 3
                )::BIGINT
            ) AS detection_threshold
        FROM comparison
        WHERE current_count >= 5
          AND current_count >= GREATEST(
                5::BIGINT,
                CEIL(
                    (previous_60m_count::NUMERIC / 4) * 3
                )::BIGINT
          )
        ORDER BY current_count DESC
        LIMIT 20
        "#,
    )
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(Json(anomalies))
}
