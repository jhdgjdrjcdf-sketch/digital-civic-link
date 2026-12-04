use sqlx::{FromRow, PgPool, Postgres, Transaction};
use uuid::Uuid;

use crate::encryption_core::EncryptedPayload;

#[derive(FromRow)]
pub struct EncryptedIdentityRow {
    pub encrypted_payload: Vec<u8>,
    pub nonce: Vec<u8>,
    pub encrypted_data_key: Vec<u8>,
}

pub async fn store(
    tx: &mut Transaction<'_, Postgres>,
    membership_id: Uuid,
    encrypted: EncryptedPayload,
    document_mime_type: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query("INSERT INTO identity_vault(membership_id, encrypted_payload, nonce, encrypted_data_key, document_mime_type) VALUES($1,$2,$3,$4,$5)")
        .bind(membership_id)
        .bind(encrypted.ciphertext)
        .bind(encrypted.nonce)
        .bind(encrypted.encrypted_data_key)
        .bind(document_mime_type)
        .execute(&mut **tx).await?;
    Ok(())
}

pub async fn fetch(pool: &PgPool, membership_id: Uuid) -> Result<Option<EncryptedIdentityRow>, sqlx::Error> {
    sqlx::query_as::<_, EncryptedIdentityRow>(
        "SELECT encrypted_payload, nonce, encrypted_data_key FROM identity_vault WHERE membership_id = $1"
    ).bind(membership_id).fetch_optional(pool).await
}
