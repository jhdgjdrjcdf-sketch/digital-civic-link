# CNC Rust scheduled worker

Optional Rust alternative to `services/notification-python`. Deploy **one scheduler only**: Python OR Rust, never both.

```bash
export SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVER_ONLY_SERVICE_ROLE_KEY"
export CNC_POLL_INTERVAL_SECONDS=45
cargo run --release
```

The worker calls `cnc_dispatch_due_campaigns`, parses the returned batch count, uses bounded exponential backoff with jitter for failures, and exits cleanly on Ctrl+C. Each RPC cycle resumes scheduled and in-progress campaigns in bounded batches. The Supabase service-role key must remain in server-side environment variables or a secret manager; never add it to Vite variables or browser code.

Optional settings: `CNC_POLL_INTERVAL_SECONDS` (10–3600), `CNC_MAX_BACKOFF_SECONDS` (at most 7200), and `CNC_WORKER_ID`.
