"""
FastAPI application entry point
"""
import logging
import os
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.api.v1.router import router as api_v1_router
from src.core.config import settings
from src.core.events import create_start_app_handler, create_stop_app_handler
from src.core.exceptions import register_exception_handlers
from src.core.logging import setup_logging


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    FastAPI lifespan event handler for startup and shutdown events
    """
    # Setup logging
    setup_logging()
    
    # Override scheduler setting from environment variable (set by CLI)
    scheduler_env = os.environ.get("SCHEDULER_ENABLED")
    if scheduler_env is not None:
        from src.core.config import settings
        settings.scheduler.enabled = scheduler_env.lower() == "true"
    
    start_handler = create_start_app_handler()
    stop_handler = create_stop_app_handler()
    try:
        await start_handler()
        yield
    finally:
        await stop_handler()


def create_application() -> FastAPI:
    """
    Create and configure the FastAPI application
    """
    application = FastAPI(
        title=settings.PROJECT_NAME,
        description=settings.PROJECT_DESCRIPTION,
        version=settings.VERSION,
        docs_url=f"{settings.API_PREFIX}/docs",
        redoc_url=f"{settings.API_PREFIX}/redoc",
        openapi_url=f"{settings.API_PREFIX}/openapi.json",
        lifespan=lifespan,
    )
    register_exception_handlers(application)

    for origin in settings.CORS_ORIGINS:
        if origin == "*":
            raise ValueError("Wildcard CORS origins are not allowed")

        parsed_origin = urlsplit(origin)
        try:
            parsed_origin.port
        except ValueError as exc:
            raise ValueError("CORS_ORIGINS contains an invalid origin") from exc

        if (
            parsed_origin.scheme not in {"http", "https"}
            or not parsed_origin.netloc
            or parsed_origin.path
            or parsed_origin.query
            or parsed_origin.fragment
            or parsed_origin.username
            or parsed_origin.password
        ):
            raise ValueError("CORS_ORIGINS contains an invalid origin")

    # Set up CORS middleware
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(application)

    # Keep the existing unversioned paths while exposing the documented v1 paths.
    api_base = settings.API_PREFIX.rstrip("/")
    if api_base.endswith("/v1"):
        api_base = api_base[:-3]
    application.include_router(api_v1_router, prefix=f"{api_base}/v1")
    application.include_router(api_v1_router, prefix=api_base)

    return application


app = create_application()


if __name__ == "__main__":
    import uvicorn
    
    uvicorn.run(
        "main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.DEBUG,
        log_level="debug" if settings.DEBUG else "info",
    )
