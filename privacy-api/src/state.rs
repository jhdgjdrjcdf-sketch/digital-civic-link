use aws_sdk_kms::Client as KmsClient;
use reqwest::Client;
use sqlx::PgPool;

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub http: Client,
    pub supabase_url: String,
    pub supabase_publishable_key: String,
    pub kms: KmsClient,
    pub kms_key_id: String,
    pub retention_days: i64,
}
