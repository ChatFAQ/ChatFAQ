"""Optional Laminar spans for consumers of the ChatFAQ SDK."""

import logging
import os
from contextlib import nullcontext

logger = logging.getLogger(__name__)
_laminar = None


class _BestEffortSpan:
    """Keep telemetry failures during context entry or exit out of FSM turns."""

    def __init__(self, span):
        """Track whether entry succeeded before attempting cleanup."""
        self._span = span
        self._entered = False

    def __enter__(self):
        """Let the application continue if the tracer cannot start."""
        try:
            result = self._span.__enter__()
            self._entered = True
            return result
        except Exception:  # noqa: BLE001 - tracing must not break the FSM
            logger.warning("Unable to enter Laminar span")
            return None

    def __exit__(self, exc_type, exc_value, traceback):
        """Never replace an application exception with a telemetry error."""
        if not self._entered:
            return False
        try:
            return self._span.__exit__(exc_type, exc_value, traceback)
        except Exception:  # noqa: BLE001 - keep the application's original exception
            logger.warning("Unable to close Laminar span")
            return False


def _client():
    """Initialize Laminar only when explicitly configured by the host."""
    global _laminar
    if not os.getenv("LMNR_PROJECT_API_KEY"):
        return None
    if _laminar is not None:
        return _laminar
    try:
        from lmnr import Laminar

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
        _laminar = Laminar
    except Exception:  # noqa: BLE001 - tracing must not break the FSM
        logger.warning("Laminar unavailable; continuing without tracing")
    return _laminar


def conversation_span(name, ctx, *, input=None):
    """Associate a project-defined span with the public conversation session.

    The internal conversation ID remains available to RPC callers; it is only a
    fallback for older backends that do not send the public ID yet.
    """
    session_id = ctx.get("platform_conversation_id") or ctx.get("conversation_id")
    client = _client()
    if client is None or not session_id:
        return nullcontext()
    try:
        return _BestEffortSpan(
            client.start_as_current_span(
                name=name, input=input, session_id=str(session_id)
            )
        )
    except Exception:  # noqa: BLE001 - telemetry is best effort
        logger.warning("Unable to start Laminar span")
        return nullcontext()
