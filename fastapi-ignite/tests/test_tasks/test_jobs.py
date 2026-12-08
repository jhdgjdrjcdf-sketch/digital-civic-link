"""
Tests for background tasks
"""
import pytest
from unittest.mock import patch
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from src.tasks.jobs import (
    data_processing_pipeline,
    generate_report,
    process_item,
    send_notification_email,
    send_welcome_email,
)
from src.core.config import settings
from src.schedulers.jobs import daily_report, setup_jobs


@patch("src.tasks.jobs.logger")
def test_process_item_fails_as_unimplemented(mock_logger):
    with pytest.raises(NotImplementedError, match="not implemented"):
        process_item("test-item-123", {"priority": "high"})

    mock_logger.warning.assert_called_once()


@pytest.mark.parametrize(
    "item_id,options",
    [
        ("item-1", {"flag": True}),
        ("item-2", None),
        ("item-3", {"priority": "low", "retry": False}),
    ],
)
def test_process_item_parameters(item_id, options):
    with pytest.raises(NotImplementedError):
        process_item(item_id, options)


@pytest.mark.parametrize(
    "actor,args",
    [
        (generate_report, ("daily",)),
        (send_welcome_email, ("private@example.test", "Test")),
        (send_notification_email, ("private@example.test", "Subject", "Body")),
        (data_processing_pipeline, ("test-id",)),
    ],
)
def test_placeholder_actors_do_not_report_success(actor, args):
    with pytest.raises(NotImplementedError, match="not implemented"):
        actor(*args)


def test_actor_registration_preserves_names():
    assert process_item.actor_name == "process_item"
    assert generate_report.actor_name == "generate_report"
    assert send_welcome_email.actor_name == "send_welcome_email"
    assert send_notification_email.actor_name == "send_notification_email"
    assert data_processing_pipeline.actor_name == "data_processing_pipeline"


def test_placeholder_scheduler_jobs_are_disabled_by_default(monkeypatch):
    scheduler = AsyncIOScheduler()
    monkeypatch.setattr(settings.scheduler, "placeholders_enabled", False)

    setup_jobs(scheduler)

    assert scheduler.get_jobs() == []


@pytest.mark.asyncio
async def test_invoked_scheduler_placeholder_fails_explicitly():
    with pytest.raises(NotImplementedError, match="not implemented"):
        await daily_report()
