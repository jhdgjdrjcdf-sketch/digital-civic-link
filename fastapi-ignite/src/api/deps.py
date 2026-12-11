"""
Shared dependencies for API routes
"""
import secrets

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import settings
from src.db.session import get_db


async def get_api_key(x_api_key: str | None = Header(default=None)) -> str:
    """
    Validate the configured API key used to authorize privileged operations.
    """
    configured_key = settings.API_KEY
    if not configured_key or not configured_key.strip():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Privileged API authentication is not configured",
        )

    if not x_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key",
        )

    if not secrets.compare_digest(
        x_api_key.encode("utf-8"), configured_key.encode("utf-8")
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key",
        )

    return x_api_key


# Re-export the database session dependency for convenience
get_db_session = get_db
