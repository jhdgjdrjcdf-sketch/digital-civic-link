
use crate::{error::AppError, state::AppState};
use aws_sdk_kms::primitives::Blob;

pub async fn generate_data_key(
    state: &AppState,
) -> Result<(Vec<u8>, Vec<u8>), AppError> {
    let result = state.kms
        .generate_data_key()
        .key_id(&state.config.aws_kms_key_id)
        .key_spec(aws_sdk_kms::types::DataKeySpec::Aes256)
        .send()
        .await
        .map_err(|_| AppError::Internal)?;

    let plaintext = result
        .plaintext()
        .ok_or(AppError::Internal)?
        .as_ref()
        .to_vec();

    let encrypted = result
        .ciphertext_blob()
        .ok_or(AppError::Internal)?
        .as_ref()
        .to_vec();

    Ok((plaintext, encrypted))
}

pub async fn decrypt_data_key(
    state: &AppState,
    encrypted: &[u8],
) -> Result<Vec<u8>, AppError> {
    let result = state.kms
        .decrypt()
        .ciphertext_blob(Blob::new(encrypted.to_vec()))
        .send()
        .await
        .map_err(|_| AppError::Internal)?;

    Ok(result
        .plaintext()
        .ok_or(AppError::Internal)?
        .as_ref()
        .to_vec())
}
