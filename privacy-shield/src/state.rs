
use anyhow::Result;
use sqlx::PgPool;
use aws_sdk_kms::Client as KmsClient;
use crate::config::Config;

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub kms: KmsClient,
    pub config: Config,
    pub http: reqwest::Client,
}

impl AppState {
    pub async fn new(config: &Config) -> Result<Self> {
        let db = PgPool::connect(&config.database_url).await?;

        let aws_config = aws_config::load_defaults(
            aws_config::BehaviorVersion::latest()
        ).await;

        let kms = KmsClient::new(&aws_config);

        let http = reqwest::Client::builder()
            .https_only(true)
            .build()?;

        Ok(Self {
            db,
            kms,
            config: config.clone(),
            http,
        })
    }
}
