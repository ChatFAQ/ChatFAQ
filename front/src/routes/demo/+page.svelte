<script lang="ts">
    import { env } from "$env/dynamic/public";
    import { page } from "$app/state";
    import { registerWidgetElement } from "$lib/widget-element";
    import { onMount } from "svelte";

    const widgetId = page.url.searchParams.get("widget_id");
    const splitScreenIframe = page.url.searchParams.get("split_screen") === "stats"
        ? `${page.url.origin}/stats` : undefined;
    let host: HTMLDivElement;

    onMount(() => {
        if (!widgetId) return;
        let disposed = false;
        let widget: HTMLElement | undefined;

        async function mountWidget() {
            await registerWidgetElement();
            if (disposed) return;
            widget = document.createElement("chatfaq-widget");
            widget.dataset.widgetConfigId = widgetId!;
            widget.dataset.chatfaqApi = window.location.origin;
            // adapter-node proxies HTTP only. An ingress can route same-origin
            // upgrades, or a standalone Node image can use a public Django WS URL.
            widget.dataset.chatfaqWs = env.PUBLIC_CHATFAQ_WS
                || `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`;
            widget.dataset.fullScreen = "";
            if (splitScreenIframe) widget.dataset.splitScreenIframe = splitScreenIframe;
            host.append(widget);
        }

        void mountWidget();
        return () => {
            disposed = true;
            widget?.remove();
        };
    });
</script>

<svelte:head>
    <title>ActiveSeed ChatFAQ widget preview</title>
</svelte:head>

{#if widgetId}
    <div bind:this={host}></div>
{:else}
    <p>Provide a widget_id in the URL to preview a configured widget.</p>
{/if}
