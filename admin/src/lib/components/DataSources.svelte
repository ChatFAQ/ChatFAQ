<script lang="ts">
    import { onMount } from "svelte";
    import { apiFetch } from "$lib/api-fetch";
    import { lang, translate } from "$lib/i18n";
    import { sourceDefaults, sourceForm, type SourceDraft, type SourceFields, type SourceKind } from "$lib/data-source-form";

    type Source = Partial<SourceFields> & {
        id: string | number; original_pdf?: string; original_csv?: string;
    };
    let { baseId, baseName, useRay, onexit, staged = $bindable([]) }: {
        baseId: string; baseName: string; useRay: boolean; onexit: () => void; staged?: SourceDraft[];
    } = $props();
    let sources = $state<Source[]>([]);
    let editingId = $state<string | null>(null);
    let kind = $state<SourceKind>("pdf");
    let fields = $state<SourceFields>(sourceDefaults());
    let file = $state<File | null>(null);
    let fileInput = $state<HTMLInputElement>();
    let error = $state("");
    let fieldErrors = $state<Record<string, string>>({});
    let saving = $state(false);
    let loading = $state(true);
    let deleting = $state<Source | null>(null);
    let showForm = $state(false);
    let editingDraftId = $state<string | null>(null);
    const apiUrl = "/back/api/language-model/data-sources/";

    /** A zero limit is the existing Vue contract for fetching all sources of one KB. */
    async function load() {
        loading = true;
        error = "";
        try {
            const params = new URLSearchParams({ limit: "0", offset: "0", knowledge_base__id: baseId });
            const response = await apiFetch(`${apiUrl}?${params}`);
            if (!response.ok) throw new Error(`Data sources unavailable (${response.status})`);
            sources = (await response.json()).results ?? [];
        } catch (reason) {
            error = String(reason);
        } finally {
            loading = false;
        }
    }

    function sourceKind(source: Source): SourceKind {
        if (source.original_pdf) return "pdf";
        if (source.original_csv) return "csv";
        if (source.original_url) return "url";
        return "parser";
    }

    function label(source: Source): string {
        const value = source.original_pdf || source.original_csv || source.original_url || source.parser;
        return String(value || `Data source ${source.id}`).split("?")[0].split("/").at(-1) || `Data source ${source.id}`;
    }

    function startAdd() {
        editingId = null;
        editingDraftId = null;
        fields = sourceDefaults();
        file = null;
        kind = "pdf";
        error = "";
        fieldErrors = {};
        showForm = true;
    }

    function startEdit(source: Source) {
        editingId = String(source.id);
        editingDraftId = null;
        kind = sourceKind(source);
        fields = { ...sourceDefaults(), ...Object.fromEntries(
            Object.keys(sourceDefaults()).filter((key) => source[key as keyof Source] != null)
                .map((key) => [key, source[key as keyof Source]]),
        ) } as SourceFields;
        file = null;
        error = "";
        fieldErrors = {};
        showForm = true;
    }

    function editDraft(draft: SourceDraft) {
        editingId = null;
        editingDraftId = draft.id;
        kind = draft.kind;
        fields = { ...draft.fields };
        file = draft.file;
        error = "";
        fieldErrors = {};
        showForm = true;
    }

    /** A KB exists before these uploads. Keep the failed draft for editing/retry. */
    async function submitStaged() {
        if (saving || (showForm && editingDraftId) || !staged.length) return;
        saving = true;
        error = "";
        try {
            while (staged.length) {
                const draft = staged[0];
                const response = await apiFetch(apiUrl, {
                    method: "POST",
                    body: sourceForm(baseId, draft.kind, draft.fields, draft.file),
                });
                if (!response.ok) {
                    const detail = await response.json().catch(() => null);
                    if (detail && typeof detail === "object" && !Array.isArray(detail)) {
                        fieldErrors = Object.fromEntries(Object.entries(detail).map(([field, messages]) =>
                            [field, Array.isArray(messages) ? messages.map(String).join(" ") : String(messages)]));
                    }
                    throw new Error(`Data source not saved (${response.status})`);
                }
                staged = staged.slice(1);
                await load();
            }
        } catch (reason) {
            error = String(reason);
        } finally {
            saving = false;
        }
    }

    /** PATCH preserves an existing uploaded file when the operator chooses no replacement. */
    async function save() {
        const upload = file ?? fileInput?.files?.[0] ?? null;
        if (saving || (kind === "url" && !fields.original_url.trim())
            || (!editingId && (kind === "pdf" || kind === "csv") && !upload)
            || (kind === "parser" && !fields.parser.trim())) return;
        saving = true;
        error = "";
        fieldErrors = {};
        try {
            const response = await apiFetch(editingId ? `${apiUrl}${editingId}/` : apiUrl, {
                method: editingId ? "PATCH" : "POST",
                body: sourceForm(baseId, kind, fields, upload),
            });
            if (!response.ok) {
                const detail = await response.json().catch(() => null);
                if (detail && typeof detail === "object" && !Array.isArray(detail)) {
                    fieldErrors = Object.fromEntries(Object.entries(detail).map(([field, messages]) =>
                        [field, Array.isArray(messages) ? messages.map(String).join(" ") : String(messages)]));
                }
                throw new Error(`Data source not saved (${response.status})`);
            }
            showForm = false;
            if (editingDraftId) {
                staged = staged.filter((draft) => draft.id !== editingDraftId);
                editingDraftId = null;
            }
            await load();
        } catch (reason) {
            error = String(reason);
        } finally {
            saving = false;
        }
    }

    async function confirmDelete() {
        if (!deleting || saving) return;
        saving = true;
        error = "";
        try {
            const response = await apiFetch(`${apiUrl}${deleting.id}/`, { method: "DELETE" });
            if (!response.ok) throw new Error(`Data source not deleted (${response.status})`);
            deleting = null;
            await load();
        } catch (reason) {
            error = String(reason);
        } finally {
            saving = false;
        }
    }

    onMount(() => { void load().then(() => submitStaged()); });
