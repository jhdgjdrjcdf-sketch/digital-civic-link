use anyhow::{Context, Result};
use std::env;

#[derive(Clone)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub frontend_origin: String,
    pub supabase_url: String,
    pub supabase_publishable_key: String,
    pub database_url: String,
    pub kms_key_id: String,
    pub retention_days: i64,
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let port = env::var("PORT").unwrap_or_else(|_| "8088".to_string())
            .parse::<u16>().context("PORT must be a valid TCP port")?;
        let retention_days = env::var("IDENTITY_RETENTION_DAYS")
            .unwrap_or_else(|_| "0".to_string())
            .parse::<i64>().context("IDENTITY_RETENTION_DAYS must be a non-negative integer")?;
        anyhow::ensure!(retention_days >= 0, "IDENTITY_RETENTION_DAYS cannot be negative");

        Ok(Self {
            host: env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string()),
            port,
            frontend_origin: env::var("FRONTEND_ORIGIN").context("FRONTEND_ORIGIN is required")?,
            supabase_url: env::var("SUPABASE_URL").context("SUPABASE_URL is required")?,
            supabase_publishable_key: env::var("SUPABASE_PUBLISHABLE_KEY").context("SUPABASE_PUBLISHABLE_KEY is required")?,
            database_url: env::var("DATABASE_URL").context("DATABASE_URL is required")?,
            kms_key_id: env::var("KMS_KEY_ID").context("KMS_KEY_ID is required")?,
            retention_days,
        })
    }
}
