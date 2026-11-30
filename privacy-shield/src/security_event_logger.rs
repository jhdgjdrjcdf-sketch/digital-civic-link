
use crate::state::AppState;

/// يسجل حدثاً أمنياً ثابتاً دون تخزين كلمات مرور أو رموز دخول.
async fn record(
    state: &AppState,
    event_type: &'static str,
    summary: &'static str,
    limiter_key: &'static str,
) {
    // تحديد معدل التسجيل لتقليل ضغط الكتابة على قاعدة البيانات.
    if state
        .rate_limiter
        .check(limiter_key, 120, 60)
        .await
        .is_err()
    {
        return;
    }

    let result = sqlx::query(
        r#"
        INSERT INTO security_events (
            event_type,
            risk_level,
            summary
        )
        VALUES ($1, $2, $3)
        "#
    )
    .bind(event_type)
    .bind("medium")
    .bind(summary)
    .execute(&state.db)
    .await;

    if let Err(error) = result {
        tracing::warn!(
            "Security event could not be recorded: {}",
            error
        );
    }
}

/// محاولة مصادقة فاشلة.
pub async fn auth_failure(state: &AppState) {
    record(
        state,
        "auth_failure",
        "Authentication verification failed",
        "security-log-auth-failure",
    )
    .await;
}

/// محاولة وصول إداري غير مصرح بها.
pub async fn admin_access_denied(state: &AppState) {
    record(
        state,
        "admin_access_denied",
        "Administrative access policy rejected the request",
        "security-log-admin-denied",
    )
    .await;
}