</script>

<section aria-label={`Data sources for ${baseName}`}>
    <button type="button" disabled={saving} onclick={() => {
        if (!staged.length || confirm("Discard unsaved data sources?")) onexit();
    }}>‹ {translate($lang, "back")}</button>
    <h2>{translate($lang, "datasources")} — {baseName}</h2>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if staged.length}
        <div class="staged" aria-label="Pending data sources">
            <p>{staged.length} data source(s) not saved yet.</p>
            <ul>
                {#each staged as draft (draft.id)}
                    <li>
                        <span>{draft.file?.name || draft.fields.original_url || draft.fields.parser || draft.kind}</span>
                        <button type="button" disabled={saving} onclick={() => editDraft(draft)}>Edit</button>
                    </li>
                {/each}
            </ul>
            {#if Object.keys(fieldErrors).length}
                {#each Object.entries(fieldErrors) as [field, detail]}
                    <p role="alert">{field}: {detail}</p>
                {/each}
            {/if}
            <button type="button" disabled={saving || Boolean(showForm && editingDraftId)}
                onclick={() => void submitStaged()}>Retry pending sources</button>
        </div>
    {/if}
    {#if loading}<p role="status">Loading data sources…</p>
    {:else}
        <ul>
            {#each sources as source (source.id)}
                <li>
                    <span>{label(source)}</span>
                    <button type="button" onclick={() => startEdit(source)}>Edit</button>
                    <button type="button" onclick={() => (deleting = source)}>{translate($lang, "delete")}</button>
                </li>
            {:else}
                <li>No data sources yet.</li>
            {/each}
        </ul>
        <button type="button" onclick={startAdd}>{translate($lang, "addnewdatasource")}</button>
    {/if}
    {#if showForm}
        <form onsubmit={(event) => { event.preventDefault(); void save(); }}>
            <h3>{editingId ? "Edit data source" : translate($lang, "newdatasource")}</h3>
            {#if !editingId}
                <label>Source type
                    <select bind:value={kind}>
                        <option value="pdf">PDF</option>
                        <option value="csv">CSV</option>
                        {#if useRay}<option value="url">URL</option>{/if}
                        <option value="parser">Parser</option>
                    </select>
                </label>
            {/if}
            {#if kind === "pdf" || kind === "csv"}
                <label>{kind === "pdf" ? "PDF" : "CSV"}
                    <input type="file" accept={kind === "pdf" ? ".pdf,application/pdf" : ".csv,text/csv"}
                        required={!editingId} bind:this={fileInput}
                        onchange={(event) => (file = event.currentTarget.files?.[0] ?? null)} />
                    {#if fieldErrors[kind === "pdf" ? "original_pdf" : "original_csv"]}
                        <span role="alert">{fieldErrors[kind === "pdf" ? "original_pdf" : "original_csv"]}</span>
                    {/if}
                </label>
                {#if editingId}<p>Choose a file only to replace the existing upload.</p>{/if}
            {:else if kind === "url"}
                <label>URL <input type="url" required bind:value={fields.original_url} />
                    {#if fieldErrors.original_url}<span role="alert">{fieldErrors.original_url}</span>{/if}
                </label>
            {/if}
            <label>Parser <input bind:value={fields.parser} required={kind === "parser"} />
                {#if fieldErrors.parser}<span role="alert">{fieldErrors.parser}</span>{/if}
            </label>
            {#if kind === "csv"}
                <label><input type="checkbox" bind:checked={fields.csv_header} /> CSV header</label>
                {#each ["title_index_col", "content_index_col", "url_index_col", "section_index_col", "role_index_col", "page_number_index_col"] as key}
                    <label>{translate($lang, key)}
                        <input type="number" min="0" required
                            value={fields[key as keyof SourceFields]}
                            oninput={(event) => (fields = { ...fields, [key]: Number(event.currentTarget.value) })} />
                        {#if fieldErrors[key]}<span role="alert">{fieldErrors[key]}</span>{/if}
                    </label>
                {/each}
            {/if}
            {#if kind === "pdf"}
                <label>Strategy <select bind:value={fields.strategy}>
                    <option value="no_parsing">No parsing</option><option value="auto">Auto</option>
                    <option value="fast">Fast</option><option value="ocr_only">OCR only</option>
                    <option value="hi_res">High resolution</option>
                </select></label>
            {/if}
            {#if kind === "url"}
                <label><input type="checkbox" bind:checked={fields.recursive} /> Recursive</label>
            {/if}
            {#if kind === "pdf" || kind === "url"}
                <label>Splitter <select bind:value={fields.splitter}>
                    <option value="sentences">Sentences</option><option value="words">Words</option>
                    <option value="tokens">Tokens</option>
                </select></label>
                <label>Chunk size <input type="number" min="1" required bind:value={fields.chunk_size} /></label>
                <label>Chunk overlap <input type="number" min="0" required bind:value={fields.chunk_overlap} /></label>
            {/if}
            <button type="submit" disabled={saving}>{translate($lang, "save")}</button>
            <button type="button" disabled={saving} onclick={() => (showForm = false)}>{translate($lang, "cancel")}</button>
        </form>
    {/if}
</section>

{#if deleting}
    <div role="dialog" aria-modal="true" aria-label="Delete data source" class="dialog-backdrop">
        <div class="dialog">
            <h3>{translate($lang, "warning")}</h3>
            <p>{translate($lang, "deleteitemwarning")}: {label(deleting)}</p>
            <button type="button" disabled={saving} onclick={() => (deleting = null)}>{translate($lang, "cancel")}</button>
            <button type="button" disabled={saving} onclick={() => void confirmDelete()}>{translate($lang, "confirm")}</button>
        </div>
    </div>
{/if}

<style>
    section { display: grid; gap: .75rem; }
    ul { padding: 0; list-style: none; }
    li { display: flex; align-items: center; gap: .75rem; padding: .5rem; border-bottom: 1px solid #ddd; }
    li span { flex: 1; overflow-wrap: anywhere; }
    form { display: grid; gap: .8rem; max-width: 650px; }
    form label { display: grid; gap: .2rem; }
    .dialog-backdrop { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; background: #0008; }
    .dialog { padding: 2rem; background: white; }
</style>
