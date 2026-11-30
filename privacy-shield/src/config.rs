
use anyhow::{Context, Result};

#[derive(Clone)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub database_url: String,
    pub supabase_url: String,
    pub supabase_anon_key: String,
    pub aws_region: String,
    pub aws_kms_key_id: String,
    pub identity_retention_days: u32,
}

impl Config {
    pub fn from_env() -> Result<Self> {
        Ok(Self {
            host: std::env::var("HOST")
                .unwrap_or_else(|_| "127.0.0.1".to_string()),

            port: std::env::var("PORT")
                .unwrap_or_else(|_| "8080".to_string())
                .parse()
                .context("Invalid PORT")?,

            database_url: required("DATABASE_URL")?,
            supabase_url: required("SUPABASE_URL")?,
            supabase_anon_key: required("SUPABASE_ANON_KEY")?,
            aws_region: required("AWS_REGION")?,
            aws_kms_key_id: required("AWS_KMS_KEY_ID")?,

            identity_retention_days: std::env::var(
                "IDENTITY_RETENTION_DAYS"
            )
            .unwrap_or_else(|_| "0".to_string())
            .parse()
            .context("Invalid retention days")?,
        })
    }
}

fn required(name: &str) -> Result<String> {
    std::env::var(name)
        .with_context(|| format!("Missing environment variable: {name}"))
}
