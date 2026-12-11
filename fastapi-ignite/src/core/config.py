"""
Application configuration management
"""
import os
import logging
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional, Union, Any
from dotenv import dotenv_values

from pydantic import Field, PostgresDsn, RedisDsn, model_validator, BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict

# Get the project root directory
ROOT_DIR = Path(__file__).parent.parent.parent
ENV_FILE = ROOT_DIR / ".env"


def _environment_values() -> Dict[str, Optional[str]]:
    return dotenv_values(ENV_FILE) if ENV_FILE.is_file() else {}


def _configured_value(
    name: str, env_file_values: Dict[str, Optional[str]]
) -> Optional[str]:
    return os.environ.get(name, env_file_values.get(name))


class GeneralSettings(BaseModel):
    debug: bool = False
    log_level: str = "INFO"
    project_name: str = "FastAPI-Ignite"
    project_description: str = "A FastAPI application"
    version: str = "0.1.0"
    
    # Override from environment variables
    @model_validator(mode='after')
    def override_from_env(self) -> "GeneralSettings":
        env_file_values = _environment_values()
        debug_value = _configured_value("DEBUG", env_file_values)
        if debug_value is not None:
            self.debug = debug_value.lower() == "true"
        for field_name, environment_name in (
            ("log_level", "LOG_LEVEL"),
            ("project_name", "PROJECT_NAME"),
            ("project_description", "PROJECT_DESCRIPTION"),
            ("version", "VERSION"),
        ):
            configured_value = _configured_value(environment_name, env_file_values)
            if configured_value is not None:
                setattr(self, field_name, configured_value)
        return self


class ApiSettings(BaseModel):
    prefix: str = "/api"
    host: str = "0.0.0.0"
    port: int = 8000
    
    # Override from environment variables
    @model_validator(mode='after')
    def override_from_env(self) -> "ApiSettings":
        env_file_values = _environment_values()
        prefix = _configured_value("API_PREFIX", env_file_values)
        host = _configured_value("HOST", env_file_values)
        port = _configured_value("PORT", env_file_values)
        if prefix is not None:
            self.prefix = prefix
        if host is not None:
            self.host = host
        if port is not None:
            self.port = int(port)
        return self


class CorsSettings(BaseModel):
    origins: List[str] = ["http://localhost:3000", "http://localhost:5173"]
    
    # Override from environment variables
    @model_validator(mode='after')
    def override_from_env(self) -> "CorsSettings":
        env_file_values = _environment_values()
        raw_origins = _configured_value("CORS_ORIGINS", env_file_values)

        if raw_origins is not None:
            import json
            try:
                parsed_origins = json.loads(raw_origins)
            except json.JSONDecodeError:
                if raw_origins.lstrip().startswith("["):
                    raise ValueError("CORS_ORIGINS must be a JSON list or comma-separated origins")
                parsed_origins = raw_origins.split(",")

            if isinstance(parsed_origins, str):
                parsed_origins = [parsed_origins]
            if not isinstance(parsed_origins, list) or not all(
                isinstance(origin, str) for origin in parsed_origins
            ):
                raise ValueError("CORS_ORIGINS must contain a list of origin strings")

            self.origins = [origin.strip().rstrip("/") for origin in parsed_origins if origin.strip()]
        elif os.environ.get("ENV", env_file_values.get("ENV", "development")).lower() in {
            "prod",
            "production",
        }:
            self.origins = []

        if "*" in self.origins:
            raise ValueError("Wildcard CORS origins are not allowed")
        return self


class DatabaseSettings(BaseModel):
    host: str = "localhost"
    port: int = 5432
    user: str = "postgres"
    password: str = ""
    database: str = "app_db"
    
    # Override from environment variables
    @model_validator(mode='after')
    def override_from_env(self) -> "DatabaseSettings":
        env_file_values = _environment_values()
        for field_name, environment_name in (
            ("user", "POSTGRES_USER"),
            ("password", "POSTGRES_PASSWORD"),
            ("database", "POSTGRES_DB"),
            ("host", "POSTGRES_HOST"),
        ):
            configured_value = _configured_value(environment_name, env_file_values)
            if configured_value is not None and (
                field_name == "password" or configured_value
            ):
                setattr(self, field_name, configured_value)
        port = _configured_value("POSTGRES_PORT", env_file_values)
        if port:
            self.port = int(port)

        return self


