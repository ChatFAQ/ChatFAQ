<script lang="ts">
    import { onMount } from "svelte";
    import { apiFetch } from "$lib/api-fetch";
    import { lang, translate } from "$lib/i18n";
    import { intentReferencesUrl, intentsListUrl, intentTaskUrl } from "$lib/intent-urls";

    type RecordItem = Record<string, unknown> & { id: string };
    let { suggested }: { suggested: boolean } = $props();
    let intents = $state<RecordItem[]>([]);
    let bases = $state<RecordItem[]>([]);
    let refs = $state<RecordItem[]>([]);
    let selectedBase = $state("");
    let search = $state("");
    let offset = $state(0);
    let count = $state(0);
    let loading = $state(false);
    let busy = $state(false);
    let error = $state("");
    let notice = $state("");
    let viewing = $state(false);
    let generation = 0;
    const limit = 50;

    /** Vue fetches every base for the dropdown, not just its first page. */
    async function loadBases() {
        try {
            const response = await apiFetch("/back/api/language-model/knowledge-bases/?limit=0&offset=0");
            if (!response.ok) throw new Error(`Knowledge bases unavailable (${response.status})`);
            bases = (await response.json()).results ?? [];
        } catch (reason) {
            error = String(reason);
        }
    }

    async function loadIntents() {
        const request = ++generation;
        loading = true;
        error = "";
        try {
            const response = await apiFetch(intentsListUrl(suggested, selectedBase, search, offset));
            if (!response.ok) throw new Error(`Intents unavailable (${response.status})`);
            const body = await response.json();
            if (request !== generation) return;
            intents = Array.isArray(body.results) ? body.results : [];
            count = Number(body.count) || 0;
        } catch (reason) {
            if (request === generation) error = String(reason);
        } finally {
            if (request === generation) loading = false;
        }
    }

    /** Vue uses different reference endpoints for generated and suggested intents. */
    async function viewReferences(id: string) {
        error = "";
        try {
            const response = await apiFetch(intentReferencesUrl(suggested, id));
            if (!response.ok) throw new Error(`References unavailable (${response.status})`);
            refs = (await response.json()).results ?? [];
            viewing = true;
        } catch (reason) {
            error = String(reason);
        }
    }

    /** Start only the task selected by the operator; never generate on page load. */
    async function trigger() {
        if (!selectedBase || busy) return;
        busy = true;
        error = "";
        notice = "";
        try {
            const response = await apiFetch(intentTaskUrl(suggested, selectedBase), { method: "POST" });
            if (!response.ok) throw new Error(`Unable to start intent task (${response.status})`);
            notice = translate($lang, "intentsgenerated");
        } catch (reason) {
            error = String(reason);
        } finally {
            busy = false;
        }
    }

    function changeFilters() {
        offset = 0;
        void loadIntents();
    }

    onMount(() => {
        void loadBases();
        void loadIntents();
    });
</script>

<section aria-label={translate($lang, suggested ? "suggestedintents" : "existingintents")}>
    <h2>{translate($lang, suggested ? "suggestedintents" : "existingintents")}</h2>
    <label>
        {translate($lang, "knowledgebase")}
        <select bind:value={selectedBase} onchange={changeFilters}>
            <option value="">{translate($lang, "knowledgebase")}</option>
            {#each bases as base (base.id)}
                <option value={base.id}>{String(base.name ?? base.id)}</option>
            {/each}
        </select>
    </label>
    <label>
        {translate($lang, "name")}
        <input type="search" bind:value={search} oninput={changeFilters} />
    </label>
    <button type="button" disabled={!selectedBase || busy} onclick={() => void trigger()}>
        {selectedBase
            ? translate($lang, suggested ? "suggestintents" : "generateintents")
            : translate($lang, "selectaknowledgebase")}
    </button>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if loading}<p role="status">Loading intents…</p>
    {:else if !error}
        <table>
            <thead><tr><th>{translate($lang, "intentname")}</th>
                <th>{translate($lang, suggested ? "messages" : "num_of_knowledge_items")}</th>
                {#if !suggested}<th>{translate($lang, "nameofknowledgebase")}</th>{/if}
                <th>{translate($lang, "view")}</th></tr></thead>
            <tbody>
                {#each intents as intent (intent.id)}
                    <tr><td>{String(intent.intent_name ?? "")}</td>
                        <td>{String(intent[suggested ? "num_of_messages" : "num_of_knowledge_items"] ?? "")}</td>
                        {#if !suggested}<td>{String(intent.name_of_knowledge_base ?? "")}</td>{/if}
                        <td><button type="button" onclick={() => void viewReferences(intent.id)}>
                            {translate($lang, "view")}</button></td></tr>
                {:else}
                    <tr><td colspan={suggested ? 3 : 4}>No intents found.</td></tr>
                {/each}
            </tbody>
        </table>
    {/if}
    <nav aria-label="Intent pages">
        <button type="button" disabled={offset === 0 || loading}
            onclick={() => { offset -= limit; void loadIntents(); }}>Previous</button>
        <span>{count ? `${offset + 1}–${Math.min(offset + limit, count)} / ${count}` : "0"}</span>
        <button type="button" disabled={offset + limit >= count || loading}
            onclick={() => { offset += limit; void loadIntents(); }}>Next</button>
    </nav>
</section>

{#if viewing}
    <div role="dialog" aria-modal="true" aria-label={translate($lang, suggested ? "messages" : "knowledgeitems")}>
        <button type="button" onclick={() => (viewing = false)}>{translate($lang, "close")}</button>
        <h3>{translate($lang, suggested ? "messages" : "knowledgeitems")}</h3>
        <ul>
            {#each refs as ref (ref.id)}
                <li>{suggested
                    ? JSON.stringify((ref.stack as RecordItem[] | undefined)?.[0]?.payload ?? "")
                    : `${String(ref.title ?? "")}: ${String(ref.content ?? "")}`}</li>
            {:else}
                <li>No references found.</li>
            {/each}
        </ul>
    </div>
{/if}

<style>
    section { display: grid; gap: .75rem; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: .5rem; border-bottom: 1px solid #ddd; text-align: left; }
    nav { display: flex; align-items: center; gap: 1rem; }
    [role="dialog"] { position: fixed; inset: 12% max(1rem, 15%); z-index: 20; padding: 1.5rem; overflow: auto; background: white; box-shadow: 0 0 0 100vmax #0008; }
</style>
