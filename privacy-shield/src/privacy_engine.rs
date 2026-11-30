
use crate::error::AppError;
use serde::Deserialize;

#[derive(Debug, Deserialize)]
pub struct MembershipInput {
    pub full_name: String,
    pub phone: String,
    pub governorate: String,
    pub district: String,
    pub education_level: String,
    pub join_reason: String,
}

pub fn validate(input: &MembershipInput) -> Result<(), AppError> {
    let fields = [
        &input.full_name,
        &input.phone,
        &input.governorate,
        &input.district,
        &input.education_level,
        &input.join_reason,
    ];

    if fields.iter().any(|v| v.trim().is_empty()) {
        return Err(AppError::InvalidRequest);
    }

    if input.full_name.len() > 200
        || input.phone.len() > 30
        || input.governorate.len() > 100
        || input.district.len() > 100
        || input.education_level.len() > 100
        || input.join_reason.len() > 1000
    {
        return Err(AppError::InvalidRequest);
    }

    Ok(())
}
