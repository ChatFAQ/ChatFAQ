<!-- Hold unsaved source drafts outside the server-backed resource list. -->
<script lang="ts">
    import { lang, translate } from "$lib/i18n";
    import { sourceDefaults, type SourceDraft } from "$lib/data-source-form";

    let { drafts = $bindable(), useRay }: { drafts: SourceDraft[]; useRay: boolean } = $props();

    function add() {
        drafts = [...drafts, { id: crypto.randomUUID(), kind: "pdf", fields: sourceDefaults(), file: null }];
    }

    function remove(id: string) {
        drafts = drafts.filter((draft) => draft.id !== id);
    }
</script>

<section class="source-drafts" aria-label={translate($lang, "datasources")}>
    <h2>{translate($lang, "datasources")}</h2>
    {#each drafts as draft (draft.id)}
        <fieldset>
            <legend>{translate($lang, "newdatasource")}</legend>
            <button type="button" aria-label={`${translate($lang, "delete")} ${translate($lang, "newdatasource")}`}
                onclick={() => remove(draft.id)}>{translate($lang, "delete")}</button>
            <label>Source type
                <select bind:value={draft.kind}>
                    <option value="pdf">PDF</option>
                    <option value="csv">CSV</option>
                    {#if useRay}<option value="url">URL</option>{/if}
                    <option value="parser">Parser</option>
                </select>
            </label>
            {#if draft.kind === "pdf" || draft.kind === "csv"}
                <label>{draft.kind === "pdf" ? "PDF" : "CSV"}
                    <input type="file" required
                        accept={draft.kind === "pdf" ? ".pdf,application/pdf" : ".csv,text/csv"}
                        onchange={(event) => (draft.file = event.currentTarget.files?.[0] ?? null)} />
                </label>
            {:else if draft.kind === "url"}
                <label>URL <input type="url" required bind:value={draft.fields.original_url} /></label>
            {/if}
            <label>Parser <input required={draft.kind === "parser"} bind:value={draft.fields.parser} /></label>
            {#if draft.kind === "csv"}
                <label><input type="checkbox" bind:checked={draft.fields.csv_header} /> CSV header</label>
                {#each ["title_index_col", "content_index_col", "url_index_col", "section_index_col", "role_index_col", "page_number_index_col"] as key}
                    <label>{translate($lang, key)}
                        <input type="number" min="0" required
                            value={draft.fields[key as keyof typeof draft.fields]}
                            oninput={(event) => (draft.fields = { ...draft.fields, [key]: Number(event.currentTarget.value) })} />
                    </label>
                {/each}
            {/if}
            {#if draft.kind === "pdf"}
                <label>Strategy <select bind:value={draft.fields.strategy}>
                    <option value="no_parsing">No parsing</option><option value="auto">Auto</option>
                    <option value="fast">Fast</option><option value="ocr_only">OCR only</option>
                    <option value="hi_res">High resolution</option>
                </select></label>
            {/if}
            {#if draft.kind === "url"}
                <label><input type="checkbox" bind:checked={draft.fields.recursive} /> Recursive</label>
            {/if}
            {#if draft.kind === "pdf" || draft.kind === "url"}
                <label>Splitter <select bind:value={draft.fields.splitter}>
                    <option value="sentences">Sentences</option><option value="words">Words</option>
                    <option value="tokens">Tokens</option>
                </select></label>
                <label>Chunk size <input type="number" min="1" required bind:value={draft.fields.chunk_size} /></label>
                <label>Chunk overlap <input type="number" min="0" required bind:value={draft.fields.chunk_overlap} /></label>
            {/if}
        </fieldset>
    {/each}
    <button type="button" onclick={add}>{translate($lang, "addnewdatasource")}</button>
</section>

<style>
    .source-drafts { display: grid; gap: .75rem; }
    fieldset { display: grid; gap: .65rem; border: 1px solid #dfdaea; border-radius: 8px; }
    fieldset > button { justify-self: end; }
    label { display: grid; gap: .2rem; }
</style>
