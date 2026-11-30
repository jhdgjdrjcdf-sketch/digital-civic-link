
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

use tokio::sync::Mutex;

use crate::error::AppError;

#[derive(Clone, Default)]
pub struct RateLimiter {
    windows: Arc<Mutex<HashMap<String, Window>>>,
}

struct Window {
    started_at: Instant,
    requests: u32,
}

impl RateLimiter {
    pub async fn check(
        &self,
        key: &str,
        max_requests: u32,
        window_seconds: u64,
    ) -> Result<(), AppError> {
        let now = Instant::now();
        let duration = Duration::from_secs(window_seconds);

        let mut windows = self.windows.lock().await;

        // Remove expired entries to keep memory bounded.
        windows.retain(|_, entry| {
            now.duration_since(entry.started_at) < duration
        });

        let entry = windows.entry(key.to_owned()).or_insert(Window {
            started_at: now,
            requests: 0,
        });

        if now.duration_since(entry.started_at) >= duration {
            entry.started_at = now;
            entry.requests = 0;
        }

        if entry.requests >= max_requests {
            return Err(AppError::RateLimited);
        }

        entry.requests += 1;

        Ok(())
    }
}
