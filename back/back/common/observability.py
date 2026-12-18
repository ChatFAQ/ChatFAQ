"""Optional Laminar integration shared by backend events."""

import logging
import os
from contextlib import nullcontext

from lmnr import Laminar

logger = logging.getLogger(__name__)
_initialized = False


def _client():
    """Disable tracing without a key and avoid automatic prompt instrumentation."""
    global _initialized
    if not os.getenv("LMNR_PROJECT_API_KEY"):
        return None
    if _initialized:
        return Laminar
    try:
        options = {
            "project_api_key": os.environ["LMNR_PROJECT_API_KEY"],
            "instruments": set(),
        }
        if os.getenv("LMNR_BASE_URL"):
            options["base_url"] = os.environ["LMNR_BASE_URL"]
        for env_name, option_name in (
            ("LMNR_HTTP_PORT", "http_port"),
            ("LMNR_GRPC_PORT", "grpc_port"),
        ):
            if os.getenv(env_name):
                options[option_name] = int(os.environ[env_name])
        Laminar.initialize(**options)
        _initialized = True
    except Exception:  # noqa: BLE001 - telemetry must not break application requests
        logger.warning("Laminar unavailable; continuing without tracing")
    return Laminar if _initialized else None


def conversation_span(name, session_id, *, input=None):
    """Create a named span in the caller's public conversation session."""
    client = _client()
    if client is None or not session_id:
        return nullcontext()
    try:
        return client.start_as_current_span(
            name=name, input=input, session_id=str(session_id)
        )
    except Exception:  # noqa: BLE001 - telemetry is best effort
        logger.warning("Unable to start Laminar span")
        return nullcontext()
