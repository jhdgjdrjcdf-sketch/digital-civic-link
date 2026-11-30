
use crate::{
    error::AppError,
    security_event_logger,
    state::AppState,
};

use axum::http::HeaderMap;

use jsonwebtoken::{
    decode,
    decode_header,
    jwk::JwkSet,
    Algorithm,
    DecodingKey,
    Validation,
};

use serde::Deserialize;
use std::time::{Duration, Instant};
use uuid::Uuid;

#[derive(Debug)]
pub struct AuthUser {
    pub id: Uuid,
    pub aal: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Claims {
    sub: String,
    aal: Option<String>,
}

async fn unauthorized(state: &AppState) -> AppError {
    security_event_logger::auth_failure(state).await;
    AppError::Unauthorized
}

async fn load_jwks(
    state: &AppState,
    force_refresh: bool,
) -> Result<JwkSet, AppError> {
    if !force_refresh {
        let cache = state.jwks_cache.read().await;

        if let Some((keys, expires_at)) = cache.as_ref() {
            if *expires_at > Instant::now() {
                return Ok(keys.clone());
            }
        }
    }

    let url = format!(
        "{}/auth/v1/.well-known/jwks.json",
        state.config.supabase_url.trim_end_matches('/')
    );

    let response = state
        .http
        .get(url)
        .send()
        .await
        .map_err(|_| AppError::Unavailable)?;

    if !response.status().is_success() {
        return Err(AppError::Unavailable);
    }

    let keys: JwkSet = response
        .json()
        .await
        .map_err(|_| AppError::Unavailable)?;

    let expires_at = Instant::now() + Duration::from_secs(900);

    let mut cache = state.jwks_cache.write().await;

    *cache = Some((keys.clone(), expires_at));

    Ok(keys)
}

pub async fn authenticate(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<AuthUser, AppError> {
    let token = match headers
        .get("Authorization")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .filter(|value| !value.is_empty())
    {
        Some(token) => token,
        None => return Err(unauthorized(state).await),
    };

    let header = match decode_header(token) {
        Ok(header) => header,
        Err(_) => return Err(unauthorized(state).await),
    };

    match header.alg {
        Algorithm::RS256 | Algorithm::ES256 | Algorithm::EdDSA => {}
        _ => return Err(unauthorized(state).await),
    }

    let kid = match header.kid.as_deref() {
        Some(kid) => kid,
        None => return Err(unauthorized(state).await),
    };

    let mut keys = load_jwks(state, false).await?;

    let mut jwk = keys.find(kid);

    if jwk.is_none() {
        keys = load_jwks(state, true).await?;
        jwk = keys.find(kid);
    }

    let jwk = match jwk {
        Some(jwk) => jwk,
        None => return Err(unauthorized(state).await),
    };

    let key = match DecodingKey::from_jwk(jwk) {
        Ok(key) => key,
        Err(_) => return Err(unauthorized(state).await),
    };

    let issuer = format!(
        "{}/auth/v1",
        state.config.supabase_url.trim_end_matches('/')
    );

    let mut validation = Validation::new(header.alg);

    validation.set_audience(&["authenticated"]);
    validation.set_issuer(&[issuer.as_str()]);
    validation.set_required_spec_claims(
        &["exp", "iss", "aud", "sub"]
    );

    validation.leeway = 30;

    let claims = match decode::<Claims>(
        token,
        &key,
        &validation,
    ) {
        Ok(data) => data.claims,
        Err(_) => return Err(unauthorized(state).await),
    };

    let id = match Uuid::parse_str(&claims.sub) {
        Ok(id) => id,
        Err(_) => return Err(unauthorized(state).await),
    };

    Ok(AuthUser {
        id,
        aal: claims.aal,
    })
}
