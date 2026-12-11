"""Security, routing, and exception handling regression tests."""
import json

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.routing import APIRoute
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from starlette.requests import Request

from main import create_application
from src.api.deps import get_api_key
from src.cache.backends.factory import get_cache_backend
from src.core.config import CorsSettings, RedisSettings, Settings, settings
from src.core.exceptions import (
    http_exception_handler,
    register_exception_handlers,
    resource_not_found_error_handler,
    sqlalchemy_error_handler,
    unhandled_exception_handler,
)


def _request() -> Request:
    return Request(
        {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": "/",
            "raw_path": b"/",
            "query_string": b"",
            "headers": [],
            "client": ("test", 1),
            "server": ("test", 80),
        }
    )


@pytest.mark.asyncio
async def test_api_key_is_required_even_in_debug_mode(monkeypatch):
    monkeypatch.setattr(settings, "API_KEY", "configured-test-key")
    monkeypatch.setattr(settings.general, "debug", True)

    with pytest.raises(HTTPException) as missing:
        await get_api_key(None)
    with pytest.raises(HTTPException) as invalid:
        await get_api_key("wrong-key")

    assert missing.value.status_code == 401
    assert invalid.value.status_code == 401
    assert await get_api_key("configured-test-key") == "configured-test-key"


@pytest.mark.asyncio
async def test_missing_server_secret_fails_closed(monkeypatch):
    monkeypatch.setattr(settings, "API_KEY", None)

    with pytest.raises(HTTPException) as error:
        await get_api_key("provided-key")

    assert error.value.status_code == 503


def test_versioned_and_legacy_routes_are_registered():
    routes = [
        route
        for route in create_application().routes
        if isinstance(route, APIRoute)
    ]
    paths = {route.path for route in routes}

    assert "/api/v1/items/" in paths
    assert "/api/items/" in paths
    assert "/api/v1/health" in paths
    assert "/api/health" in paths
    protected = {
        ("/api/v1/items/", "POST"),
        ("/api/v1/items/{item_id}", "PUT"),
        ("/api/v1/items/{item_id}", "DELETE"),
        ("/api/v1/items/cache/clear", "GET"),
    }
    for path, method in protected:
        route = next(
            route for route in routes if route.path == path and method in route.methods
        )
        assert any(
            dependency.dependency is get_api_key for dependency in route.dependencies
        )


def test_exception_handlers_are_registered():
    app = FastAPI()
    register_exception_handlers(app)

    assert any(
        issubclass(HTTPException, exception_type)
        for exception_type in app.exception_handlers
        if isinstance(exception_type, type)
    )
    assert any(
        issubclass(SQLAlchemyError, exception_type)
        for exception_type in app.exception_handlers
        if isinstance(exception_type, type)
    )


@pytest.mark.asyncio
async def test_database_errors_are_sanitized():
    error = OperationalError("SELECT private_data", {}, Exception("secret connection"))
    response = await sqlalchemy_error_handler(_request(), error)

    body = response.body.decode()
    assert response.status_code == 500
    assert "SELECT private_data" not in body
    assert "secret connection" not in body
    assert json.loads(body)["message"] == "Database error"


@pytest.mark.asyncio
async def test_missing_resource_is_404():
    from src.core.exceptions import ResourceNotFoundError

    response = await resource_not_found_error_handler(
        _request(), ResourceNotFoundError("Item", "missing")
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_http_exception_preserves_status_and_headers():
    response = await http_exception_handler(
        _request(),
        HTTPException(status_code=403, detail="Forbidden", headers={"X-Policy": "admin"}),
    )

    assert response.status_code == 403
    assert response.headers["x-policy"] == "admin"


@pytest.mark.asyncio
async def test_unhandled_errors_are_sanitized():
    response = await unhandled_exception_handler(
        _request(), RuntimeError("private connection detail")
    )

    assert response.status_code == 500
    assert "private connection detail" not in response.body.decode()


@pytest.mark.asyncio
async def test_privileged_route_rejects_invalid_key(client):
    response = await client.post(
        "/api/v1/items/",
        headers={"X-API-Key": "invalid"},
        json={"name": "No access"},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_cache_clear_rejects_missing_key(client):
    response = await client.get(
        "/api/v1/items/cache/clear",
        headers={"X-API-Key": ""},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_cache_clear_accepts_configured_key(client):
    cache = get_cache_backend()
    await cache.set("item:test", "value")

    response = await client.get(
        "/api/v1/items/cache/clear",
        headers={"X-API-Key": settings.API_KEY},
    )

    assert response.status_code == 200
    assert response.json()["deleted_count"] == 1
    assert await cache.get("item:test") is None


@pytest.mark.asyncio
async def test_public_health_route_needs_no_api_key(client):
    response = await client.get("/api/v1/health", headers={"X-API-Key": ""})

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


@pytest.mark.asyncio
async def test_invalid_item_identifier_returns_client_error(client):
    response = await client.get("/api/v1/items/not-a-uuid")

    assert response.status_code == 422
    assert response.json()["message"] == "Validation error"


def test_cors_is_allowlisted_and_redis_default_is_internal_port(monkeypatch, tmp_path):
    monkeypatch.setattr("src.core.config.ENV_FILE", tmp_path / "missing.env")
    monkeypatch.delenv("REDIS_PORT", raising=False)
    monkeypatch.delenv("REDIS_HOST", raising=False)
    assert settings.CORS_ORIGINS
    assert "*" not in settings.CORS_ORIGINS
    assert RedisSettings().port == 6379


def test_production_cors_defaults_to_no_origins(monkeypatch, tmp_path):
    monkeypatch.setattr("src.core.config.ENV_FILE", tmp_path / "missing.env")
    monkeypatch.setenv("ENV", "production")
    monkeypatch.delenv("CORS_ORIGINS", raising=False)

    assert CorsSettings().origins == []


def test_nested_settings_load_values_from_env_file(monkeypatch, tmp_path):
    env_file = tmp_path / ".env"
    env_file.write_text(
        "API_PREFIX=/configured\n"
        "API_KEY=dotenv-test-key\n"
        "POSTGRES_HOST=127.0.0.1\n"
        "POSTGRES_USER=configured_user\n"
        "POSTGRES_PASSWORD=temporary-only\n"
        "POSTGRES_DB=fastapi_ignite_test\n"
        "CACHE_BACKEND_TYPE=memory\n"
        "REDIS_PORT=6380\n"
        "DRAMATIQ_PROCESSES=3\n"
    )
    monkeypatch.setattr("src.core.config.ENV_FILE", env_file)
    for name in (
        "API_PREFIX",
        "API_KEY",
        "POSTGRES_HOST",
        "POSTGRES_USER",
        "POSTGRES_PASSWORD",
        "POSTGRES_DB",
        "CACHE_BACKEND_TYPE",
        "REDIS_PORT",
        "DRAMATIQ_PROCESSES",
    ):
        monkeypatch.delenv(name, raising=False)

    configured = Settings(_env_file=env_file)

    assert configured.API_PREFIX == "/configured"
    assert configured.API_KEY == "dotenv-test-key"
    assert configured.POSTGRES_HOST == "127.0.0.1"
    assert configured.POSTGRES_USER == "configured_user"
    assert configured.POSTGRES_DB == "fastapi_ignite_test"
    assert configured.CACHE_BACKEND_TYPE == "memory"
    assert configured.REDIS_PORT == 6380
    assert configured.DRAMATIQ_PROCESSES == 3
