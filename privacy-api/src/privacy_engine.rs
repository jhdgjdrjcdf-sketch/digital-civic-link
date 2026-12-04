use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};

use crate::error::{ApiResult, AppError};

pub const MAX_DOCUMENT_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize)]
pub struct IdentityPayload {
    pub full_name: String,
    pub phone: String,
    pub governorate: String,
    pub district: String,
    pub education_level: String,
    pub reason: String,
    pub document_mime_type: String,
    pub document_base64: String,
}

pub fn build_identity(
    full_name: String, phone: String, governorate: String, district: String,
    education_level: String, reason: String, mime: String, document: &[u8],
) -> ApiResult<IdentityPayload> {
    let full_name = full_name.trim().to_string();
    let phone = phone.trim().to_string();
    let governorate = governorate.trim().to_string();
    let district = district.trim().to_string();
    let education_level = education_level.trim().to_string();
    let reason = reason.trim().to_string();

    if !(5..=150).contains(&full_name.chars().count())
        || !(20..=2000).contains(&reason.chars().count())
        || governorate.is_empty() || governorate.chars().count() > 80
        || district.is_empty() || district.chars().count() > 80
        || education_level.is_empty() || education_level.chars().count() > 80
        || !phone.starts_with("+9647") || phone.chars().count() != 14 || !phone[4..].bytes().all(|b| b.is_ascii_digit())
        || document.is_empty() || document.len() > MAX_DOCUMENT_BYTES
    { return Err(AppError::bad_request()); }

    let valid_jpeg = mime == "image/jpeg" && document.starts_with(&[0xFF, 0xD8, 0xFF]);
    let valid_png = mime == "image/png" && document.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    if !valid_jpeg && !valid_png { return Err(AppError::bad_request()); }

    Ok(IdentityPayload {
        full_name, phone, governorate, district, education_level, reason,
        document_mime_type: mime.to_string(),
        document_base64: STANDARD.encode(document),
    })
}
