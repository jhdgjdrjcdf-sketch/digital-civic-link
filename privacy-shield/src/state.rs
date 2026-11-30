
use anyhow::Result;
use aws_sdk_kms::Client as KmsClient;
use jsonwebtoken::jwk::JwkSet;
use sqlx::PgPool;
use std::{
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::RwLock;

use crate::{
    config::Config,
    rate_limit::RateLimiter,
};

pub type JwksCache = Arc<RwLock<Option<(JwkSet, Instant)>>>;

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub kms: KmsClient,
    pub config: Config,
    pub http: reqwest::Client,
    pub jwks_cache: JwksCache,
    pub rate_limiter: RateLimiter,
}

impl AppState {
    pub async fn new(config: &Config) -> Result<Self> {
        let db = PgPool::connect(&config.database_url).await?;

        let aws_config = aws_config::load_defaults(
            aws_config::BehaviorVersion::latest(),
        )
        .await;

        let kms = KmsClient::new(&aws_config);

        let http = reqwest::Client::builder()
            .https_only(true)
            .timeout(Duration::from_secs(5))
            .build()?;

        let jwks_cache = Arc::new(RwLock::new(None));

        Ok(Self {
            db,
            kms,
            config: config.clone(),
            http,
            jwks_cache,
            rate_limiter: RateLimiter::default(),
        })
    }
}
