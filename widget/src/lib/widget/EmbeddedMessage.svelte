<script lang="ts">
    import { iframeStackUrl } from "./urls";

    let { source, stack, scrolling = "auto", maximized = false }: {
        source: string; stack: unknown; scrolling?: "auto" | "yes" | "no"; maximized?: boolean;
    } = $props();
    const url = $derived(iframeStackUrl(source, stack, typeof window === "undefined" ? "http://localhost" : window.location.origin));
    let iframe = $state<HTMLIFrameElement>();
    let height = $state(40);
    let width = $state<number | null>(null);
    // svelte-ignore state_referenced_locally
    let lastMaximized = maximized;

    /** A layout change invalidates the embedded page's measured height. */
    $effect(() => {
        const current = maximized;
        if (current !== lastMaximized && iframe && url) {
            iframe.contentWindow?.postMessage("heightRequest", new URL(url).origin);
        }
        lastMaximized = current;
    });

    /** Rebind sizing when a streamed stack changes the iframe's URL or origin. */
    $effect(() => {
        const currentUrl = url;
        const currentFrame = iframe;
        if (!currentUrl || !currentFrame) return;
        height = 40;
        width = null;
        const origin = new URL(currentUrl).origin;
        const listener = (event: MessageEvent) => {
            if (event.source !== currentFrame.contentWindow || event.origin !== origin) return;
            if (typeof event.data?.height === "number" && Number.isFinite(event.data.height)) {
                height = Math.min(3000, Math.max(40, event.data.height));
            }
            if (typeof event.data?.width === "number" && Number.isFinite(event.data.width)) {
                width = Math.min(3000, Math.max(40, event.data.width));
            }
        };
        window.addEventListener("message", listener);
        return () => window.removeEventListener("message", listener);
    });
</script>

{#if url}
    <iframe bind:this={iframe} src={url} title="Interactive message" {scrolling} style:height={`${height}px`}
        style:width={width ? `${width}px` : "100%"}></iframe>
{:else}
    <p>Invalid embedded message URL</p>
{/if}

<style>
    iframe { display: block; max-width: 100%; border: 0; }
</style>
