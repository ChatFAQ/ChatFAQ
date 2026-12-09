"""Cover standard widget feedback export without an external service."""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase

from back.apps.broker import feedback_tracing
from back.apps.broker.views import UserFeedbackAPIViewSet
from back.common import observability


class FeedbackTracingTests(SimpleTestCase):
    """Keep feedback optional, bounded and correlated with the public ID."""

    def setUp(self):
        """Isolate Laminar initialization from other tests."""
        self.previous = observability._initialized
        observability._initialized = False

    def tearDown(self):
        """Restore the shared process state."""
        observability._initialized = self.previous

    def feedback(self, *, session="public-42"):
        """Create a lightweight feedback with no database access."""
        message = SimpleNamespace(
            conversation=SimpleNamespace(platform_conversation_id=session)
        )
        return SimpleNamespace(
            pk=42,
            message_source=message,
            message_target=message,
            feedback_data={
                "thumb_value": "negative",
                "feedback_comment": "Unclear",
                "authorization": "never-export",
            },
        )

    def test_public_session_and_selected_fields(self):
        """Send a generic feedback span and no arbitrary client data."""
        with (
            patch.dict("os.environ", {"LMNR_PROJECT_API_KEY": "test-key"}),
            patch.object(observability.Laminar, "initialize") as initialize,
            patch.object(
                observability.Laminar,
                "start_as_current_span",
                return_value=MagicMock(),
            ) as span,
            patch.object(observability.Laminar, "set_span_attributes") as attributes,
        ):
            feedback_tracing.send_feedback_to_laminar(self.feedback())
        initialize.assert_called_once_with(
            project_api_key="test-key", instruments=set()
        )
        span.assert_called_once_with(
            name="chatfaq.user_feedback",
            session_id="public-42",
            input={"thumb_value": "negative", "feedback_comment": "Unclear"},
        )
        attributes.assert_called_once_with({"feedback.id": "42"})
        self.assertNotIn("never-export", str(span.call_args))

    def test_absent_key_or_mixed_sessions_skips_export(self):
        """Do not connect if unconfigured or if feedback mixes conversations."""
        feedback = self.feedback()
        with (
            patch.dict("os.environ", {"LMNR_PROJECT_API_KEY": ""}),
            patch.object(observability.Laminar, "initialize") as initialize,
        ):
            feedback_tracing.send_feedback_to_laminar(feedback)
        initialize.assert_not_called()
        feedback.message_target = SimpleNamespace(
            conversation=SimpleNamespace(platform_conversation_id="other")
        )
        with (
            patch.dict("os.environ", {"LMNR_PROJECT_API_KEY": "test-key"}),
            patch.object(observability.Laminar, "initialize") as initialize,
            patch.object(observability.Laminar, "start_as_current_span") as span,
        ):
            feedback_tracing.send_feedback_to_laminar(feedback)
        initialize.assert_called_once()
        span.assert_not_called()

    def test_export_failure_cannot_fail_feedback(self):
        """The saved feedback survives an unavailable Laminar endpoint."""
        with (
            patch.dict("os.environ", {"LMNR_PROJECT_API_KEY": "test-key"}),
            patch.object(
                observability.Laminar, "initialize", side_effect=OSError("offline")
            ),
            patch.object(observability.logger, "warning") as warning,
        ):
            self.assertIsNone(
                feedback_tracing.send_feedback_to_laminar(self.feedback())
            )
        warning.assert_called_once()

    def test_failed_span_does_not_set_attributes_on_an_unrelated_trace(self):
        """A missing feedback span must not decorate any current request span."""
        with (
            patch.dict("os.environ", {"LMNR_PROJECT_API_KEY": "test-key"}),
            patch.object(observability.Laminar, "initialize"),
            patch.object(
                observability.Laminar,
                "start_as_current_span",
                side_effect=OSError("offline"),
            ),
            patch.object(observability.Laminar, "set_span_attributes") as attributes,
        ):
            feedback_tracing.send_feedback_to_laminar(self.feedback())
        attributes.assert_not_called()

    def test_create_and_update_export_after_commit(self):
        """Uncommitted writes must not generate traces."""
        feedback = self.feedback()
        serializer = MagicMock()
        serializer.save.return_value = feedback
        callbacks = []
        with (
            patch(
                "back.apps.broker.views.transaction.on_commit",
                side_effect=callbacks.append,
            ),
            patch("back.apps.broker.views.send_feedback_to_laminar") as export,
        ):
            view = UserFeedbackAPIViewSet()
            view.perform_create(serializer)
            view.perform_update(serializer)
            export.assert_not_called()
            self.assertEqual(len(callbacks), 2)
            for callback in callbacks:
                callback()
            self.assertEqual(export.call_count, 2)
            export.assert_called_with(feedback)

    def test_bounded_client_input(self):
        """Untrusted free text cannot grow a trace without limit."""
        clean = feedback_tracing._feedback_fields(
            {
                "feedback_comment": "x" * 10000,
                "feedback_comment_selection": ["y" * 200] * 30,
                "unrecognized": "private",
            }
        )
        self.assertEqual(len(clean["feedback_comment"]), 2000)
        self.assertEqual(len(clean["feedback_comment_selection"]), 10)
        self.assertEqual(len(clean["feedback_comment_selection"][0]), 100)
        self.assertNotIn("unrecognized", clean)
