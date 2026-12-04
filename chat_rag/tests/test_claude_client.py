import asyncio
import os
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from anthropic._types import NOT_GIVEN

from chat_rag.llms import load_llm


class ClaudeConfigurationTests(unittest.TestCase):
    """Keep Claude authentication consistent across both client modes."""

    def test_configured_key_takes_precedence_over_environment(self):
        """A ChatFAQ LLM configuration must use its own stored credential."""
        with (
            patch.dict(os.environ, {"ANTHROPIC_API_KEY": "environment-key"}),
            patch("chat_rag.llms.claude_client.Anthropic") as sync_client,
            patch("chat_rag.llms.claude_client.AsyncAnthropic") as async_client,
        ):
            model = load_llm("claude", "claude-sonnet-5-5", api_key="configured-key")

        self.assertEqual(model.llm_name, "claude-sonnet-5-5")
        sync_client.assert_called_once_with(api_key="configured-key")
        async_client.assert_called_once_with(api_key="configured-key")

    def test_missing_configured_key_preserves_environment_fallback(self):
        """Other callers can still use their process-level Anthropic key."""
        for configured_key in (None, ""):
            with self.subTest(configured_key=configured_key):
                with (
                    patch.dict(os.environ, {"ANTHROPIC_API_KEY": "environment-key"}),
                    patch("chat_rag.llms.claude_client.Anthropic") as sync_client,
                    patch("chat_rag.llms.claude_client.AsyncAnthropic") as async_client,
                ):
                    load_llm("claude", "claude-sonnet-5-5", api_key=configured_key)

                sync_client.assert_called_once_with(api_key="environment-key")
                async_client.assert_called_once_with(api_key="environment-key")

    def test_sonnet_5_5_omits_temperature_for_generation(self):
        """Current Sonnet rejects temperature, while older models accept it."""
        usage = SimpleNamespace(
            input_tokens=1,
            output_tokens=1,
            cache_creation_input_tokens=None,
            cache_read_input_tokens=None,
        )
        response = SimpleNamespace(content=[], stop_reason="end_turn", usage=usage)
        messages = [{"role": "user", "content": "Bonjour"}]

        for model_name, expected in (
            ("claude-sonnet-5-5", NOT_GIVEN),
            ("claude-sonnet-4-6", 0.3),
        ):
            with self.subTest(model=model_name):
                with (
                    patch("chat_rag.llms.claude_client.Anthropic") as sync_client,
                    patch("chat_rag.llms.claude_client.AsyncAnthropic") as async_client,
                ):
                    sync_client.return_value.messages.create.return_value = response
                    async_client.return_value.messages.create = AsyncMock(
                        return_value=response
                    )
                    model = load_llm("claude", model_name, api_key="test-key")
                    model.generate(messages, temperature=0.3)
                    asyncio.run(model.agenerate(messages, temperature=0.3))

                self.assertIs(
                    sync_client.return_value.messages.create.call_args.kwargs[
                        "temperature"
                    ],
                    expected,
                )
                self.assertIs(
                    async_client.return_value.messages.create.call_args.kwargs[
                        "temperature"
                    ],
                    expected,
                )

    def test_sonnet_5_5_omits_temperature_for_streaming(self):
        """The synchronous and asynchronous streaming paths follow the same rule."""
        messages = [{"role": "user", "content": "Bonjour"}]

        async def empty_stream():
            """Provide an offline async stream without a provider request."""
            if False:
                yield None

        async def collect_stream(model):
            """Exhaust the async generator to exercise request creation."""
            return [event async for event in model.astream(messages, temperature=0.3)]

        for model_name, expected in (
            ("claude-sonnet-5-5", NOT_GIVEN),
            ("claude-sonnet-4-6", 0.3),
        ):
            with self.subTest(model=model_name):
                with (
                    patch("chat_rag.llms.claude_client.Anthropic") as sync_client,
                    patch("chat_rag.llms.claude_client.AsyncAnthropic") as async_client,
                ):
                    sync_client.return_value.messages.create.return_value = []
                    async_client.return_value.messages.create = AsyncMock(
                        return_value=empty_stream()
                    )
                    model = load_llm("claude", model_name, api_key="test-key")
                    list(model.stream(messages, temperature=0.3))
                    asyncio.run(collect_stream(model))

                self.assertIs(
                    sync_client.return_value.messages.create.call_args.kwargs[
                        "temperature"
                    ],
                    expected,
                )
                self.assertIs(
                    async_client.return_value.messages.create.call_args.kwargs[
                        "temperature"
                    ],
                    expected,
                )


if __name__ == "__main__":
    unittest.main()