class RedisSettings(BaseModel):
    host: str = "localhost"
    port: int = 6379
    password: str = ""
    db: int = 0
    
    # Override from environment variables
    @model_validator(mode='after')
    def override_from_env(self) -> "RedisSettings":
        env_file_values = _environment_values()
        host = _configured_value("REDIS_HOST", env_file_values)
        password = _configured_value("REDIS_PASSWORD", env_file_values)
        port = _configured_value("REDIS_PORT", env_file_values)
        database = _configured_value("REDIS_DB", env_file_values)

        if host:
            self.host = host
        if password is not None:
            self.password = password
        if port:
            self.port = int(port)
        if database:
            self.db = int(database)
        return self


class DramatiqSettings(BaseModel):
    broker: str = "redis"
    processes: int = 2
    threads: int = 8
    
    # Override from environment variables
    @model_validator(mode='after')
    def override_from_env(self) -> "DramatiqSettings":
        env_file_values = _environment_values()
        broker = _configured_value("DRAMATIQ_BROKER", env_file_values)
        processes = _configured_value("DRAMATIQ_PROCESSES", env_file_values)
        threads = _configured_value("DRAMATIQ_THREADS", env_file_values)
        if broker:
            self.broker = broker
        if processes:
            self.processes = int(processes)
        if threads:
            self.threads = int(threads)
        return self


class CacheSettings(BaseModel):
    ttl_seconds: int = 300
    backend_type: str = "redis"  # Options: "redis", "file", "memory"
    file_path: str = "cache"  # Path for file-based cache, relative to project root
    
    # Override from environment variables
    @model_validator(mode='after')
    def override_from_env(self) -> "CacheSettings":
        env_file_values = _environment_values()
        backend_type = _configured_value("CACHE_BACKEND_TYPE", env_file_values)
        ttl_seconds = _configured_value("CACHE_TTL_SECONDS", env_file_values)
        file_path = _configured_value("CACHE_FILE_PATH", env_file_values)
        if backend_type:
            self.backend_type = backend_type
        if ttl_seconds:
            self.ttl_seconds = int(ttl_seconds)
        if file_path:
            self.file_path = file_path
        return self


class SchedulerSettings(BaseModel):
    enabled: bool = True  # Whether to enable the APScheduler
    placeholders_enabled: bool = False
    
    # Override from environment variables
    @model_validator(mode='after')
    def override_from_env(self) -> "SchedulerSettings":
        env_file_values = _environment_values()
        scheduler_enabled = _configured_value("SCHEDULER_ENABLED", env_file_values)
        placeholders_enabled = _configured_value(
            "SCHEDULED_PLACEHOLDERS_ENABLED", env_file_values
        )
        if scheduler_enabled:
            self.enabled = scheduler_enabled.lower() == "true"
        if placeholders_enabled:
            self.placeholders_enabled = (
                placeholders_enabled.lower() == "true"
            )
        return self


