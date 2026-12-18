"""Reusable, guarded data upgrade for a named ChatFAQ FSM definition.

Keep this helper compatible with historical Django model states: product
migrations supply their own immutable definitions and state mapping, while
this code performs the database-only operation without importing live models.
"""

import hashlib
import json

from django.db import transaction


def upgrade_cached_fsm_definition(
    apps,
    schema_editor,
    *,
    name,
    legacy_fingerprint,
    legacy_states,
    definition,
    cached_state,
):
    """Upgrade one verified definition without discarding session progress.

    The calling migration is responsible for matching its actual worker's
    definition and choosing a safe state mapping. Conversation rows and
    message payloads are never altered; only FSM routing metadata changes.
    Unexpected data or a connected old worker aborts the transaction.
    """
    alias = schema_editor.connection.alias
    fsm_model = apps.get_model("fsm", "FSMDefinition")
    cache_model = apps.get_model("fsm", "CachedFSM")
    message_model = apps.get_model("broker", "Message")
    worker_model = apps.get_model("broker", "ConsumerRoundRobinQueue")

    with transaction.atomic(using=alias):
        fsm = (
            fsm_model.objects.using(alias)
            .select_for_update()
            .filter(name=name)
            .first()
        )
        if fsm is None:
            return

        cached = cache_model.objects.using(alias).filter(fsm_def_id=fsm.pk)
        if fsm.definition == definition:
            if cached.exclude(current_state__name=cached_state["name"]).exists():
                raise RuntimeError(f"New {name} definition has incompatible cached states")
            return

        fingerprint = hashlib.sha256(
            json.dumps(fsm.definition, sort_keys=True, separators=(",", ":")).encode()
        ).hexdigest()
        if fingerprint != legacy_fingerprint:
            raise RuntimeError(f"Unexpected {name} FSM definition; refusing automatic migration")
        if worker_model.objects.using(alias).filter(rr_group_key=str(fsm.pk)).exists():
            raise RuntimeError(f"Old {name} FSM worker is still registered; refusing migration")
        if cached.exclude(current_state__name__in=legacy_states).exists():
            raise RuntimeError(f"Unexpected cached {name} state; refusing migration")

        message_model.objects.using(alias).filter(
            conversation_id__in=cached.values("conversation_id"),
            fsm_state__in=legacy_states,
        ).update(fsm_state=cached_state["name"])
        cached.update(current_state=cached_state)
        fsm.definition = definition
        fsm.save(update_fields=["definition"], using=alias)
