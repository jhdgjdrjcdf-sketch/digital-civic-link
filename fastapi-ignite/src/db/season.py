"""
Database session management
"""
import logging
from typing import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
)

from src.core.config import settings
from src.db.Base import Base


logger = logging.getLogger(__name__)

# Global engine instance
engine: AsyncEngine | None = None
async_session_factory: async_sessionmaker[AsyncSession] | None = None


async def create_db_engine() -> None:
    """
    Initialize the database engine
    """
    global engine, async_session_factory
    
    if engine is not None:
        return

    logger.info("Creating database engine")
    engine = create_async_engine(
        str(settings.DATABASE_URI),
        echo=settings.DEBUG,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
    )
    
    async_session_factory = async_sessionmaker(
        engine, expire_on_commit=False, autoflush=False
    )


async def dispose_db_engine() -> None:
    """
    Close database connections
    """
    global engine, async_session_factory
    
    if engine:
        logger.info("Closing database connections")
        await engine.dispose()
        engine = None
        async_session_factory = None


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """
    FastAPI dependency that provides a database session
    """
    if async_session_factory is None:
        await create_db_engine()
        
    session_factory = async_session_factory
    if session_factory is None:
        raise RuntimeError("Database session factory was not initialized")

    async with session_factory() as session:
        try:
            yield session
            await session.commit()
        except BaseException:
            await session.rollback()
            raise


async def init_db() -> None:
    """
    Create database tables if they don't exist
    """
    global engine
    
    if engine is None:
        await create_db_engine()
    
    logger.info("Creating database tables")
    if engine is None:
        raise RuntimeError("Database engine was not initialized")

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
