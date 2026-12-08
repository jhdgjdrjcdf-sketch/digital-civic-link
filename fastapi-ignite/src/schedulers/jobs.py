"""
Scheduled job definitions
"""
import logging
from typing import NoReturn

from apscheduler.schedulers.asyncio import AsyncIOScheduler

from src.core.config import settings


logger = logging.getLogger(__name__)


def setup_jobs(scheduler: AsyncIOScheduler) -> None:
    """
    Set up placeholder jobs only when explicitly enabled.
    """
    if not settings.SCHEDULED_PLACEHOLDERS_ENABLED:
        logger.warning(
            "Placeholder scheduled jobs are disabled; no scheduled work was registered"
        )
        return

    scheduler.add_job(
        daily_report,
        trigger="cron",
        hour=0,
        minute=0,
        id="daily_report",
        replace_existing=True,
    )
    
    scheduler.add_job(
        cleanup_inactive_items,
        trigger="interval",
        hours=4,
        id="cleanup_inactive_items",
        replace_existing=True,
    )
    
    scheduler.add_job(
        check_database_status,
        trigger="interval",
        minutes=15,
        id="check_database_status",
        replace_existing=True,
    )
    
    logger.info("Scheduled jobs have been set up")


async def daily_report() -> None:
    _raise_unimplemented("daily_report")


async def cleanup_inactive_items() -> None:
    _raise_unimplemented("cleanup_inactive_items")


async def check_database_status() -> None:
    _raise_unimplemented("check_database_status")


# Additional example jobs
async def update_cache_ttl() -> None:
    _raise_unimplemented("update_cache_ttl")
    
    
async def send_weekly_digest() -> None:
    _raise_unimplemented("send_weekly_digest")


def _raise_unimplemented(job_name: str) -> NoReturn:
    logger.warning("Scheduled job '%s' is a placeholder and is not implemented", job_name)
    raise NotImplementedError(f"Scheduled job '{job_name}' is not implemented")
