use std::{
    env,
    error::Error,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use reqwest::Client;
use serde_json::Value;
use tokio::time::sleep;

fn bounded_env_u64(name: &str, fallback: u64, min: u64, max: u64) -> u64 {
    env::var(name)
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(fallback)
        .clamp(min, max)
}

fn retry_delay_seconds(failures: u32, poll_seconds: u64, max_seconds: u64) -> u64 {
    let exponent = failures.saturating_sub(1).min(16);
    let base = poll_seconds
        .saturating_mul(1_u64 << exponent)
        .min(max_seconds);
    let jitter_bucket = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .subsec_millis() as u64;
    let factor_per_mille = 800 + (jitter_bucket % 401); // 0.800 .. 1.200
    (base.saturating_mul(factor_per_mille) / 1000)
        .clamp(1, max_seconds)
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let supabase_url = env::var("SUPABASE_URL")?.trim_end_matches('/').to_owned();
    let service_role_key = env::var("SUPABASE_SERVICE_ROLE_KEY")?;
    if supabase_url.is_empty() || service_role_key.trim().is_empty() {
        return Err("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required".into());
    }

    let poll_seconds = bounded_env_u64("CNC_POLL_INTERVAL_SECONDS", 45, 10, 3600);
    let max_backoff = bounded_env_u64("CNC_MAX_BACKOFF_SECONDS", 900, poll_seconds, 7200);
    let worker_id = env::var("CNC_WORKER_ID").unwrap_or_else(|_| "cnc-rust-worker".to_owned());

    let client = Client::builder()
        .timeout(Duration::from_secs(30))
        .build()?;
    let endpoint = format!("{supabase_url}/rest/v1/rpc/cnc_dispatch_due_campaigns");
    let mut failures = 0_u32;

    let ctrl_c = tokio::signal::ctrl_c();
    tokio::pin!(ctrl_c);

    println!("CNC Rust scheduler {worker_id} started; base poll interval {poll_seconds}s");

    loop {
        let result = client
            .post(&endpoint)
            .header("apikey", &service_role_key)
            .bearer_auth(&service_role_key)
            .json(&serde_json::json!({}))
            .send()
            .await;

        let delay = match result {
            Ok(response) => match response.error_for_status() {
                Ok(response) => match response.json::<Value>().await {
                    Ok(Value::Number(number)) => {
                        match number.as_i64() {
                            Some(processed) if processed >= 0 => {
                                failures = 0;
                                println!("CNC worker {worker_id}: processed {processed} campaign batch(es)");
                                poll_seconds
                            }
                            _ => {
                                failures = failures.saturating_add(1);
                                eprintln!("CNC worker {worker_id}: unexpected RPC response number");
                                retry_delay_seconds(failures, poll_seconds, max_backoff)
                            }
                        }
                    }
                    Ok(_) => {
                        failures = failures.saturating_add(1);
                        eprintln!("CNC worker {worker_id}: unexpected RPC response type");
                        retry_delay_seconds(failures, poll_seconds, max_backoff)
                    }
                    Err(error) => {
                        failures = failures.saturating_add(1);
                        eprintln!("CNC worker {worker_id}: could not parse RPC response: {error}");
                        retry_delay_seconds(failures, poll_seconds, max_backoff)
                    }
                },
                Err(error) => {
                    failures = failures.saturating_add(1);
                    eprintln!("CNC worker {worker_id}: RPC returned an error: {error}");
                    retry_delay_seconds(failures, poll_seconds, max_backoff)
                }
            },
            Err(error) => {
                failures = failures.saturating_add(1);
                eprintln!("CNC worker {worker_id}: RPC request failed: {error}");
                retry_delay_seconds(failures, poll_seconds, max_backoff)
            }
        };

        tokio::select! {
            signal = &mut ctrl_c => {
                signal?;
                println!("CNC Rust scheduler stopping cleanly");
                break;
            }
            _ = sleep(Duration::from_secs(delay)) => {}
        }
    }

    Ok(())
}
