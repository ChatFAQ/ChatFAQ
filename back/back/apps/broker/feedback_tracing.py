"""Export the standard widget feedback without including arbitrary client JSON."""

import logging
from contextlib import nullcontext

from back.common.observability import _client, conversation_span

logger = logging.getLogger(__name__)


def _feedback_fields(data):
    """Bound and select only the widget's known feedback fields."""
    if not isinstance(data, dict):
        return {}
    selected = {}
    if type(data.get("thumb_value")) is bool or data.get("thumb_value") in (
        "positive",
        "negative",
    ):
        selected["thumb_value"] = data["thumb_value"]
    for field in ("star_rating", "star_rating_max"):
        if type(data.get(field)) is int:
            selected[field] = data[field]
    comment = data.get("feedback_comment")
    if isinstance(comment, str):
        selected["feedback_comment"] = comment[:2000]
    reasons = data.get("feedback_comment_selection")
    if isinstance(reasons, list):
        selected["feedback_comment_selection"] = [
            reason[:100] for reason in reasons[:10] if isinstance(reason, str)
        ]
    return selected


def send_feedback_to_laminar(feedback):
    """Export a saved event only if its messages identify one public session."""
    try:
        client = _client()
        if client is None:
            return
        messages = [
            message
            for message in (feedback.message_source, feedback.message_target)
            if message
        ]
        sessions = {
            message.conversation.platform_conversation_id for message in messages
        }
        if len(sessions) != 1:
            return
        span = conversation_span(
            "chatfaq.user_feedback",
            next(iter(sessions)),
            input=_feedback_fields(feedback.feedback_data),
        )
        if isinstance(span, nullcontext):
            return
        with span:
            client.set_span_attributes({"feedback.id": str(feedback.pk)})
    except Exception:  # noqa: BLE001 - feedback persistence must survive telemetry
        logger.warning("Unable to export feedback to Laminar")
