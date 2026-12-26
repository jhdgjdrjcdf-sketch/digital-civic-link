# CNC Python scheduled worker

This is an optional FastAPI + httpx scheduler alternative to the Rust worker. Run **exactly one** worker (Python OR Rust) to avoid duplicate scheduler deployments. The scheduler resumes campaigns in the `sending` state and processes up to one 250-recipient batch per campaign per RPC cycle.

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# Export values from your secret manager/process environment, then:
export CNC_ENABLE_SCHEDULER=true
uvicorn main:app --host 127.0.0.1 --port 8091 --workers 1
```

Required server-only settings:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Optional settings include `CNC_POLL_INTERVAL_SECONDS` (10–3600), `CNC_MAX_BACKOFF_SECONDS` (at most 7200), `CNC_WORKER_ID`, `CNC_ENABLE_SCHEDULER`, `CNC_HOST`, and `CNC_PORT`.

Health endpoints:

- `GET /health/live` checks only whether the process is alive.
- `GET /health/ready` calls the read-only `cnc_worker_health` RPC and returns HTTP 503 if Supabase is unavailable.
- `GET /health` remains as a compatibility alias for readiness.

The worker uses exponential backoff with jitter after errors and records its last successful cycle in readiness output. It does not expose credentials. Do not expose this service publicly without a gateway and authentication layer. Run one application worker process when the embedded scheduler is enabled; multiple Uvicorn workers would each start a scheduler loop.

Run the local unit tests from this directory with:

```bash
python -m unittest discover -s tests -v
```

The SQL readiness check does not dispatch campaigns. The actual dispatch RPC is service-role-only.
