
use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use rand::{rngs::OsRng, RngCore};
use crate::error::AppError;

pub fn encrypt(
    key: &[u8],
    plaintext: &[u8],
    aad: &[u8],
) -> Result<Vec<u8>, AppError> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| AppError::Internal)?;

    let mut nonce = [0u8; 12];
    OsRng.fill_bytes(&mut nonce);

    let encrypted = cipher
        .encrypt(
            Nonce::from_slice(&nonce),
            aes_gcm::aead::Payload {
                msg: plaintext,
                aad,
            },
        )
        .map_err(|_| AppError::Internal)?;

    let mut output = nonce.to_vec();
    output.extend_from_slice(&encrypted);

    Ok(output)
}

pub fn decrypt(
    key: &[u8],
    data: &[u8],
    aad: &[u8],
) -> Result<Vec<u8>, AppError> {
    if data.len() < 13 {
        return Err(AppError::InvalidRequest);
    }

    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| AppError::Internal)?;

    cipher.decrypt(
        Nonce::from_slice(&data[..12]),
        aes_gcm::aead::Payload {
            msg: &data[12..],
            aad,
        },
    ).map_err(|_| AppError::Internal)
}
