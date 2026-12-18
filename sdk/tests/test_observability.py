"""Verify optional spans without an external Laminar connection."""

import unittest
from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock, patch

from chatfaq_sdk import observability


class ObservabilityTests(unittest.TestCase):
    """Keep disabled, compatible and configured SDK callers independent."""

    def setUp(self):
        """Isolate process-global initialization between tests."""
        self.previous = observability._laminar
        observability._laminar = None

    def tearDown(self):
        """Restore state for other SDK tests."""
        observability._laminar = self.previous

    def test_no_key_does_not_import_laminar(self):
        """Local execution must remain offline with no project key."""
        with patch.dict("os.environ", {"LMNR_PROJECT_API_KEY": ""}):
            self.assertIsInstance(
                observability.conversation_span("project.turn", {}), nullcontext
            )

    def test_public_session_and_explicit_opt_in(self):
        """Prefer the public ID and disable automatic prompt capture."""
        client = SimpleNamespace()
        client.initialize = Mock()
        client.start_as_current_span = Mock(return_value=nullcontext())
        with (
            patch.dict("os.environ", {"LMNR_PROJECT_API_KEY": "test-key"}),
            patch.dict("sys.modules", {"lmnr": SimpleNamespace(Laminar=client)}),
            observability.conversation_span(
                "project.turn",
                {"conversation_id": 42, "platform_conversation_id": "public-42"},
                input={"user_query": "test"},
            ),
        ):
            pass
        client.initialize.assert_called_once_with(
            project_api_key="test-key", instruments=set()
        )
        client.start_as_current_span.assert_called_once_with(
            name="project.turn",
            input={"user_query": "test"},
            session_id="public-42",
        )

    def test_old_context_falls_back_to_internal_id(self):
        """Older backends can still emit a turn during rolling deployment."""
        client = SimpleNamespace(start_as_current_span=lambda **kw: nullcontext())
        observability._laminar = client
        with (
            patch.dict("os.environ", {"LMNR_PROJECT_API_KEY": "test-key"}),
            patch.object(
                client, "start_as_current_span", wraps=client.start_as_current_span
            ) as span,
            observability.conversation_span("project.turn", {"conversation_id": 42}),
        ):
            pass
        self.assertEqual(span.call_args.kwargs["session_id"], "42")

    def test_enter_and_exit_failures_do_not_interrupt_a_turn(self):
        """A configured but unreachable tracer must not break a conversation."""
        span = MagicMock()
        client = SimpleNamespace(start_as_current_span=Mock(return_value=span))
        observability._laminar = client
        with patch.dict("os.environ", {"LMNR_PROJECT_API_KEY": "test-key"}):
            span.__enter__.side_effect = OSError("offline")
            with observability.conversation_span(
                "project.turn", {"conversation_id": 42}
            ):
                pass
            span.__exit__.assert_not_called()
            span.__enter__.side_effect = None
            span.__exit__.side_effect = OSError("offline")
            with observability.conversation_span(
                "project.turn", {"conversation_id": 42}
            ):
                pass


if __name__ == "__main__":
    unittest.main()
