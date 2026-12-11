<script lang="ts">
    import { safeHttpUrl } from "./urls";

    let { data }: { data: Record<string, unknown> } = $props();
    const files = $derived(Array.isArray(data.files) ? data.files
        : data.name ? [data] : []);
</script>

<div class="attachment">
    {#if data.content}<span>{String(data.content)}</span>{/if}
    <div class="attachment-list">
        {#each files as file}
            {@const name = String(file.name ?? "File")}
            {@const url = safeHttpUrl(file.url, window.location.origin)}
            <div class="attachment-file">
                <span class="file-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <path d="M9.33341 1.51306V4.26676C9.33341 4.64012 9.33341 4.82681 9.40608 4.96942C9.46999 5.09486 9.57198 5.19684 9.69742 5.26076C9.84003 5.33342 10.0267 5.33342 10.4001 5.33342H13.1538M9.33341 11.3334H5.33341M10.6667 8.66671H5.33341M13.3334 6.65886V11.4667C13.3334 12.5868 13.3334 13.1469 13.1154 13.5747C12.9237 13.951 12.6177 14.257 12.2414 14.4487C11.8136 14.6667 11.2535 14.6667 10.1334 14.6667H5.86675C4.74664 14.6667 4.18659 14.6667 3.75877 14.4487C3.38244 14.257 3.07648 13.951 2.88473 13.5747C2.66675 13.1469 2.66675 12.5868 2.66675 11.4667V4.53337C2.66675 3.41327 2.66675 2.85322 2.88473 2.42539C3.07648 2.04907 3.38244 1.74311 3.75877 1.55136C4.18659 1.33337 4.74664 1.33337 5.86675 1.33337H8.00793C8.49711 1.33337 8.7417 1.33337 8.97188 1.38863C9.17595 1.43763 9.37104 1.51844 9.54998 1.62809C9.75182 1.75178 9.92477 1.92473 10.2707 2.27063L12.3962 4.39612C12.7421 4.74202 12.915 4.91497 13.0387 5.1168C13.1484 5.29575 13.2292 5.49084 13.2782 5.69491C13.3334 5.92509 13.3334 6.16968 13.3334 6.65886Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                </span>
                <span class="file-info">
                    <span class="file-name">{name}</span>
                    <small>{name.includes(".") ? name.split(".").pop()?.toUpperCase() : ""}</small>
                </span>
                {#if url}
                    <a class="download" href={url} target="_blank" rel="noopener noreferrer"
                        aria-label={`Download ${name}`}>
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <path d="M4 14H12M8 2V11.3333M11.3334 8L8.00008 11.3333L4.66675 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                    </a>
                {/if}
            </div>
        {/each}
    </div>
</div>

<style>
    /* Mirror Vue's attachment card while leaving URL validation at the existing boundary. */
    .attachment-list { display: flex; flex-direction: column; gap: 8px; }
    .attachment-file { display: flex; align-items: center; gap: 16px; width: calc(100% + 1px); max-width: none; margin: 8px 0 7px; padding: 10px 20px 10px 10px; border: 1px solid rgba(0,25,120,.1); border-radius: 10px; background: #fff; line-height: 19px; }
    .file-icon { display: grid; flex: 0 0 40px; place-items: center; width: 40px; height: 40px; border-radius: 4px; background: var(--chatfaq-file-background-color-light, #463075); color: var(--chatfaq-file-icon-color-light, #fff); }
    .file-info { display: flex; flex: 1; flex-direction: column; min-width: 0; }
    .file-name { overflow-wrap: anywhere; font-weight: 600; line-height: 20px; }
    small { color: #8e959f; font-size: 12px; line-height: 18px; }
    .download { display: block; flex: 0 0 16px; align-self: flex-start; width: 16px; height: 16px; margin-left: auto; padding-top: 2px; color: var(--chatfaq-file-download-icon-color-light, #020c1c); }
    :global(.candidate.dark) .attachment-file { background: var(--chatfaq-color-chatMessageReference-background-dark, #34205c); color: var(--chatfaq-color-chatMessageReference-text-dark, white); }
    :global(.candidate.dark) .file-icon { background: var(--chatfaq-file-background-color-dark, #ded8eb); color: var(--chatfaq-file-icon-color-dark, #34205c); }
</style>
