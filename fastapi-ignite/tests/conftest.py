"""
Pytest configuration for the application
"""
import os
import secrets
from typing import AsyncGenerator

# Establish an isolated environment before importing settings or the application.
os.environ["ENV"] = "test"
os.environ["CACHE_BACKEND_TYPE"] = "memory"
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["POSTGRES_HOST"] = "127.0.0.1"
os.environ["POSTGRES_USER"] = "fastapi_ignite_test"
os.environ["POSTGRES_PASSWORD"] = secrets.token_urlsafe(32)
os.environ["POSTGRES_DB"] = "fastapi_ignite_test"
os.environ["API_KEY"] = secrets.token_urlsafe(32)

import pytest_asyncio
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncSession, async_sessionmaker, create_async_engine
)

from src.cache.backends.factory import get_cache_backend
from src.core.config import settings
from src.db.base import Base
from src.db.session import get_db
from main import create_application


@pytest_asyncio.fixture
async def test_app() -> AsyncGenerator[FastAPI, None]:
    """
    Create a FastAPI test application.
    """
    app = create_application()
    async with LifespanManager(app):
        yield app


@pytest_asyncio.fixture
async def test_db_engine():
    """
    Create tables in an isolated in-memory SQLite database.
    """
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        yield engine
    finally:
        await engine.dispose()


@pytest_asyncio.fixture
async def test_db(test_app: FastAPI, test_db_engine) -> AsyncGenerator[AsyncSession, None]:
    """
    Create a test session inside a rollback-only outer transaction.
    """
    connection = await test_db_engine.connect()
    transaction = await connection.begin()
    test_session_factory = async_sessionmaker(
        connection,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    )

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with test_session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    test_app.dependency_overrides[get_db] = override_get_db
    cache_backend = get_cache_backend()
    try:
        await cache_backend.flush()
        async with test_session_factory() as session:
            yield session
    finally:
        try:
            await cache_backend.flush()
        finally:
            test_app.dependency_overrides.pop(get_db, None)
            try:
                if transaction.is_active:
                    await transaction.rollback()
            finally:
                await connection.close()


@pytest_asyncio.fixture
async def client(test_app: FastAPI) -> AsyncGenerator[AsyncClient, None]:
    """
    Create an async HTTP client for testing.
    """
    async with AsyncClient(
        transport=ASGITransport(app=test_app),
        base_url="http://test",
        headers={"X-API-Key": settings.API_KEY or ""},
    ) as client:
        yield client
