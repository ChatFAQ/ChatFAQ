<script lang="ts">
    import { iframeStackUrl } from "./urls";
    import { embeddedEventHandler } from "./embedded-events";

    let { source, stack, scrolling = "auto", maximized = false, dynamicHeight = false,
        messages = [], onFollowUp }: {
        source: string; stack: unknown; scrolling?: "auto" | "yes" | "no"; maximized?: boolean;
        dynamicHeight?: boolean; messages?: string[]; onFollowUp?: (messages: string[]) => void;
    } = $props();
    const url = $derived(iframeStackUrl(source, stack, typeof window === "undefined" ? "http://localhost" : window.location.origin));
    let iframe = $state<HTMLIFrameElement>();
    let height = $state(40);
    let width = $state<number | null>(null);
    // svelte-ignore state_referenced_locally
    let lastMaximized = maximized;

    /** Ask the embedded page for its dimensions only when that contract is enabled. */
    function requestHeight() {
        if (!dynamicHeight || !iframe || !url) return;
        iframe.contentWindow?.postMessage("heightRequest", new URL(url).origin);
    }

    /** A layout change invalidates the embedded page's measured height. */
    $effect(() => {
        const current = maximized;
        if (current !== lastMaximized && iframe && url) {
            requestHeight();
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
        const listener = embeddedEventHandler(
            currentFrame.contentWindow!, origin, dynamicHeight,
            Array.isArray(messages) ? messages.filter((value): value is string => typeof value === "string" && !!value.trim()) : [],
            (nextHeight, nextWidth) => {
                if (nextHeight !== undefined) height = Math.min(3000, Math.max(40, nextHeight));
                if (nextWidth !== undefined) width = Math.min(3000, Math.max(40, nextWidth));
            },
            (followUps) => onFollowUp?.(followUps),
        );
        window.addEventListener("message", listener);
        return () => window.removeEventListener("message", listener);
    });
</script>

{#if url}
    <iframe bind:this={iframe} src={url} title="Interactive message" {scrolling} style:height={`${height}px`}
        style:width={width ? `${width}px` : "100%"} onload={requestHeight}></iframe>
{:else}
    <p>Invalid embedded message URL</p>
{/if}

<style>
    iframe { display: block; max-width: 100%; border: 0; }
</style>
