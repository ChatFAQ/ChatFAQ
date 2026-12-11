<script lang="ts">
    import { renderMarkdown } from "./markdown";
    import { widgetText, type WidgetLanguage } from "./i18n";

    let { content, human = false, images = [], imageLimit = 2, language = "en" }: {
        content: string; human?: boolean;
        images?: Array<{ alt: string; url: string }>; imageLimit?: number;
        language?: WidgetLanguage;
    } = $props();
    const rendered = $derived(renderMarkdown(content));
    let copied = $state(false);
    let showAllImages = $state(false);

    /** The renderer never injects handlers; copy code only on an explicit click. */
    async function handleClick(event: MouseEvent) {
        const button = (event.target as Element).closest<HTMLButtonElement>(".copy-code-button");
        if (!button) return;
        try {
            await navigator.clipboard.writeText(decodeURIComponent(button.dataset.code ?? ""));
            copied = true;
        } catch {
            copied = false;
        }
    }

    function copyAction(node: HTMLDivElement) {
        node.addEventListener("click", handleClick);
        return { destroy: () => node.removeEventListener("click", handleClick) };
    }
</script>

<div class="message-text stack" class:human class:bot={!human} use:copyAction>
    <div class="markdown-content marked-down-content">{@html rendered}</div>
    {#if images.length}
        <div class="reference-images" aria-label="Referenced images">
            {#each (showAllImages ? images : images.slice(0, imageLimit)) as image, index}
                <a href={image.url} target="_blank" rel="noopener noreferrer"
                    aria-label={`Open referenced image ${index + 1}: ${image.alt}`}>
                    <img src={image.url} alt={image.alt} loading="lazy" />
                    <span>{index + 1}</span>
                </a>
            {/each}
        </div>
        {#if images.length > imageLimit}
            <button type="button" class="image-toggle" aria-expanded={showAllImages}
                onclick={() => (showAllImages = !showAllImages)}>
                {widgetText(language, showAllImages ? "showless" : "viewmore")}
            </button>
        {/if}
    {/if}
    {#if copied}<span role="status">Code copied</span>{/if}
</div>

<style>
    .message-text { width: fit-content; max-width: 100%; padding: 9px 15px; border-radius: 6px; background: var(--chatfaq-color-chatMessageBot-background-light, #f0eef5); overflow-wrap: anywhere; line-height: 19px; }
    .message-text.human { margin-left: auto; background: var(--chatfaq-color-chatMessageHuman-background-light, #dfebfb); color: var(--chatfaq-color-chatMessageHuman-text-light, inherit); }
    .reference-images { display: flex; flex-wrap: wrap; gap: .5rem; border-top: 1px solid currentColor; padding-top: .5rem; }
    .reference-images a { position: relative; display: block; width: 5rem; height: 5rem; }
    .reference-images img { width: 100%; height: 100%; object-fit: cover; border-radius: .25rem; }
    .reference-images span { position: absolute; bottom: 0; left: 0; padding: 0 .25rem; background: #fff; color: #242424; }
    .image-toggle { margin-top: .5rem; }
    :global(.candidate.dark) .message-text { background: var(--chatfaq-color-chatMessageBot-background-dark, #383838); }
    :global(.candidate.dark) .message-text.human { background: var(--chatfaq-color-chatMessageHuman-background-dark, #445976); color: var(--chatfaq-color-chatMessageHuman-text-dark, inherit); }
    .markdown-content :global(p) { margin: 0; }
    .markdown-content :global(p + p) { margin-top: .75rem; }
    .markdown-content :global(pre) { max-width: 100%; overflow-x: auto; white-space: pre; }
    .markdown-content :global(img) { max-width: 100%; }
    .markdown-content :global(.code-header) { display: flex; justify-content: space-between; gap: .75rem; }
</style>
