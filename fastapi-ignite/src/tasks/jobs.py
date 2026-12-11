"""
Background task definitions using Dramatiq
"""
import logging
from typing import Dict, NoReturn, Optional

import dramatiq
from dramatiq.middleware import Middleware


logger = logging.getLogger(__name__)


def _raise_unimplemented(job_name: str) -> NoReturn:
    logger.warning("Background job '%s' is a placeholder and is not implemented", job_name)
    raise NotImplementedError(f"Background job '{job_name}' is not implemented")


@dramatiq.actor(
    queue_name="default",
    max_retries=3,
    time_limit=60000,  # 60 seconds
)
def process_item(
    item_id: str,
    options: Optional[Dict] = None,
) -> Dict:
    _raise_unimplemented("process_item")


@dramatiq.actor(
    queue_name="low_priority",
    max_retries=5,
    time_limit=300000,  # 5 minutes
)
def generate_report(
    report_type: str,
    filters: Optional[Dict] = None,
    user_id: Optional[str] = None,
) -> str:
    _raise_unimplemented("generate_report")


@dramatiq.actor(queue_name="emails")
def send_welcome_email(user_email: str, user_name: str) -> None:
    _raise_unimplemented("send_welcome_email")


@dramatiq.actor(queue_name="emails")
def send_notification_email(user_email: str, subject: str, content: str) -> None:
    _raise_unimplemented("send_notification_email")


# Example of setting up a task group with middleware
email_group = dramatiq.group([
    send_welcome_email,
    send_notification_email,
])


# Example of a task with message hooks - using middleware instead of direct hooks
@dramatiq.actor
def data_processing_pipeline(data_id: str) -> None:
    _raise_unimplemented("data_processing_pipeline")


# Define a custom middleware for hooks instead of using direct method decorators
class PipelineMiddleware(Middleware):
    """Custom middleware to handle pipeline hooks"""
    
    def before_process_message(self, broker, message):
        if message.actor_name == "data_processing_pipeline":
            logger.info(f"Before pipeline hook: {message.args}")
        return message
    
    def after_process_message(self, broker, message, *, result=None, exception=None):
        if message.actor_name == "data_processing_pipeline":
            if exception is None:
                logger.warning("Pipeline placeholder unexpectedly returned successfully")
            else:
                logger.warning("Pipeline placeholder execution failed")


# Note: To use this middleware, register it with your broker in worker.py:
#
# broker.add_middleware(PipelineMiddleware())
#
# Or if you're using the default broker:
# dramatiq.get_broker().add_middleware(PipelineMiddleware())
