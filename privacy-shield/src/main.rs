
mod config;
mod state;
mod error;
mod auth;
mod access_gateway;
mod key_manager;
mod encryption_core;
mod identity_vault;
mod privacy_engine;
mod verification_service;
mod audit_engine;
mod retention_engine;
mod incident_monitor;
mod routes;
#[path = "../security-engine/security_engine.rs"]
mod security_engine;
mod honeypot;
mod security_center;
mod rate_limit;
mod security_audit;
mod security_operations;
mod security_event_logger;
mod security_admins;
mod security_permissions;
mod database_change_monitor;
mod security_anomalies;
mod security_incidents;
mod security_reports;
mod security_policy;
mod security_integration;

use anyhow::Result;
use std::net::SocketAddr;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::dotenv().ok();

    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("info"))
        )
        .init();

    let config = config::Config::from_env()?;
    let state = state::AppState::new(&config).await?;

    let app = routes::create_router(state);

    let address = SocketAddr::from((
        config.host.parse::<std::net::IpAddr>()?,
        config.port,
    ));

    let listener = tokio::net::TcpListener::bind(address).await?;

    tracing::info!("DCL Privacy Shield started");

    axum::serve(listener, app).await?;

    Ok(())
}
