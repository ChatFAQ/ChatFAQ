<!-- Keep the authenticated landing page separate from resource-specific Admin views. -->
<script lang="ts">
    import { goto } from "$app/navigation";
    import { onMount } from "svelte";
    import Loader from "$lib/components/Loader.svelte";
    import { lang, translate } from "$lib/i18n";
    import { apiFetch } from "$lib/api-fetch";

    let { data } = $props();
    let llms = $state<Array<Record<string, unknown>>>([]);
    let widgets = $state<Array<Record<string, unknown>>>([]);
    let sdks = $state<Array<Record<string, unknown>>>([]);
    let retrievers = $state<Array<Record<string, unknown>>>([]);
    let names = $state<Record<string, Record<string, string>>>({});
    let deleting = $state<{ id: unknown; url: string } | null>(null);
    let ready = $state(false);
    let actionBusy = $state<Record<string, boolean>>({});
    let actionError = $state("");
    let actionNotice = $state("");

    function formatDate(value: unknown): string {
        if (typeof value !== "string" || !value) return "";
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return "";
        const pad = (part: number) => String(part).padStart(2, "0");
        return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    function label(field: string, value: unknown): string {
        if (value && typeof value === "object" && "name" in value) return String((value as { name?: unknown }).name ?? "");
        if (value === undefined || value === null || value === "") return "";
        return names[field]?.[String(value)] ?? String(value);
    }

    async function loadNames() {
        const endpoints: Record<string, string> = {
            fsm_def: "/back/api/fsm/definitions/",
            knowledge_base: "/back/api/language-model/knowledge-bases/",
        };
        const next: Record<string, Record<string, string>> = {};
        await Promise.all(
            Object.entries(endpoints).map(async ([field, endpoint]) => {
                const response = await apiFetch(`${endpoint}?limit=100&offset=0`);
                if (!response.ok) return;
                const body = await response.json();
                const map: Record<string, string> = {};
                for (const item of body.results ?? []) {
                    map[String(item.id)] = String(item.name ?? item.fsm_name ?? item.id ?? "");
                }
                next[field] = map;
            }),
        );
        names = next;
    }

    async function load() {
        try {
            const requests = [
                apiFetch("/back/api/language-model/llm-configs/?enabled=1&limit=50&offset=0"),
                apiFetch("/back/api/widget/widgets/?limit=50&offset=0"),
                apiFetch("/back/api/broker/sdks/?limit=50&offset=0"),
            ];
            if (data.useRay) requests.push(apiFetch("/back/api/language-model/retriever-configs/?enabled=1&limit=50&offset=0"));
            const [llmResponse, widgetResponse, sdkResponse, retrieverResponse] = await Promise.all(requests);
            llms = llmResponse.ok ? ((await llmResponse.json()).results ?? []) : [];
            widgets = widgetResponse.ok ? ((await widgetResponse.json()).results ?? []) : [];
            sdks = sdkResponse.ok ? ((await sdkResponse.json()).results ?? []) : [];
            retrievers = retrieverResponse?.ok ? ((await retrieverResponse.json()).results ?? []) : [];
            await loadNames();
        } finally {
            ready = true;
        }
    }

    async function toggle(item: Record<string, unknown>, apiUrl: string, input: HTMLInputElement) {
        const key = `${apiUrl}${item.id}`;
        if (actionBusy[key]) return;
        actionBusy[key] = true;
        actionError = "";
        actionNotice = "";
        try {
            const response = await apiFetch(`${key}/`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ enabled: !item.enabled }),
            });
            if (!response.ok) throw new Error(translate($lang, "failedaction"));
            const body = await response.json();
            if (apiUrl.includes("llm-configs")) llms = llms.map((llm) => (llm.id === item.id ? body : llm));
            else retrievers = retrievers.map((retriever) => (retriever.id === item.id ? body : retriever));
            input.checked = Boolean(body.enabled);
            actionNotice = translate($lang, "actionsuccess");
        } catch {
            input.checked = Boolean(item.enabled);
            actionError = translate($lang, "failedaction");
        } finally {
            actionBusy[key] = false;
        }
    }

    async function reindex(id: unknown) {
        const key = `reindex-${id}`;
        if (actionBusy[key]) return;
        actionBusy[key] = true;
        actionError = "";
        actionNotice = "";
        try {
            const response = await apiFetch(`/back/api/language-model/retriever-configs/${id}/trigger-reindex/`);
            if (!response.ok) throw new Error(translate($lang, "failedtotriggerreindex"));
            actionNotice = translate($lang, "reindextriggered");
        } catch {
            actionError = translate($lang, "failedtotriggerreindex");
        } finally {
            actionBusy[key] = false;
        }
    }

    async function confirmDelete() {
        if (!deleting || actionBusy.delete) return;
        actionBusy.delete = true;
        actionError = "";
        actionNotice = "";
        try {
            const response = await apiFetch(`${deleting.url}${deleting.id}/`, { method: "DELETE" });
            if (!response.ok) throw new Error(translate($lang, "failedaction"));
            deleting = null;
            await load();
            actionNotice = translate($lang, "actionsuccess");
        } catch {
            actionError = translate($lang, "failedaction");
        } finally {
            actionBusy.delete = false;
        }
    }

    onMount(load);
