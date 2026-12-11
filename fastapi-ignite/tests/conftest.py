"""
Pytest configuration for the application
"""
import asyncio
import os
from typing import AsyncGenerator, Generator

# Keep tests independent of the developer's scheduler and cache services.
os.environ["ENV"] = "test"
os.environ["CACHE_BACKEND_TYPE"] = "memory"

import pytest
import pytest_asyncio
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncSession, async_sessionmaker, create_async_engine
)

from src.db.base import Base
from src.db.session import get_db
from main import create_application


@pytest.fixture(scope="session")
def event_loop() -> Generator:
    """
    Create an instance of the event loop for each test session.
    """
    loop = asyncio.get_event_loop_policy().new_event_loop()
    yield loop
    loop.close()


@pytest_asyncio.fixture(scope="session")
async def test_app() -> AsyncGenerator[FastAPI, None]:
    """
    Create a FastAPI test application.
    """
    app = create_application()
    async with LifespanManager(app):
        yield app


@pytest_asyncio.fixture(scope="session")
async def test_db_engine():
    """
    Create a test database engine.
    """
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    
    # Create all tables
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    
    yield engine
    
    # Drop all tables after tests
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    
    # Dispose engine
    await engine.dispose()


@pytest_asyncio.fixture
async def test_db(test_app: FastAPI, test_db_engine) -> AsyncGenerator[AsyncSession, None]:
    """
    Create a new database session for a test.
    """
    # Create test session
    connection = await test_db_engine.connect()
    transaction = await connection.begin()
    
    # Use session factory
    test_session_factory = async_sessionmaker(
        connection, expire_on_commit=False, join_transaction_mode="create_savepoint"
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
    try:
        async with test_session_factory() as session:
            yield session
    finally:
        test_app.dependency_overrides.pop(get_db, None)
        await transaction.rollback()
        await connection.close()


@pytest_asyncio.fixture
async def client(test_app: FastAPI) -> AsyncGenerator[AsyncClient, None]:
    """
    Create an async HTTP client for testing.
    """
    async with AsyncClient(
        transport=ASGITransport(app=test_app),
        base_url="http://test",
    ) as client:
        yield client
