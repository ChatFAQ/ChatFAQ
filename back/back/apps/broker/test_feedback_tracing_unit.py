"""Verify optional feedback tracing without requiring a Django database."""

import os
from contextlib import nullcontext
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch

from back.apps.broker.feedback_tracing import send_conversation_feedback_to_laminar


class ConversationFeedbackTracingTests(TestCase):
    def test_unconfigured_laminar_does_not_send(self):
        feedback = SimpleNamespace(
            pk=1, tags=["rag_error"], comment="", conversation=None
        )
        with patch.dict(os.environ, {"LMNR_PROJECT_API_KEY": ""}):
            with patch("back.apps.broker.feedback_tracing._client", return_value=None):
                send_conversation_feedback_to_laminar(feedback)

    def test_configured_laminar_receives_public_session_and_failure_is_nonfatal(self):
        feedback = SimpleNamespace(
            pk=7,
            tags=["rag_error"],
            comment="comment",
            conversation=SimpleNamespace(platform_conversation_id="public-42"),
        )
        fake = MagicMock()
        with (
            patch("back.apps.broker.feedback_tracing._client", return_value=fake),
            patch(
                "back.apps.broker.feedback_tracing.conversation_span",
                return_value=MagicMock(),
            ) as span,
        ):
            send_conversation_feedback_to_laminar(feedback)
            span.assert_called_once_with(
                "internal_tester_feedback", "public-42", input="comment"
            )
            fake.set_span_attributes.assert_called_once_with(
                {
                    "lmnr.span.type": "feedback",
                    "feedback.source": "diagnostic_grid_v1",
                    "feedback.tags": ["rag_error"],
                    "feedback.comment": "comment",
                }
            )
            span.side_effect = RuntimeError("offline")
            send_conversation_feedback_to_laminar(feedback)

    def test_missing_span_does_not_decorate_an_unrelated_trace(self):
        """A failed conversation span must not attach tags to a current request."""
        feedback = SimpleNamespace(
            pk=7,
            tags=["rag_error"],
            comment="comment",
            conversation=SimpleNamespace(platform_conversation_id="public-42"),
        )
        fake = MagicMock()
        with (
            patch("back.apps.broker.feedback_tracing._client", return_value=fake),
            patch(
                "back.apps.broker.feedback_tracing.conversation_span",
                return_value=nullcontext(),
            ),
        ):
            send_conversation_feedback_to_laminar(feedback)
        fake.set_span_attributes.assert_not_called()