</script>

<h1>{translate($lang, "welcome", { name: data.user?.first_name ?? "" })}</h1>
{#if actionError}<p role="alert">{actionError}</p>{/if}
{#if actionNotice}<p role="status">{actionNotice}</p>{/if}

<div class="dashboard-body" class:is-pending={!ready}>
    {#if !ready}
        <Loader />
    {:else}
    <div class="text-explanation">{@html translate($lang, "dashboardexplanation")}</div>

    <h2 class="section-title">{translate($lang, "fsms")}</h2>
    <div class="cards">
        {#if sdks.length === 0}
            <p class="no-items" data-testid="no sdks">{translate($lang, "nosdks")}</p>
        {:else}
            {#each sdks as item}
                <div class="card-wrapper">
                    <article class="box-card">
                        <h3>{item.fsm_name}</h3>
                        <p class="property"><span>{translate($lang, "created_date")}:</span> {formatDate(item.created_date)}</p>
                    </article>
                </div>
            {/each}
        {/if}
    </div>

    {#if data.useRay}
        <h2 class="section-title">{translate($lang, "retrievers")}</h2>
        <div class="cards">
            {#if retrievers.length === 0}
                <p class="no-items">{translate($lang, "noretrievers")}</p>
            {:else}
                {#each retrievers as item}
                    <div class="card-wrapper">
                        <article class="box-card" data-testid={`${item.name} card`}>
                            <h3><a href="/ai_config" class="card-link">{item.name}</a></h3>
                            <p class="property switch-row">
                                <span>{translate($lang, "enabled")}:</span>
                                <label class="switch" data-testid={`enable ${item.name}`}>
                                    <input
                                        type="checkbox"
                                        checked={Boolean(item.enabled)}
                                        disabled={Boolean(actionBusy[`/back/api/language-model/retriever-configs/${item.id}`])}
                                        onchange={(event) => void toggle(item, "/back/api/language-model/retriever-configs/", event.currentTarget)}
                                    />
                                    <span class="track"></span>
                                </label>
                            </p>
                            <p class="property"><span>{translate($lang, "modelname")}:</span> {label("model_name", item.model_name)}</p>
                            <p class="property"><span>{translate($lang, "retrievertype")}:</span> {item.retriever_type ?? ""}</p>
                            <div class="commands">
                                <button
                                    type="button"
                                    class="command-delete"
                                    aria-label={translate($lang, "delete")}
                                    onclick={() => (deleting = { id: item.id, url: "/back/api/language-model/retriever-configs/" })}
                                ></button>
                                <button type="button" class="command-edit" data-testid={`edit ${item.name}`} onclick={() => goto("/ai_config")}>
                                    {translate($lang, "edit")}
                                </button>
                            </div>
                        </article>
                        <button
                            type="button"
                            class="extra-action"
                            disabled={item.index_status === "up_to_date" || Boolean(actionBusy[`reindex-${item.id}`])}
                            onclick={() => void reindex(item.id)}
                        >
                            {translate($lang, "reindex")}
                        </button>
                    </div>
                {/each}
            {/if}
        </div>
    {/if}

    <h2 class="section-title">{translate($lang, "llms")}</h2>
    <div class="cards">
        {#if llms.length === 0}
            <p class="no-items" data-testid="no llms">{translate($lang, "nollms")}</p>
        {:else}
            {#each llms as item}
                <div class="card-wrapper">
                    <article class="box-card" data-testid={`${item.name} card`}>
                        <h3><a href="/ai_config" class="card-link">{item.name}</a></h3>
                        <p class="property switch-row">
                            <span>{translate($lang, "enabled")}:</span>
                            <label class="switch" data-testid={`enable ${item.name}`}>
                                <input
                                    type="checkbox"
                                    checked={Boolean(item.enabled)}
                                    disabled={Boolean(actionBusy[`/back/api/language-model/llm-configs/${item.id}`])}
                                    onchange={(event) => void toggle(item, "/back/api/language-model/llm-configs/", event.currentTarget)}
                                />
                                <span class="track"></span>
                            </label>
                        </p>
                        <p class="property"><span>{translate($lang, "llmtype")}:</span> {item.llm_type ?? ""}</p>
                        <p class="property"><span>{translate($lang, "llmname")}:</span> {item.llm_name ?? ""}</p>
                        <div class="commands">
                            <button
                                type="button"
                                class="command-delete"
                                aria-label={translate($lang, "delete")}
                                onclick={() => (deleting = { id: item.id, url: "/back/api/language-model/llm-configs/" })}
                            ></button>
                            <button type="button" class="command-edit" data-testid={`edit ${item.name}`} onclick={() => goto("/ai_config")}>
                                {translate($lang, "edit")}
                            </button>
                        </div>
                    </article>
                </div>
            {/each}
        {/if}
    </div>

    <h2 class="section-title">{translate($lang, "widgets")}</h2>
    <div class="cards">
        {#if widgets.length === 0}
            <p class="no-items" data-testid="no widgets">{translate($lang, "nowidgets")}</p>
        {:else}
            {#each widgets as item}
                <div class="card-wrapper">
                    <article class="box-card" data-testid={`${item.name} card`}>
                        <h3><a href="/widget_config" class="card-link">{item.name}</a></h3>
                        <p class="property"><span>{translate($lang, "domain")}:</span> {item.domain ?? ""}</p>
                        <p class="property"><span>{translate($lang, "fsmdef")}:</span> {label("fsm_def", item.fsm_def)}</p>
                        <div class="commands">
                            <button
                                type="button"
                                class="command-delete"
                                aria-label={translate($lang, "delete")}
                                onclick={() => (deleting = { id: item.id, url: "/back/api/widget/widgets/" })}
                            ></button>
                            <button type="button" class="command-edit" data-testid={`edit ${item.name}`} onclick={() => goto("/widget_config")}>
                                {translate($lang, "edit")}
                            </button>
                        </div>
                    </article>
                </div>
            {/each}
        {/if}
    </div>
    {/if}
</div>

{#if deleting}
    <div class="dialog-backdrop">
        <div class="dialog" role="dialog">
            <h2>{translate($lang, "warning")}</h2>
            <p>{translate($lang, "deleteitemwarning")}</p>
            {#if actionError}<p role="alert">{actionError}</p>{/if}
            <div class="dialog-actions">
                <button type="button" disabled={Boolean(actionBusy.delete)} onclick={() => (deleting = null)}>{translate($lang, "cancel")}</button>
                <button type="button" class="confirm" disabled={Boolean(actionBusy.delete)} onclick={confirmDelete}>{translate($lang, "confirm")}</button>
            </div>
        </div>
    </div>
{/if}