class Settings(BaseSettings):
    """
    Application settings loaded from environment variables
    """
    # Config model for Pydantic
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",  # ignore extra environment variables
    )
    
    # Environment setting
    ENV: str = Field("development", description="Environment name")
    API_KEY: Optional[str] = Field(
        default=None,
        repr=False,
        description="Shared secret authorizing privileged API operations",
    )
    
    # Nested settings models
    general: GeneralSettings = Field(default_factory=GeneralSettings)
    api: ApiSettings = Field(default_factory=ApiSettings)
    cors: CorsSettings = Field(default_factory=CorsSettings)
    database: DatabaseSettings = Field(default_factory=DatabaseSettings)
    redis: RedisSettings = Field(default_factory=RedisSettings)
    dramatiq: DramatiqSettings = Field(default_factory=DramatiqSettings)
    cache: CacheSettings = Field(default_factory=CacheSettings)
    scheduler: SchedulerSettings = Field(default_factory=SchedulerSettings)
    
    # Computed properties
    DATABASE_URI: Optional[PostgresDsn] = None
    REDIS_URI: Optional[RedisDsn] = None
    
    def __init__(self, **data):
        """Initialize settings from environment variables"""
        # Initialize with the data from environment variables
        super().__init__(**data)
        
        # Construct database and Redis URIs
        self.DATABASE_URI = PostgresDsn.build(
            scheme="postgresql+asyncpg",
            username=self.database.user,
            password=self.database.password,
            host=self.database.host,
            port=self.database.port,
            path=f"{self.database.database}",
        )
            
        self.REDIS_URI = RedisDsn.build(
            scheme="redis",
            host=self.redis.host,
            port=self.redis.port,
            password=self.redis.password or None,
            path=f"{self.redis.db}",
        )
        
        # Log config sources in debug mode
        if self.general.debug:
            logging.debug("Configuration loaded from:")
            logging.debug(f"  - Environment variables (.env file at: {ENV_FILE})")
            logging.debug(f"  - System environment variables")

    # Legacy uppercase aliases for nested settings
    @property
    def PROJECT_NAME(self) -> str:
        return self.general.project_name

    @property
    def PROJECT_DESCRIPTION(self) -> str:
        return self.general.project_description

    @property
    def VERSION(self) -> str:
        return self.general.version

    @property
    def LOG_LEVEL(self) -> str:
        return self.general.log_level

    @property
    def DEBUG(self) -> bool:
        return self.general.debug

    @property
    def API_PREFIX(self) -> str:
        return self.api.prefix

    @property
    def HOST(self) -> str:
        return self.api.host

    @property
    def PORT(self) -> int:
        return self.api.port

    @property
    def CORS_ORIGINS(self) -> List[str]:
        return self.cors.origins

    @property
    def POSTGRES_USER(self) -> str:
        return self.database.user

    @property
    def POSTGRES_PASSWORD(self) -> str:
        return self.database.password

    @property
    def POSTGRES_HOST(self) -> str:
        return self.database.host

    @property
    def POSTGRES_PORT(self) -> int:
        return self.database.port

    @property
    def POSTGRES_DB(self) -> str:
        return self.database.database

    @property
    def REDIS_HOST(self) -> str:
        return self.redis.host

    @property
    def REDIS_PORT(self) -> int:
        return self.redis.port

    @property
    def REDIS_DB(self) -> int:
        return self.redis.db
    
    @property
    def REDIS_PASSWORD(self) -> str:
        """Legacy alias for Redis password"""
        return self.redis.password

    @property
    def DRAMATIQ_BROKER(self) -> str:
        return self.dramatiq.broker

    @property
    def DRAMATIQ_PROCESSES(self) -> int:
        return self.dramatiq.processes

    @property
    def DRAMATIQ_THREADS(self) -> int:
        return self.dramatiq.threads
        
    @property
    def SCHEDULER_ENABLED(self) -> bool:
        return self.scheduler.enabled

    @property
    def SCHEDULED_PLACEHOLDERS_ENABLED(self) -> bool:
        return self.scheduler.placeholders_enabled

    @property
    def CACHE_TTL_SECONDS(self) -> int:
        """Legacy alias for cache TTL seconds"""
        return self.cache.ttl_seconds
        
    @property
    def CACHE_BACKEND_TYPE(self) -> str:
        """The type of cache backend to use"""
        return self.cache.backend_type
        
    @property
    def CACHE_FILE_PATH(self) -> str:
        """Path for file-based cache storage"""
        from pathlib import Path
        base_path = Path(__file__).parent.parent.parent
        return str(base_path / self.cache.file_path)


@lru_cache()
def get_settings() -> Settings:
    """
    Create and cache a Settings instance
    """
    return Settings()


# Create a non-cached instance to allow runtime modifications
settings = Settings()
