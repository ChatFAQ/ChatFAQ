from django.apps import apps
from rest_framework import serializers

from back.apps.broker.models.message import Message, AdminReviewValue, AgentType
from back.apps.fsm.models import FSMDefinition
from back.apps.broker.models.message import Conversation


class IdSerializer(serializers.Serializer):
    id = serializers.CharField(max_length=255)


class IdsSerializer(serializers.Serializer):
    ids = serializers.ListSerializer(child=serializers.CharField(max_length=255))


class ConversationFeedbackSerializer(serializers.ModelSerializer):
    """Accept the public broker conversation ID used by widget embeds."""

    conversation_id = serializers.CharField(write_only=True)
    tags = serializers.ListField(
        child=serializers.ChoiceField(choices=[
            "wrong_business_logic", "safeguard_not_respected",
            "insufficient_conversation_quality", "rag_error", "conversion_incorrect",
            "technical_robustness", "multi_turn_inconsistency",
        ]), allow_empty=False,
    )
    comment = serializers.CharField(required=False, allow_blank=True, max_length=1000)

    class Meta:
        model = apps.get_model("broker", "ConversationFeedback")
        fields = ["id", "conversation_id", "tags", "comment", "created_date", "updated_date"]
        read_only_fields = ["id", "created_date", "updated_date"]

    def create(self, validated_data):
        """Resolve the public broker ID instead of treating it as a database PK."""
        platform_id = validated_data.pop("conversation_id")
        try:
            conversation = Conversation.objects.get(platform_conversation_id=platform_id)
        except Conversation.DoesNotExist:
            raise serializers.ValidationError({"conversation_id": "Conversation not found"})
        return self.Meta.model.objects.create(conversation=conversation, **validated_data)


class UserFeedbackSerializer(serializers.ModelSerializer):
    class Meta:
        fields = "__all__"
        model = apps.get_model("broker", "UserFeedback")


class ConsumerRoundRobinQueueSerializer(serializers.ModelSerializer):
    fsm_name = serializers.SerializerMethodField()

    def get_fsm_name(self, obj):
        from back.apps.fsm.models import FSMDefinition
        return FSMDefinition.objects.get(id=obj.rr_group_key).name

    class Meta:
        fields = "__all__"
        model = apps.get_model("broker", "ConsumerRoundRobinQueue")


class AdminReviewSerializer(serializers.ModelSerializer):
    class Meta:
        fields = "__all__"
        model = apps.get_model("broker", "AdminReview")


def _get_fsm_defs(_, obj):
    """Returns the FSM definitions name"""
    fsm_def_ids = Message.objects.filter(conversation=obj).values_list("stack__0__fsm_definition", flat=True).distinct()
    fsm_def_ids = list(filter(None, fsm_def_ids))
    defs = []
    for fsm_def_id in fsm_def_ids:
        fsm_def = FSMDefinition.objects.filter(id=fsm_def_id).first()
        if fsm_def:
            defs.append(fsm_def.name)
        else:  # If the SDK has overwritten the FSM definition, then the id will be dangling
            defs.append(None)
            # defs.append(fsm_def_id)
    return defs


class _MessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = apps.get_model("broker", "Message")
        exclude = ["status"]


class ConversationMessagesSerializer(serializers.ModelSerializer):
    msgs_chain = serializers.SerializerMethodField()
    fsm_defs = serializers.SerializerMethodField()

    class Meta:
        model = apps.get_model("broker", "Conversation")
        fields = "__all__"

    def get_msgs_chain(self, obj):
        return [_MessageSerializer(m).data for m in obj.get_msgs_chain()]

    get_fsm_defs = _get_fsm_defs


class ConversationSerializer(serializers.ModelSerializer):
    user_id = serializers.SerializerMethodField()
    fsm_defs = serializers.SerializerMethodField()
    num_user_msgs = serializers.SerializerMethodField()

    class Meta:
        model = apps.get_model("broker", "Conversation")
        fields = "__all__"

    def get_user_id(self, obj):
        for msg in Message.objects.filter(conversation=obj).order_by("created_date"):
            if msg.sender and msg.sender.get("type") == AgentType.human.value:
                return msg.sender.get("id")
            if msg.receiver and msg.receiver.get("type") == AgentType.human.value:
                return msg.receiver.get("id")

    def get_num_user_msgs(self, obj):
        return Message.objects.filter(conversation=obj, sender__type=AgentType.human.value).count()

    get_fsm_defs = _get_fsm_defs



class AdminReviewValue(serializers.Serializer):
    value = serializers.ChoiceField(
        required=True, choices=[n.value for n in AdminReviewValue], allow_null=True
    )
    knowledge_item_id = serializers.CharField(required=True, max_length=255)


class AdminReviewSerializer(serializers.ModelSerializer):
    ki_review_data = serializers.ListField(child=AdminReviewValue(), required=False, allow_null=True)

    class Meta:
        from back.apps.broker.models.message import AdminReview  # TODO: CI

        model = AdminReview
        fields = "__all__"


class StatsSerializer(serializers.Serializer):
    min_date = serializers.DateField(required=False, allow_null=True)
    max_date = serializers.DateField(required=False, allow_null=True)
    granularity = serializers.ChoiceField(
        required=False, choices=["year", "quarter", "month", "week", "day", "date", "time", "hour", "minute", "second"], default="day"
    )


class RetrieverRequestSerializer(serializers.Serializer):
    retriever_config_name = serializers.CharField(required=True, allow_blank=False, allow_null=False)
    query = serializers.CharField(required=True, allow_blank=False, allow_null=False)
    top_k = serializers.IntegerField(default=3)
