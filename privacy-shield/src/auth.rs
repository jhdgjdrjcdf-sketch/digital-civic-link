
use crate::{error::AppError, state::AppState};
use axum::http::HeaderMap;
use serde::Deserialize;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct AuthUser {
    pub id: Uuid,
    pub role: Option<String>,
    pub aal: Option<String>,
}

pub async fn authenticate(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<AuthUser, AppError> {
    let token = headers
        .get("Authorization")
        .and_then(|v| v.to_str().ok())
        .filter(|v| v.starts_with("Bearer "))
        .ok_or(AppError::Unauthorized)?;

    let response = state.http
        .get(format!(
            "{}/auth/v1/user",
            state.config.supabase_url.trim_end_matches('/')
        ))
        .header("apikey", &state.config.supabase_anon_key)
        .header("Authorization", token)
        .send()
        .await
        .map_err(|_| AppError::Unauthorized)?;

    if !response.status().is_success() {
        return Err(AppError::Unauthorized);
    }

    let value: serde_json::Value = response
        .json()
        .await
        .map_err(|_| AppError::Unauthorized)?;

    let id = value
        .get("id")
        .and_then(|v| v.as_str())
        .and_then(|v| Uuid::parse_str(v).ok())
        .ok_or(AppError::Unauthorized)?;

    let app_metadata = value.get("app_metadata");

    Ok(AuthUser {
        id,
        role: app_metadata
            .and_then(|v| v.get("role"))
            .and_then(|v| v.as_str())
            .map(str::to_string),
        aal: value
            .get("aal")
            .and_then(|v| v.as_str())
            .map(str::to_string),
    })
}
