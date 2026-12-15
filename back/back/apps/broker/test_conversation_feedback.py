"""Conversation feedback stays optional and does not interfere with message votes."""

from unittest.mock import patch

from django.test import SimpleTestCase, TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from back.apps.broker.models import ConversationFeedback
from back.apps.broker.models.message import Conversation
from back.apps.broker.serializers import ConversationFeedbackSerializer


class ConversationFeedbackValidationTests(SimpleTestCase):
    """Reject malformed reports before looking up or writing a conversation."""

    def test_requires_a_known_tag_and_limits_comment(self):
        for tags, comment in (([], ""), (["other"], ""), (["rag_error"], "x" * 1001)):
            serializer = ConversationFeedbackSerializer(
                data={"conversation_id": "public-42", "tags": tags, "comment": comment}
            )
            self.assertFalse(serializer.is_valid())

    def test_missing_conversation_id_is_invalid(self):
        serializer = ConversationFeedbackSerializer(data={"tags": ["rag_error"]})
        self.assertFalse(serializer.is_valid())


class ConversationFeedbackAPITests(TestCase):
    """The public socket conversation ID is not a database PK."""

    def test_post_persists_feedback_and_schedules_optional_export(self):
        conversation = Conversation.objects.create(platform_conversation_id="public-42")
        with patch(
            "back.apps.broker.views.send_conversation_feedback_to_laminar"
        ) as export:
            with self.captureOnCommitCallbacks(execute=True):
                response = APIClient().post(
                    reverse("conversation-feedback"),
                    {
                        "conversation_id": "public-42",
                        "tags": ["rag_error"],
                        "comment": "Test",
                    },
                    format="json",
                )
        self.assertEqual(response.status_code, 201)
        stored = ConversationFeedback.objects.get()
        self.assertEqual(stored.conversation, conversation)
        self.assertEqual(stored.tags, ["rag_error"])
        export.assert_called_once_with(stored)

    def test_unknown_conversation_does_not_create_feedback(self):
        response = APIClient().post(
            reverse("conversation-feedback"),
            {"conversation_id": "missing", "tags": ["rag_error"]},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(ConversationFeedback.objects.exists())
