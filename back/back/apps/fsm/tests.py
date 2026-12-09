"""Regression checks for the reusable, historical-model FSM upgrade helper."""

import hashlib
import json
from unittest.mock import patch

from django.apps import apps
from django.db import connection
from django.test import TestCase
from django.utils import timezone

from back.apps.broker.models import ConsumerRoundRobinQueue
from back.apps.broker.models.message import Conversation, Message
from back.apps.fsm.migration_utils import upgrade_cached_fsm_definition
from back.apps.fsm.models import CachedFSM, FSMDefinition


class CachedFSMDefinitionUpgradeTest(TestCase):
    """Keep cached sessions and their message state when a worker changes shape."""

    def setUp(self):
        """Create a small product-neutral legacy session."""
        self.old = {"states": [{"name": "Greeting"}, {"name": "OldState"}], "transitions": []}
        self.new = {"states": [{"name": "Conversation"}], "transitions": []}
        self.target = {"name": "Conversation", "events": ["handle_turn"], "initial": False}
        self.definition = FSMDefinition.objects.create(name="example_fsm", definition=self.old)
        self.conversation = Conversation.objects.create(platform_conversation_id="example-legacy")
        self.cache = CachedFSM.objects.create(
            conversation=self.conversation,
            fsm_def=self.definition,
            current_state={"name": "OldState", "events": ["old"], "initial": False},
        )
        self.progress = {"amount": 1500}
        self.message = Message.objects.create(
            conversation=self.conversation,
            sender={"type": "bot"},
            send_time=timezone.now(),
            stack=[{"state": self.progress, "payload": {"content": "Existing answer"}}],
            fsm_state="OldState",
        )

    def run_upgrade(self, *, fingerprint=None):
        """Run against the same DB alias and historical-model interface as a migration."""
        if fingerprint is None:
            fingerprint = hashlib.sha256(
                json.dumps(self.old, sort_keys=True, separators=(",", ":")).encode()
            ).hexdigest()
        with connection.schema_editor() as editor:
            upgrade_cached_fsm_definition(
                apps,
                editor,
                name="example_fsm",
                legacy_fingerprint=fingerprint,
                legacy_states=("Greeting", "OldState"),
                definition=self.new,
                cached_state=self.target,
            )

    def test_preserves_messages_and_repeating_is_safe(self):
        """Keep message payloads and row identities on both initial and repeated runs."""
        self.run_upgrade()
        self.run_upgrade()
        self.definition.refresh_from_db()
        self.cache.refresh_from_db()
        self.message.refresh_from_db()
        self.assertEqual(self.definition.definition, self.new)
        self.assertEqual(self.cache.current_state, self.target)
        self.assertEqual(self.message.fsm_state, "Conversation")
        self.assertEqual(self.message.stack[0]["state"], self.progress)
        self.assertEqual((Conversation.objects.count(), Message.objects.count()), (1, 1))

    def test_unknown_definition_refuses_without_changes(self):
        """Refuse unexpected deployed definitions instead of guessing state mapping."""
        with self.assertRaisesRegex(RuntimeError, "Unexpected example_fsm FSM definition"):
            self.run_upgrade(fingerprint="invalid")
        self.assertEqual(CachedFSM.objects.get(pk=self.cache.pk).current_state["name"], "OldState")
        self.assertEqual(Message.objects.get(pk=self.message.pk).fsm_state, "OldState")

    def test_unknown_cached_state_refuses_without_changes(self):
        """Block migration if any session uses an unrecognized old state."""
        self.cache.current_state = {"name": "DifferentState"}
        self.cache.save(update_fields=["current_state"])
        with self.assertRaisesRegex(RuntimeError, "Unexpected cached example_fsm state"):
            self.run_upgrade()
        self.assertEqual(FSMDefinition.objects.get(pk=self.definition.pk).definition, self.old)
        self.assertEqual(Message.objects.get(pk=self.message.pk).fsm_state, "OldState")

    def test_old_worker_refuses_upgrade(self):
        """Never replace a definition while an old worker still serves its RPCs."""
        ConsumerRoundRobinQueue.objects.create(
            rr_group_key=str(self.definition.pk), layer_group_name="old-worker"
        )
        with self.assertRaisesRegex(RuntimeError, "worker is still registered"):
            self.run_upgrade()

    def test_after_write_error_rolls_back(self):
        """Roll back cached and message routing when saving the definition fails."""
        with (
            patch.object(FSMDefinition, "save", side_effect=RuntimeError("write failed")),
            self.assertRaisesRegex(RuntimeError, "write failed"),
        ):
            self.run_upgrade()
        self.assertEqual(CachedFSM.objects.get(pk=self.cache.pk).current_state["name"], "OldState")
        self.assertEqual(Message.objects.get(pk=self.message.pk).fsm_state, "OldState")

    def test_many_sessions_use_set_based_updates(self):
        """Update hundreds of sessions without looping over every message in Python."""
        conversations = Conversation.objects.bulk_create(
            [Conversation(platform_conversation_id=f"example-{i}") for i in range(500)]
        )
        CachedFSM.objects.bulk_create(
            [
                CachedFSM(
                    conversation=conversation,
                    fsm_def=self.definition,
                    current_state={"name": "OldState", "events": [], "initial": False},
                )
                for conversation in conversations
            ]
        )
        Message.objects.bulk_create(
            [
                Message(
                    conversation=conversation,
                    sender={"type": "bot"},
                    send_time=timezone.now(),
                    stack=[{"state": self.progress}],
                    fsm_state="OldState",
                )
                for conversation in conversations
            ]
        )
        self.run_upgrade()
        self.assertEqual(
            CachedFSM.objects.filter(current_state__name="Conversation").count(), 501
        )
        self.assertEqual(Message.objects.filter(fsm_state="Conversation").count(), 501)

    def test_already_new_definition_with_old_cache_is_not_silently_accepted(self):
        """Catch partial manual upgrades that left cached state names incompatible."""
        self.definition.definition = self.new
        self.definition.save(update_fields=["definition"])
        with self.assertRaisesRegex(RuntimeError, "incompatible cached states"):
            self.run_upgrade()
