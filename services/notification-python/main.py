"""Civic Notification Center scheduled-campaign worker.

Run this worker OR the Rust worker, never both. The worker only calls trusted
Supabase RPCs; service-role credentials stay in the server environment.
"""
from __future__ import annotations

import asyncio
import logging
import os
import random
import uuid
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, status

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("cnc-python-worker")

SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()


def _bounded_int(name: str, default: int, minimum: int, maximum: int) -> int:
    raw_value = os.getenv(name)
    try:
        value = int(raw_value) if raw_value is not None else default
    except (TypeError, ValueError):
        logger.warning("Invalid integer setting; using default", extra={"setting": name})
        value = default
    return max(minimum, min(maximum, value))


POLL_INTERVAL = _bounded_int("CNC_POLL_INTERVAL_SECONDS", 45, 10, 3600)
MAX_BACKOFF = _bounded_int("CNC_MAX_BACKOFF_SECONDS", 900, POLL_INTERVAL, 7200)
SCHEDULER_ENABLED = os.getenv("CNC_ENABLE_SCHEDULER", "false").strip().lower() == "true"
WORKER_ID = os.getenv("CNC_WORKER_ID", str(uuid.uuid4()))

HEALTH_STATE: dict[str, Any] = {
    "last_cycle_at": None,
    "last_success_at": None,
    "last_processed_batches": 0,
    "consecutive_failures": 0,
}


def _configured() -> bool:
    return bool(SUPABASE_URL and SERVICE_ROLE_KEY)


def calculate_backoff_seconds(
    failure_count: int,
    poll_interval: int = POLL_INTERVAL,
    maximum: int = MAX_BACKOFF,
    jitter_factor: float | None = None,
) -> float:
    """Exponential backoff with bounded jitter; accepts a fixed factor in tests."""
    exponent = max(0, min(16, failure_count - 1))
    base = min(maximum, poll_interval * (2 ** exponent))
    factor = jitter_factor if jitter_factor is not None else random.uniform(0.8, 1.2)
    return max(1.0, min(float(maximum), base * max(0.0, min(2.0, factor))))


async def _rpc(
    client: httpx.AsyncClient,
    function_name: str,
) -> Any:
    if not _configured():
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured")

    response = await client.post(
        f"{SUPABASE_URL}/rest/v1/rpc/{function_name}",
        headers={
            "apikey": SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
            "Content-Type": "application/json",
        },
        json={},
        timeout=15.0 if function_name == "cnc_worker_health" else 30.0,
    )
    response.raise_for_status()
    return response.json()


async def dispatch_due_campaigns(client: httpx.AsyncClient) -> int:
    payload = await _rpc(client, "cnc_dispatch_due_campaigns")
    if isinstance(payload, bool) or not isinstance(payload, (int, float)):
        raise ValueError("cnc_dispatch_due_campaigns returned an unexpected response")
    if int(payload) < 0:
        raise ValueError("cnc_dispatch_due_campaigns returned a negative batch count")
    return int(payload)


async def check_database_readiness(client: httpx.AsyncClient) -> dict[str, Any]:
    payload = await _rpc(client, "cnc_worker_health")
    if not isinstance(payload, dict) or payload.get("ok") is not True:
        raise RuntimeError("CNC database health RPC returned an invalid response")
    return payload


async def _scheduler_loop(stop: asyncio.Event) -> None:
    failures = 0
    async with httpx.AsyncClient() as client:
        while not stop.is_set():
            HEALTH_STATE["last_cycle_at"] = datetime.now(timezone.utc).isoformat()
            try:
                processed = await dispatch_due_campaigns(client)
                failures = 0
                HEALTH_STATE["last_success_at"] = datetime.now(timezone.utc).isoformat()
                HEALTH_STATE["last_processed_batches"] = processed
                HEALTH_STATE["consecutive_failures"] = 0
                if processed:
                    logger.info(
                        "CNC dispatch batches processed",
                        extra={"worker_id": WORKER_ID, "processed_batches": processed},
                    )
                delay = float(POLL_INTERVAL)
            except asyncio.CancelledError:
                raise
            except Exception:
                failures += 1
                HEALTH_STATE["consecutive_failures"] = failures
                delay = calculate_backoff_seconds(failures)
                logger.exception(
                    "CNC scheduled dispatch cycle failed",
                    extra={"worker_id": WORKER_ID, "failure_count": failures, "retry_delay_seconds": delay},
                )

            try:
                await asyncio.wait_for(stop.wait(), timeout=delay)
            except asyncio.TimeoutError:
                continue


@asynccontextmanager
async def lifespan(_: FastAPI):
    stop = asyncio.Event()
    task: asyncio.Task[None] | None = None
    if SCHEDULER_ENABLED:
        if not _configured():
            raise RuntimeError("CNC scheduler enabled but Supabase server credentials are missing")
        task = asyncio.create_task(_scheduler_loop(stop), name="cnc-scheduler")
    yield
    if task:
        stop.set()
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(title="Civic Notification Center Scheduler", version="1.1.0", lifespan=lifespan)


@app.get("/health/live")
async def health_live() -> dict[str, Any]:
    return {"ok": True, "worker_id": WORKER_ID}


@app.get("/health/ready")
async def health_ready() -> dict[str, Any]:
    if not _configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="CNC worker is not configured",
        )
    try:
        async with httpx.AsyncClient() as client:
            database = await check_database_readiness(client)
    except Exception as exc:
        logger.warning("CNC readiness check failed", extra={"worker_id": WORKER_ID, "error_type": type(exc).__name__})
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="CNC database is not ready",
        ) from exc
    return {
        "ok": True,
        "scheduler_enabled": SCHEDULER_ENABLED,
        "worker_id": WORKER_ID,
        "database": database,
        "scheduler": HEALTH_STATE,
    }


@app.get("/health")
async def health() -> dict[str, Any]:
    """Backward-compatible alias for readiness; use /health/live for liveness."""
    return await health_ready()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host=os.getenv("CNC_HOST", "127.0.0.1"),
        port=_bounded_int("CNC_PORT", 8091, 1, 65535),
        reload=False,
        workers=1,
    )
