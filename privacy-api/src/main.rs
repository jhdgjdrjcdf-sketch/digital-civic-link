mod access_gateway;
mod audit_engine;
mod auth;
mod config;
mod encryption_core;
mod identity_vault;
mod key_manager;
mod error;
mod incident_monitor;
mod privacy_engine;
mod retention_engine;
mod routes;
mod state;
mod verification_service;

use anyhow::Context;
use aws_sdk_kms::Client as KmsClient;
use sqlx::postgres::PgPoolOptions;
use std::net::SocketAddr;
use tracing_subscriber::EnvFilter;

use crate::{config::Config, state::AppState};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .init();

    let config = Config::from_env()?;
    let db = PgPoolOptions::new()
        .max_connections(10)
        .connect(&config.database_url)
        .await
        .context("could not connect to the dedicated privacy database")?;

    sqlx::query("SELECT 1").execute(&db).await.context("privacy database health check failed")?;

    let aws_config = aws_config::load_defaults(aws_config::BehaviorVersion::latest()).await;
    let kms = KmsClient::new(&aws_config);
    let state = AppState {
        db,
        http: reqwest::Client::builder().timeout(std::time::Duration::from_secs(8)).build()?,
        supabase_url: config.supabase_url,
        supabase_publishable_key: config.supabase_publishable_key,
        kms,
        kms_key_id: config.kms_key_id,
        retention_days: config.retention_days,
    };

    tokio::spawn(retention_engine::run(state.clone()));

    let address: SocketAddr = format!("{}:{}", config.host, config.port).parse().context("invalid HOST or PORT")?;
    let listener = tokio::net::TcpListener::bind(address).await.context("could not bind listener")?;
    tracing::info!("DCL Privacy Shield listening on {}", address);
    axum::serve(listener, routes::router(state, config.frontend_origin)).await?;
    Ok(())
}
