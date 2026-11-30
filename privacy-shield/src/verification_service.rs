
use rand::{rngs::OsRng, RngCore};
use sha2::{Digest, Sha256};
use uuid::Uuid;
use crate::{error::AppError, state::AppState};

pub async fn issue_token(
    state: &AppState,
    membership_id: Uuid,
) -> Result<String, AppError> {
    let mut token_bytes = [0u8; 32];
    OsRng.fill_bytes(&mut token_bytes);

    let token = base64::Engine::encode(
        &base64::engine::general_purpose::URL_SAFE_NO_PAD,
        token_bytes,
    );

    let hash = Sha256::digest(token.as_bytes()).to_vec();

    sqlx::query(
        r#"
        INSERT INTO verification_tokens
            (membership_id, token_hash)
        VALUES ($1, $2)
        "#
    )
    .bind(membership_id)
    .bind(hash)
    .execute(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(token)
}

pub async fn verify_token(
    state: &AppState,
    token: &str,
) -> Result<bool, AppError> {
    if token.len() > 200 {
        return Err(AppError::InvalidRequest);
    }

    let hash = Sha256::digest(token.as_bytes()).to_vec();

    let exists = sqlx::query_scalar::<_, bool>(
        r#"
        SELECT EXISTS (
            SELECT 1
            FROM verification_tokens t
            JOIN membership_records m
              ON m.id = t.membership_id
            WHERE t.token_hash = $1
              AND t.revoked = FALSE
              AND m.status = 'active'
        )
        "#
    )
    .bind(hash)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(exists)
}
