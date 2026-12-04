use crate::{error::{ApiResult, AppError}, incident_monitor, state::AppState};
use axum::http::HeaderMap;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::Deserialize;
use uuid::Uuid;

#[derive(Clone, Debug)]
pub struct AuthUser {
    pub id: Uuid,
    pub aal: String,
}

#[derive(Deserialize)]
struct SupabaseUser {
    id: Uuid,
}

fn token_aal(token: &str) -> String {
    let mut parts = token.split('.');
    let _header = parts.next();
    let payload = parts.next();
    let Some(payload) = payload else { return "aal1".to_string() };
    let Ok(decoded) = URL_SAFE_NO_PAD.decode(payload) else { return "aal1".to_string() };
    let Ok(json) = serde_json::from_slice::<serde_json::Value>(&decoded) else { return "aal1".to_string() };
    json.get("aal").and_then(|v| v.as_str()).unwrap_or("aal1").to_string()
}

pub async fn require_user(state: &AppState, headers: &HeaderMap) -> ApiResult<AuthUser> {
    let bearer = headers.get(axum::http::header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "));
    let Some(token) = bearer else {
        incident_monitor::record(&state.db, None, "AUTH_MISSING_TOKEN").await;
        return Err(AppError::unauthorized());
    };

    let endpoint = format!("{}/auth/v1/user", state.supabase_url.trim_end_matches('/'));
    let response = state.http.get(endpoint)
        .header("apikey", &state.supabase_publishable_key)
        .bearer_auth(token)
        .send().await.map_err(|_| AppError::unavailable())?;

    if !response.status().is_success() {
        incident_monitor::record(&state.db, None, "AUTH_REJECTED_TOKEN").await;
        return Err(AppError::unauthorized());
    }

    let user = response.json::<SupabaseUser>().await.map_err(|_| AppError::unauthorized())?;
    // The Supabase Auth endpoint above validates the token signature and expiry.
    // We read only the aal claim from that already-validated token for the MFA gate.
    Ok(AuthUser { id: user.id, aal: token_aal(token) })
}

pub async fn require_admin(state: &AppState, headers: &HeaderMap) -> ApiResult<AuthUser> {
    let user = require_user(state, headers).await?;
    if user.aal != "aal2" {
        incident_monitor::record(&state.db, Some(user.id), "ADMIN_BLOCKED_WITHOUT_AAL2").await;
        return Err(AppError::forbidden());
    }
    let is_admin: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM privacy_admins WHERE user_id = $1 AND is_active = TRUE)"
    ).bind(user.id).fetch_one(&state.db).await.map_err(|_| AppError::internal())?;
    if !is_admin {
        incident_monitor::record(&state.db, Some(user.id), "ADMIN_ACCESS_DENIED").await;
        return Err(AppError::forbidden());
    }
    Ok(user)
}
