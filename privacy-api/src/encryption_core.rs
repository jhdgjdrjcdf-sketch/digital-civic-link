use aes_gcm::{aead::{Aead, Payload}, Aes256Gcm, KeyInit, Nonce};
use aws_sdk_kms::Client as KmsClient;
use rand::{rngs::OsRng, RngCore};

use crate::{error::{ApiResult, AppError}, key_manager};

pub struct EncryptedPayload {
    pub ciphertext: Vec<u8>,
    pub nonce: Vec<u8>,
    pub encrypted_data_key: Vec<u8>,
}

/// Envelope encryption: KMS wraps a unique AES-256 key for each membership record;
/// AES-256-GCM encrypts the payload and binds it to the membership UUID as AAD.
pub async fn encrypt(kms: &KmsClient, key_id: &str, context_id: &[u8], plaintext: &[u8]) -> ApiResult<EncryptedPayload> {
    let (data_key, encrypted_data_key) = key_manager::generate_data_key(kms, key_id).await?;
    let cipher = Aes256Gcm::new_from_slice(data_key.as_slice()).map_err(|_| AppError::internal())?;
    let mut nonce = [0u8; 12];
    OsRng.fill_bytes(&mut nonce);
    let ciphertext = cipher.encrypt(
        Nonce::from_slice(&nonce),
        Payload { msg: plaintext, aad: context_id },
    ).map_err(|_| AppError::internal())?;
    Ok(EncryptedPayload { ciphertext, nonce: nonce.to_vec(), encrypted_data_key })
}

pub async fn decrypt(kms: &KmsClient, key_id: &str, context_id: &[u8], ciphertext: &[u8], nonce: &[u8], encrypted_data_key: &[u8]) -> ApiResult<Vec<u8>> {
    if nonce.len() != 12 { return Err(AppError::internal()); }
    let data_key = key_manager::decrypt_data_key(kms, key_id, encrypted_data_key).await?;
    let cipher = Aes256Gcm::new_from_slice(data_key.as_slice()).map_err(|_| AppError::internal())?;
    cipher.decrypt(
        Nonce::from_slice(nonce),
        Payload { msg: ciphertext, aad: context_id },
    ).map_err(|_| AppError::internal())
}
