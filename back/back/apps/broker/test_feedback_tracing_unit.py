"""Verify optional feedback tracing without requiring a Django database."""

import os
import sys
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch

from back.apps.broker.feedback_tracing import send_conversation_feedback_to_laminar


class ConversationFeedbackTracingTests(TestCase):
    def test_unconfigured_laminar_does_not_import_or_send(self):
        feedback = SimpleNamespace(
            pk=1, tags=["rag_error"], comment="", conversation=None
        )
        with patch.dict(os.environ, {"LMNR_PROJECT_API_KEY": ""}):
            send_conversation_feedback_to_laminar(feedback)

    def test_configured_laminar_receives_public_session_and_failure_is_nonfatal(self):
        feedback = SimpleNamespace(
            pk=7,
            tags=["rag_error"],
            comment="comment",
            conversation=SimpleNamespace(platform_conversation_id="public-42"),
        )
        fake = MagicMock()
        with patch.dict(
            os.environ, {"LMNR_PROJECT_API_KEY": "test-key", "LMNR_BASE_URL": ""}
        ):
            with patch.dict(sys.modules, {"lmnr": SimpleNamespace(Laminar=fake)}):
                with patch("back.apps.broker.feedback_tracing._initialized", False):
                    send_conversation_feedback_to_laminar(feedback)
                    fake.start_as_current_span.assert_called_once_with(
                        name="internal_tester_feedback",
                        session_id="public-42",
                        input="comment",
                        tags=["rag_error"],
                    )
                fake.start_as_current_span.side_effect = RuntimeError("offline")
                send_conversation_feedback_to_laminar(feedback)
