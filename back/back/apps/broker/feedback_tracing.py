"""Attach ActiveSeed widget feedback to the conversation turn it is about, in MLflow."""

import logging
import os
from concurrent.futures import ThreadPoolExecutor

logger = logging.getLogger(__name__)

FEEDBACK_NAME = "user_feedback"
FEEDBACK_SOURCE = "chatfaq-widget"
SESSION_KEY = "mlflow.trace.session"

# Exports run off the request thread: a user saving feedback never waits on MLflow.
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="mlflow-feedback")
_experiment_id = None


def _feedback_fields(data):
    """Keep only the widget's known feedback fields, not arbitrary client JSON."""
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


def feedback_assessment(fields):
    """Shape widget fields as one MLflow feedback: value, rationale and metadata.

    The value is what MLflow charts: the thumb (as a boolean) when given,
    otherwise the star rating, otherwise just the fact that a comment was left.
    """
    thumb = fields.get("thumb_value")
    if thumb is not None:
        value = thumb in (True, "positive")
    elif "star_rating" in fields:
        value = fields["star_rating"]
    else:
        value = "comment"
    metadata = {}
    if "star_rating" in fields:
        metadata["star_rating"] = str(fields["star_rating"])
    if "star_rating_max" in fields:
        metadata["star_rating_max"] = str(fields["star_rating_max"])
    if fields.get("feedback_comment_selection"):
        metadata["reasons"] = ", ".join(fields["feedback_comment_selection"])
    return value, fields.get("feedback_comment") or None, metadata


def _experiment():
    """Point the client at the internal MLflow once per process."""
    global _experiment_id
    if _experiment_id is None:
        import mlflow

        mlflow.set_tracking_uri(os.environ["MLFLOW_TRACKING_URI"])
        name = os.getenv("MLFLOW_EXPERIMENT_NAME") or "activeseed"
        _experiment_id = mlflow.set_experiment(name).experiment_id
    return _experiment_id


def _latest_turn(session_id):
    """The newest FSM trace of the conversation: the reply the user reacted to."""
    import mlflow

    session = session_id.replace("'", "")
    traces = mlflow.search_traces(
        locations=[_experiment()],
        filter_string=f"metadata.`{SESSION_KEY}` = '{session}'",
        order_by=["timestamp_ms DESC"],
        max_results=1,
        include_spans=False,
        return_type="list",
    )
    return traces[0] if traces else None


def _export(feedback_id, session_id, fields):
    """Log the feedback, or replace the earlier version when the user edits it."""
    try:
        import mlflow
        from mlflow.entities import AssessmentSource

        trace = _latest_turn(session_id)
        if trace is None:
            # Tracing is off for this environment, or the turn is not stored yet.
            logger.info("No MLflow trace for this conversation; feedback not exported")
            return
        value, rationale, metadata = feedback_assessment(fields)
        metadata["feedback.id"] = str(feedback_id)
        source = AssessmentSource(source_type="HUMAN", source_id=FEEDBACK_SOURCE)
        previous = [
            assessment
            for assessment in (trace.info.assessments or [])
            if assessment.name == FEEDBACK_NAME
            and (assessment.metadata or {}).get("feedback.id") == str(feedback_id)
            and assessment.valid is not False
        ]
        if previous:
            mlflow.override_feedback(
                trace_id=trace.info.trace_id,
                assessment_id=previous[-1].assessment_id,
                value=value,
                rationale=rationale,
                source=source,
                metadata=metadata,
            )
        else:
            mlflow.log_feedback(
                trace_id=trace.info.trace_id,
                name=FEEDBACK_NAME,
                value=value,
                rationale=rationale,
                source=source,
                metadata=metadata,
            )
    except Exception:  # noqa: BLE001 - observability must never break persisted feedback
        # Exception text could contain the internal URL or token.
        logger.warning("Unable to export ActiveSeed feedback to MLflow")


def send_feedback_to_mlflow(feedback):
    """Queue a saved feedback for export; returns at once and never raises."""
    if not os.getenv("MLFLOW_TRACKING_URI"):
        return
    try:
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
        fields = _feedback_fields(feedback.feedback_data)
        _executor.submit(_export, feedback.pk, str(next(iter(sessions))), fields)
    except Exception:  # noqa: BLE001
        logger.warning("Unable to queue ActiveSeed feedback for MLflow")
