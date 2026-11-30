
use crate::{
    encryption_core,
    error::AppError,
    key_manager,
    state::AppState,
};
use uuid::Uuid;

pub async fn store_encrypted(
    state: &AppState,
    membership_id: Uuid,
    plaintext: &[u8],
) -> Result<(), AppError> {
    let (data_key, encrypted_key) =
        key_manager::generate_data_key(state).await?;

    let aad = membership_id.as_bytes();

    let ciphertext =
        encryption_core::encrypt(&data_key, plaintext, aad)?;

    sqlx::query(
        r#"
        INSERT INTO identity_vault
            (membership_id, encrypted_data, encrypted_data_key)
        VALUES ($1, $2, $3)
        "#
    )
    .bind(membership_id)
    .bind(ciphertext)
    .bind(encrypted_key)
    .execute(&state.db)
    .await
    .map_err(|_| AppError::Internal)?;

    Ok(())
}
