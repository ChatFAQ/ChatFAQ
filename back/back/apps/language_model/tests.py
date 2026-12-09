from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from django.test import SimpleTestCase

from back.apps.language_model.consumers import query_llm


class QueryLLMConversationContextTests(SimpleTestCase):
    """Keep history-free requests independent of stored conversations."""

    async def test_explicit_messages_do_not_require_a_stored_conversation(self):
        """A fully supplied prompt must not look up an artificial evaluation ID."""
        messages = [{"role": "user", "content": "Evaluation question"}]
        result, get_conversation, model = await self._run_request(
            messages, use_conversation_context=False
        )
        self.assertEqual(result, [{"content": {"ok": True}, "last_chunk": True}])
        get_conversation.assert_not_called()
        model.aparse.assert_awaited_once_with(
            messages=messages, schema={"type": "object"}
        )

    async def test_history_requests_still_fetch_the_conversation(self):
        """Normal widget requests must retain their conversation lookup."""
        messages = [{"role": "user", "content": "Follow-up"}]
        result, get_conversation, model = await self._run_request(
            messages, use_conversation_context=True
        )
        self.assertEqual(result, [{"content": {"ok": True}, "last_chunk": True}])
        get_conversation.assert_called_once_with(pk="123")
        model.aparse.assert_awaited_once_with(
            messages=messages, schema={"type": "object"}
        )

    async def _run_request(self, messages, *, use_conversation_context):
        """Exercise the real request route without database or provider access."""
        config = SimpleNamespace(
            llm_type="openai",
            llm_name="test",
            base_url=None,
            model_max_length=1024,
            api_key=None,
        )
        model = SimpleNamespace(aparse=AsyncMock(return_value={"ok": True}))
        conversation = SimpleNamespace(get_msgs_chain=MagicMock(return_value=[]))
        get_config = MagicMock(return_value=config)
        get_conversation = MagicMock(return_value=conversation)

        def direct_async(func):
            """Keep the request path asynchronous while bypassing real DB adapters."""

            async def call(*args, **kwargs):
                """Return the mocked database result without a running database."""
                return func(*args, **kwargs)

            return call

        with (
            patch(
                "back.apps.language_model.consumers.LLMConfig.enabled_objects.get",
                get_config,
            ),
            patch(
                "back.apps.language_model.consumers.Conversation.objects.get",
                get_conversation,
            ),
            patch(
                "back.apps.language_model.consumers.database_sync_to_async",
                side_effect=direct_async,
            ),
            patch(
                "back.apps.language_model.consumers.format_msgs_chain_to_llm_context",
                return_value=[],
            ),
            patch("back.apps.language_model.consumers.load_llm", return_value=model),
            patch(
                "back.apps.language_model.consumers.log_llm_event",
                new_callable=AsyncMock,
            ),
        ):
            result = [
                chunk
                async for chunk in query_llm(
                    "test",
                    "123",
                    messages=messages,
                    use_conversation_context=use_conversation_context,
                    response_schema={"type": "object"},
                )
            ]
        return result, get_conversation, model
