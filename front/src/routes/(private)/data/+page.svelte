<!-- Keep knowledge, data sources, and intents in one route without mixing their drafts. -->
<script lang="ts">
    import ResourceView from "$lib/components/ResourceView.svelte";
    import IntentsView from "$lib/components/IntentsView.svelte";
    import DataSources from "$lib/components/DataSources.svelte";
    import SourceDrafts from "$lib/components/SourceDrafts.svelte";
    import { lang, translate } from "$lib/i18n";
    import type { SourceDraft } from "$lib/data-source-form";

    let itemsKnowledgeBase = $state<string | null>(null);
    let tab = $state("knowledge-base");
    let sourceBase = $state<{ id: string; name: string } | null>(null);
    let stagedSources = $state<SourceDraft[]>([]);

    const nameFilter = [{ type: "search" as const, placeholder: "Name", field: "search" }];
    let { data } = $props();
</script>

{#snippet createSources()}
    <SourceDrafts bind:drafts={stagedSources} useRay={data.useRay} />
{/snippet}

<h1>{translate($lang, "data")}</h1>
<div role="tablist">
    <button type="button" role="tab" aria-selected={tab === "knowledge-base"} onclick={() => (tab = "knowledge-base")}>
        {translate($lang, "knowledgebase")}
    </button>
    <button type="button" role="tab" aria-selected={tab === "knowledge-item"} onclick={() => (tab = "knowledge-item")}>
        {translate($lang, "knowledgeitem")}
    </button>
    {#if data.useRay}
        <button type="button" role="tab" aria-selected={tab === "existing_intents"} onclick={() => (tab = "existing_intents")}>
            {translate($lang, "existingintents")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "suggested_intents"} onclick={() => (tab = "suggested_intents")}>
            {translate($lang, "suggestedintents")}
        </button>
    {/if}
</div>

{#if sourceBase}
    <DataSources baseId={sourceBase.id} baseName={sourceBase.name} useRay={data.useRay}
        bind:staged={stagedSources}
        onexit={() => { sourceBase = null; stagedSources = []; }} />
{:else if tab === "knowledge-base"}
    <ResourceView
        readableName={translate($lang, "knowledgebase")}
        apiUrl="/back/api/language-model/knowledge-bases/"
        explanation={translate($lang, "knowledgebaseexplanation")}
        cardProps={{
            lang: translate($lang, "lang"),
            num_of_data_sources: translate($lang, "datasources"),
            num_of_knowledge_items: translate($lang, "knowledgeitems"),
        }}
        columns={[
            { key: "name", label: translate($lang, "name") },
            { key: "lang", label: translate($lang, "lang") },
            { key: "num_of_data_sources", label: translate($lang, "datasources") },
            { key: "num_of_knowledge_items", label: translate($lang, "knowledgeitems") },
        ]}
        excludeFields={["num_of_data_sources", "num_of_knowledge_items"]}
        createExtra={createSources}
        onCancelWrite={() => (stagedSources = [])}
        filters={nameFilter}
        itemActionLabel={translate($lang, "viewknowledgeitems")}
        itemActionTestId={(item) => `view knowledge items ${item.name}`}
        onItemAction={(item) => {
            itemsKnowledgeBase = String(item.id);
            tab = "knowledge-item";
        }}
        extraAction={{
            label: translate($lang, "datasources"),
            run: (item) => {
                stagedSources = [];
                sourceBase = { id: String(item.id), name: String(item.name ?? item.id) };
            },
        }}
        onCreated={(item) => (sourceBase = { id: String(item.id), name: String(item.name ?? item.id) })}
    />
{:else if tab === "knowledge-item"}
    <ResourceView
        readableName={translate($lang, "knowledgeitem")}
        apiUrl="/back/api/language-model/knowledge-items/"
        explanation={translate($lang, "knowledgeitemexplanation")}
        columns={[
            { key: "title", label: translate($lang, "title") },
            { key: "created_date", label: translate($lang, "created_date") },
            { key: "knowledge_base", label: translate($lang, "knowledgebase") },
        ]}
        filters={[
            {
                type: "select",
                placeholder: translate($lang, "knowledgebase"),
                field: "knowledge_base__id",
                endpoint: "/back/api/language-model/knowledge-bases/",
            },
            {
                type: "date",
                placeholder: translate($lang, "created_date"),
                field: "created_date",
                startPlaceholder: translate($lang, "startdate"),
                endPlaceholder: translate($lang, "enddate"),
                between: translate($lang, "to"),
            },
            ...nameFilter,
        ]}
        query={itemsKnowledgeBase ? { knowledge_base__id: itemsKnowledgeBase } : {}}
    />
{:else if data.useRay}
    <IntentsView suggested={tab === "suggested_intents"} />
{/if}
