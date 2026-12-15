<script lang="ts">
    import { onMount } from "svelte";
    import { env } from "$env/dynamic/public";
    import Candidate from "$lib/widget/Candidate.svelte";

    let {
        title,
        subtitle,
        themeData = null,
    }: { title: string; subtitle: string; themeData?: Record<string, unknown> | null } = $props();
    let host: HTMLDivElement;
    let themeScope = $state("");
    let wsOrigin = $state("");

    $effect(() => {
        if (!themeData || !themeScope) return;
        // Target only this candidate; unsaved edits must not change another widget.
        const style = document.createElement("style");
        style.textContent = `.candidate-host[data-chatfaq-theme-scope="${themeScope}"] {${Object.entries(themeData)
            .filter(([name]) => /^[a-z0-9-]+$/i.test(name))
            .map(([name, value]) => {
                if (typeof value === "object" && value !== null) {
                    const modes = value as Record<string, unknown>;
                    return `--${name}-light: ${String(modes.light ?? "")}; --${name}-dark: ${String(modes.dark ?? "")};`;
                }
                return `--${name}: ${String(value ?? "")};`;
            })
            .join(" ")}}`;
        document.head.append(style);
        return () => style.remove();
    });

    onMount(() => {
        wsOrigin = env.PUBLIC_CHATFAQ_WS
            || `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}`;
        const observer = new MutationObserver(() => {
            themeScope = host.querySelector(".candidate-host[data-chatfaq-theme-scope]")
                ?.getAttribute("data-chatfaq-theme-scope") ?? "";
        });
        observer.observe(host, { childList: true, subtree: true });
        return () => observer.disconnect();
    });
</script>

<div class="widget-preview" bind:this={host}>
    {#if wsOrigin}
        <Candidate {wsOrigin} attributes={{
            previewMode: true, fitToParent: true, startWithHistoryClosed: true,
            title, subtitle, allowAttachments: true,
        }} />
    {/if}
</div>

<style>
    .widget-preview {
        position: relative;
        min-height: 12rem;
        max-width: 720px;
    }
</style>
