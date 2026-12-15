from asgiref.sync import async_to_sync
from django.test import SimpleTestCase, TransactionTestCase

from back.apps.broker.models.message import Conversation
from back.apps.broker.serializers.rpc import RPCRetrieverRequestSerializer
from back.apps.fsm.models import FSMDefinition
from back.common.abs.bot_consumers import BotConsumer


class RPCRetrieverRequestSerializerTest(SimpleTestCase):
    """Ensure retriever requests retain SDK correlation metadata."""

    def test_preserves_bot_channel_name(self):
        serializer = RPCRetrieverRequestSerializer(
            data={
                "retriever_config_name": "chatfaq_retriever",
                "bot_channel_name": "dev:channels:specific.conversation",
                "query": "What is ChatFAQ?",
                "top_k": 3,
            }
        )

        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(
            serializer.validated_data["bot_channel_name"],
            "dev:channels:specific.conversation",
        )


class BotConsumerContextTests(TransactionTestCase):
    """Keep the internal RPC identifier separate from the public MLflow session."""

    def test_serialized_context_includes_both_conversation_ids(self):
        """The FSM needs the PK for RPC and the platform ID for trace correlation."""
        conversation = Conversation.objects.create(
            platform_conversation_id="activeseed-test-session"
        )
        definition = FSMDefinition.objects.create(
            name="test-session-correlation",
            definition={"states": [], "transitions": []},
        )
        consumer = BotConsumer.__new__(BotConsumer)
        consumer.conversation = conversation
        consumer.fsm_def = definition
        consumer.user_id = "test-user"
        consumer.channel_name = "test-channel"

        context = async_to_sync(consumer.serialize)()

        self.assertEqual(context["conversation_id"], conversation.pk)
        self.assertEqual(context["platform_conversation_id"], "activeseed-test-session")
