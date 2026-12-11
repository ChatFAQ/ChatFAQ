<!-- Group AI configuration tabs while reusing the shared backend resource editor. -->
<script lang="ts">
    import ResourceView from "$lib/components/ResourceView.svelte";
    import { lang, translate } from "$lib/i18n";
    import { apiFetch } from "$lib/api-fetch";

    let { data } = $props();
    let tab = $state("llm");
    let reindexing = $state<Record<string, boolean>>({});
    let reindexError = $state("");
    let reindexNotice = $state("");

    async function reindex(id: string) {
        if (reindexing[id]) return;
        reindexing[id] = true;
        reindexError = "";
        reindexNotice = "";
        try {
            const response = await apiFetch(`/back/api/language-model/retriever-configs/${id}/trigger-reindex/`);
            if (!response.ok) throw new Error("Reindex failed");
            reindexNotice = translate($lang, "reindextriggered");
        } catch {
            reindexError = translate($lang, "failedtotriggerreindex");
        } finally {
            reindexing[id] = false;
        }
    }
</script>

<h1>{translate($lang, "aiconfiguration")}</h1>
{#if reindexError}<p role="alert">{reindexError}</p>{/if}
{#if reindexNotice}<p role="status">{reindexNotice}</p>{/if}
<div role="tablist">
    <button type="button" role="tab" aria-selected={tab === "llm"} onclick={() => (tab = "llm")}>
        {translate($lang, "llm")}
    </button>
    {#if data.useRay}
        <button type="button" role="tab" aria-selected={tab === "retriever"} onclick={() => (tab = "retriever")}>
            {translate($lang, "retriever")}
        </button>
    {/if}
    <button type="button" role="tab" aria-selected={tab === "prompt"} onclick={() => (tab = "prompt")}>
        {translate($lang, "prompt")}
    </button>
    <button type="button" role="tab" aria-selected={tab === "generation"} onclick={() => (tab = "generation")}>
        {translate($lang, "generation")}
    </button>
</div>

{#if tab === "llm"}
    <ResourceView
        readableName={translate($lang, "llm")}
        apiUrl="/back/api/language-model/llm-configs/"
        cardProps={{
            llm_type: translate($lang, "llmtype"),
            llm_name: translate($lang, "llmname"),
            base_url: translate($lang, "baseurl"),
            model_max_length: translate($lang, "modelMaxLength"),
            enabled: translate($lang, "enabled"),
            num_replicas: translate($lang, "numreplicas"),
        }}
        columns={[
            { key: "name", label: translate($lang, "name"), sortable: true },
            { key: "llm_type", label: translate($lang, "llmtype") },
            { key: "llm_name", label: translate($lang, "llmname") },
            { key: "enabled", label: translate($lang, "enabled") },
            { key: "updated_date", label: translate($lang, "updateddate"), sortable: true },
        ]}
        secretFields={["api_key"]}
    />
{:else if tab === "retriever"}
    <ResourceView
        readableName={translate($lang, "retriever")}
        apiUrl="/back/api/language-model/retriever-configs/"
        cardProps={{
            model_name: translate($lang, "modelname"),
            retriever_type: translate($lang, "retrievertype"),
            knowledge_base: translate($lang, "knowledgebase"),
            batch_size: translate($lang, "batchsize"),
            device: translate($lang, "device"),
            enabled: translate($lang, "enabled"),
            num_replicas: translate($lang, "numreplicas"),
        }}
        columns={[
            { key: "name", label: translate($lang, "name"), sortable: true },
            { key: "model_name", label: translate($lang, "modelname") },
            { key: "knowledge_base", label: translate($lang, "knowledgebase") },
            { key: "retriever_type", label: translate($lang, "retrievertype") },
            { key: "device", label: translate($lang, "device") },
            { key: "enabled", label: translate($lang, "enabled") },
            { key: "updated_date", label: translate($lang, "updateddate"), sortable: true },
        ]}
        extraAction={{
            label: translate($lang, "reindex"),
            disabled: (item) => item.index_status === "up_to_date" || Boolean(reindexing[String(item.id)]),
            run: (item) => void reindex(String(item.id)),
        }}
    />
{:else if tab === "prompt"}
    <ResourceView
        readableName={translate($lang, "prompt")}
        apiUrl="/back/api/language-model/prompt-configs/"
        cardProps={{}}
        columns={[
            { key: "name", label: translate($lang, "name"), sortable: true },
            { key: "updated_date", label: translate($lang, "updateddate"), sortable: true },
        ]}
    />
{:else}
    <ResourceView
        readableName={translate($lang, "generation")}
        apiUrl="/back/api/language-model/generation-configs/"
        cardProps={{
            temperature: translate($lang, "temperature"),
            max_tokens: translate($lang, "maxtokens"),
            seed: translate($lang, "seed"),
        }}
        columns={[
            { key: "name", label: translate($lang, "name"), sortable: true },
            { key: "temperature", label: translate($lang, "temperature") },
            { key: "max_tokens", label: translate($lang, "maxtokens") },
            { key: "seed", label: translate($lang, "seed") },
            { key: "updated_date", label: translate($lang, "updateddate"), sortable: true },
        ]}
    />
{/if}
