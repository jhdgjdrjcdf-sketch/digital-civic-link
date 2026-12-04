use aws_sdk_kms::{primitives::Blob, types::DataKeySpec, Client as KmsClient};
use zeroize::Zeroizing;

use crate::error::{ApiResult, AppError};

/// Requests a fresh AES-256 data key from KMS. Plaintext key bytes are zeroized on drop.
pub async fn generate_data_key(kms: &KmsClient, key_id: &str) -> ApiResult<(Zeroizing<Vec<u8>>, Vec<u8>)> {
    let output = kms.generate_data_key()
        .key_id(key_id)
        .key_spec(DataKeySpec::Aes256)
        .send().await.map_err(|_| AppError::unavailable())?;
    let plaintext = output.plaintext().map(|b| b.as_ref().to_vec()).ok_or_else(AppError::internal)?;
    let wrapped = output.ciphertext_blob().map(|b| b.as_ref().to_vec()).ok_or_else(AppError::internal)?;
    Ok((Zeroizing::new(plaintext), wrapped))
}

/// Unwraps a per-record data key using the external KMS key.
pub async fn decrypt_data_key(kms: &KmsClient, key_id: &str, wrapped_key: &[u8]) -> ApiResult<Zeroizing<Vec<u8>>> {
    let output = kms.decrypt()
        .key_id(key_id)
        .ciphertext_blob(Blob::new(wrapped_key.to_vec()))
        .send().await.map_err(|_| AppError::unavailable())?;
    let plaintext = output.plaintext().map(|b| b.as_ref().to_vec()).ok_or_else(AppError::internal)?;
    Ok(Zeroizing::new(plaintext))
}
