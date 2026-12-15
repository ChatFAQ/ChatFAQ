<script lang="ts">
    import { onMount } from "svelte";
    import { env } from "$env/dynamic/public";
    import { registerWidgetElement } from "$lib/widget-element";
    import "chatfaq-widget/style.css";

    let {
        title,
        subtitle,
        themeData = null,
    }: { title: string; subtitle: string; themeData?: Record<string, unknown> | null } = $props();
    let host: HTMLDivElement;
    let themeScope = $state("");
    let wsOrigin = $state("");

    $effect(() => {
        if (!wsOrigin) return;
        const previewTitle = title;
        const previewSubtitle = subtitle;
        let disposed = false;
        // Mount the same packaged custom element used by real embeds, rather
        // than compiling another copy of the widget inside the Admin.
        void registerWidgetElement().then(() => {
            if (disposed) return;
            const widget = document.createElement("chatfaq-widget");
            Object.assign(widget.dataset, {
                chatfaqApi: location.origin,
                chatfaqWs: wsOrigin,
                previewMode: "true",
                fitToParent: "true",
                startWithHistoryClosed: "true",
                title: previewTitle,
                subtitle: previewSubtitle,
                allowAttachments: "true",
            });
            host.replaceChildren(widget);
        });
        return () => {
            disposed = true;
            host.replaceChildren();
        };
    });

    $effect(() => {
        if (!themeData || !themeScope) return;
        // Target only this preview; unsaved edits must not change another widget.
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

<div class="widget-preview" bind:this={host}></div>

<style>
    .widget-preview {
        position: relative;
        min-height: 12rem;
        max-width: 720px;
    }
</style>
