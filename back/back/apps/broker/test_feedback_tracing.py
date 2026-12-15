"""Verify feedback export to MLflow without a real MLflow server or user data."""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase

from back.apps.broker import feedback_tracing
from back.apps.broker.views import UserFeedbackAPIViewSet


class _InlineExecutor:
    """Run the queued export immediately so assertions see its effects."""

    def submit(self, function, *args):
        function(*args)


def _trace(trace_id="tr-1", assessments=None):
    """A stored FSM turn as ``mlflow.search_traces`` returns it."""
    return SimpleNamespace(
        info=SimpleNamespace(trace_id=trace_id, assessments=assessments or [])
    )


class FeedbackTracingTests(SimpleTestCase):
    """Cover redaction, turn correlation, edits and non-blocking failures."""

    def setUp(self):
        """Pretend MLflow is configured, inline the worker and skip set-up calls."""
        for patcher in (
            patch.dict(
                "os.environ",
                {"MLFLOW_TRACKING_URI": "http://mlflow.internal/mlflow"},
            ),
            patch.object(feedback_tracing, "_executor", _InlineExecutor()),
            patch.object(feedback_tracing, "_experiment", return_value="1"),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def feedback(self, *, session="test-conversation", data=None):
        """Create a feedback record with fake messages; never touch the DB."""
        message = SimpleNamespace(
            conversation=SimpleNamespace(platform_conversation_id=session)
        )
        return SimpleNamespace(
            pk=42,
            message_source=message,
            message_target=message,
            feedback_data=data
            or {
                "thumb_value": "negative",
                "star_rating": 2,
                "star_rating_max": 5,
                "feedback_comment": "The answer was unclear",
                "feedback_comment_selection": ["Unclear"],
                "authorization": "must-not-export",
            },
        )

    def test_feedback_lands_on_the_latest_turn_of_its_conversation(self):
        """The FSM's session ID finds the turn; only known fields are sent."""
        with (
            patch("mlflow.search_traces", return_value=[_trace()]) as search,
            patch("mlflow.log_feedback") as log_feedback,
        ):
            feedback_tracing.send_feedback_to_mlflow(self.feedback())
        search_kwargs = search.call_args.kwargs
        self.assertEqual(
            search_kwargs["filter_string"],
            "metadata.`mlflow.trace.session` = 'test-conversation'",
        )
        self.assertEqual(search_kwargs["order_by"], ["timestamp_ms DESC"])
        self.assertEqual(search_kwargs["max_results"], 1)
        kwargs = log_feedback.call_args.kwargs
        self.assertEqual(kwargs["trace_id"], "tr-1")
        self.assertEqual(kwargs["name"], "user_feedback")
        self.assertIs(kwargs["value"], False)
        self.assertEqual(kwargs["rationale"], "The answer was unclear")
        self.assertEqual(
            kwargs["metadata"],
            {
                "star_rating": "2",
                "star_rating_max": "5",
                "reasons": "Unclear",
                "feedback.id": "42",
            },
        )
        self.assertEqual(kwargs["source"].source_type, "HUMAN")
        self.assertNotIn("must-not-export", repr(kwargs))

    def test_edited_feedback_replaces_the_earlier_version(self):
        """A PATCH overrides the first assessment instead of adding a second one."""
        earlier = SimpleNamespace(
            name="user_feedback",
            metadata={"feedback.id": "42"},
            assessment_id="a-1",
            valid=True,
        )
        with (
            patch("mlflow.search_traces", return_value=[_trace(assessments=[earlier])]),
            patch("mlflow.log_feedback") as log_feedback,
            patch("mlflow.override_feedback") as override,
        ):
            feedback_tracing.send_feedback_to_mlflow(
                self.feedback(data={"thumb_value": True})
            )
        log_feedback.assert_not_called()
        self.assertEqual(override.call_args.kwargs["assessment_id"], "a-1")
        self.assertIs(override.call_args.kwargs["value"], True)

    def test_star_rating_or_comment_only_still_gives_a_value(self):
        """MLflow needs a value even when the widget sent no thumb."""
        self.assertEqual(
            feedback_tracing.feedback_assessment({"star_rating": 4})[0], 4
        )
        self.assertEqual(
            feedback_tracing.feedback_assessment({"feedback_comment": "ok"}),
            ("comment", "ok", {}),
        )

    def test_without_mlflow_or_trace_nothing_is_sent(self):
        """No URI means no export; no traced turn means nothing to attach to."""
        with (
            patch.dict("os.environ", {"MLFLOW_TRACKING_URI": ""}),
            patch("mlflow.search_traces") as search,
        ):
            feedback_tracing.send_feedback_to_mlflow(self.feedback())
        search.assert_not_called()
        with (
            patch("mlflow.search_traces", return_value=[]),
            patch("mlflow.log_feedback") as log_feedback,
        ):
            feedback_tracing.send_feedback_to_mlflow(self.feedback())
        log_feedback.assert_not_called()

    def test_ambiguous_messages_are_not_exported(self):
        """Feedback spanning two conversations cannot pick a turn."""
        feedback = self.feedback()
        feedback.message_target = SimpleNamespace(
            conversation=SimpleNamespace(platform_conversation_id="other")
        )
        with patch("mlflow.search_traces") as search:
            feedback_tracing.send_feedback_to_mlflow(feedback)
        search.assert_not_called()

    def test_quotes_cannot_break_out_of_the_session_filter(self):
        """The session ID comes from the client; it must stay a literal."""
        with (
            patch("mlflow.search_traces", return_value=[]) as search,
        ):
            feedback_tracing.send_feedback_to_mlflow(
                self.feedback(session="x' OR '1'='1")
            )
        self.assertEqual(
            search.call_args.kwargs["filter_string"],
            "metadata.`mlflow.trace.session` = 'x OR 1=1'",
        )

    def test_mlflow_failure_is_logged_without_details(self):
        """The saved feedback remains successful if MLflow is unavailable."""
        with (
            patch(
                "mlflow.search_traces",
                side_effect=RuntimeError("http://secret-endpoint token"),
            ),
            self.assertLogs(feedback_tracing.logger, "WARNING") as logs,
        ):
            feedback_tracing.send_feedback_to_mlflow(self.feedback())
        self.assertNotIn("secret", "".join(logs.output))

    def test_create_and_update_export_only_after_commit(self):
        """An uncommitted POST or PATCH must not produce a ghost feedback."""
        feedback = self.feedback()
        serializer = MagicMock()
        serializer.save.return_value = feedback
        callbacks = []
        with (
            patch(
                "back.apps.broker.views.transaction.on_commit",
                side_effect=callbacks.append,
            ),
            patch("back.apps.broker.views.send_feedback_to_mlflow") as export,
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

    def test_free_text_is_bounded_and_unknown_fields_are_ignored(self):
        """Client-supplied JSON cannot expand the feedback without limit."""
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
