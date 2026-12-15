"""Export opt-in conversation feedback without making observability a write dependency."""

import logging
import os

logger = logging.getLogger(__name__)
_initialized = False


def send_conversation_feedback_to_laminar(feedback):
    """Keep feedback stored even when Laminar is unavailable or not configured."""
    global _initialized
    key = os.getenv("LMNR_PROJECT_API_KEY")
    if not key:
        return
    try:
        from lmnr import Laminar

        if not _initialized:
            options = {"project_api_key": key, "instruments": set()}
            if os.getenv("LMNR_BASE_URL"):
                options["base_url"] = os.environ["LMNR_BASE_URL"]
            for name, argument in (
                ("LMNR_HTTP_PORT", "http_port"),
                ("LMNR_GRPC_PORT", "grpc_port"),
            ):
                if os.getenv(name):
                    options[argument] = int(os.environ[name])
            Laminar.initialize(**options)
            _initialized = True
        # Match Cawl's feedback span and attach it to the conversation trace session.
        with Laminar.start_as_current_span(
            name="internal_tester_feedback",
            session_id=str(feedback.conversation.platform_conversation_id),
            input=feedback.comment or None,
            tags=feedback.tags or None,
        ):
            Laminar.set_span_attributes(
                {
                    "lmnr.span.type": "feedback",
                    "feedback.source": "diagnostic_grid_v1",
                    "feedback.tags": feedback.tags,
                    "feedback.comment": feedback.comment,
                }
            )
    except Exception:  # noqa: BLE001 - telemetry must never fail an API write
        logger.warning("Unable to export conversation feedback to Laminar")
