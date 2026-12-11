<!-- Preserve the selected labeling item while switching among review panels. -->
<script lang="ts">
    import ResourceView from "$lib/components/ResourceView.svelte";
    import { lang, translate } from "$lib/i18n";
    import LabelingTool from "./LabelingTool.svelte";

    let selected = $state<{ id?: string; name?: string } | null>(null);
</script>

<h1 class="alone">{translate($lang, "labeling")}</h1>

{#if selected?.id}
    <LabelingTool
        id={selected.id}
        name={selected.name}
        onexit={() => (selected = null)}
        onselect={(next) => (selected = next)}
    />
{:else}
    <ResourceView
        readableName={translate($lang, "conversation")}
        apiUrl="/back/api/broker/conversations/"
        explanation={translate($lang, "labelingexplanation")}
        readOnly={true}
        columns={[
            { key: "fsm_defs", label: translate($lang, "fsms") },
            { key: "created_date", label: translate($lang, "created_date"), sortable: true },
            { key: "user_id", label: translate($lang, "userid") },
            { key: "num_user_msgs", label: "num_user_msgs" },
        ]}
        filters={[
            { type: "search", placeholder: "Name", field: "search" },
            {
                type: "date",
                placeholder: translate($lang, "created_date"),
                field: "created_date",
                startPlaceholder: translate($lang, "startdate"),
                endPlaceholder: translate($lang, "enddate"),
                between: translate($lang, "to"),
            },
            {
                type: "select",
                placeholder: translate($lang, "fsm_def"),
                field: "fsm_def",
                endpoint: "/back/api/fsm/definitions/",
            },
            {
                type: "select",
                placeholder: translate($lang, "reviewed"),
                field: "reviewed",
                choices: [
                    { value: "completed", label: translate($lang, "completed") },
                    { value: "pending", label: translate($lang, "pending") },
                ],
            },
            { type: "bool", placeholder: translate($lang, "withuserfeedback"), field: "user_feedback_exists" },
        ]}
        onOpen={(item) => (selected = item)}
    />
{/if}
