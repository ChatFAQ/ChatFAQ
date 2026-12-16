<script lang="ts">
    import { onMount } from "svelte";
    import { loadFeedback, saveFeedback, type ChatConnection, type UserFeedback } from "./transport";
    import { widgetText, type WidgetLanguage } from "./i18n";

    let { connection, source, target, language = "en", copyText = "", noDetails = false, onFeedbackSent = () => {} }: {
        connection: ChatConnection; source: number; target: number; language?: WidgetLanguage;
        copyText?: string; noDetails?: boolean; onFeedbackSent?: () => void;
    } = $props();
    let feedback = $state<UserFeedback | null>(null);
    let choice = $state<"positive" | "negative" | null>(null);
    let comment = $state("");
    const negativeReasons = ["reason1", "reason2", "reason3"] as const;
    let selectedReasons = $state<Array<(typeof negativeReasons)[number]>>([]);
    let pending = $state(false);
    let finalized = $state(false);
    let error = $state("");
    let copied = $state(false);

    onMount(() => {
        let disposed = false;
        void loadFeedback(connection, source).then((existing) => {
            if (disposed || !existing) return;
            feedback = existing;
            choice = existing.feedback_data.thumb_value ?? null;
            finalized = true;
        }).catch((reason) => { if (!disposed) error = String(reason); });
        return () => { disposed = true; };
    });

    /** Vue saves a normal thumb first, but finalizes a no-details thumb immediately. */
    async function submit(value: "positive" | "negative", finish = false) {
        if (pending || finalized) return;
        pending = true;
        error = "";
        try {
            feedback = await saveFeedback(connection, source, target, value, comment,
                value === "negative" ? selectedReasons.map((reason) => widgetText(language, reason)) : [],
                feedback?.id);
            choice = value;
            finalized = finish;
            onFeedbackSent();
        } catch (reason) {
            error = String(reason);
        } finally {
            pending = false;
        }
    }
</script>

<div class="feedback" aria-label={widgetText(language, "messagefeedback")}>
    <div class="controls">
        <button type="button" aria-label={widgetText(language, "positivefeedback")} aria-pressed={choice === "positive"}
            disabled={pending || finalized} onclick={() => void submit("positive", noDetails)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2 7C2 6.44772 2.44772 6 3 6H4.66667V14H3C2.44772 14 2 13.5523 2 13V7Z M4.66602 7.33333V12.6667L5.65832 13.3282C6.31539 13.7662 7.08742 14 7.87712 14H10.1246C11.5912 14 12.8427 12.9398 13.0838 11.4932L13.6112 8.3288C13.8144 7.10973 12.8743 6 11.6384 6H9.33268 M9.33268 6L9.7908 3.70944C9.90994 3.11371 9.56684 2.5225 8.9905 2.33038C8.42178 2.14081 7.80021 2.39827 7.53212 2.93447L5.33268 7.33333H4.66602" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        </button>
        <button type="button" aria-label={widgetText(language, "negativefeedback")} aria-pressed={choice === "negative"}
            disabled={pending || finalized} onclick={() => void submit("negative", noDetails)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M14 9C14 9.55228 13.5523 10 13 10H11.3333V2H13C13.5523 2 14 2.44772 14 3V9Z M11.334 8.66667V3.33333L10.3417 2.6718C9.68461 2.23375 8.91258 2 8.12288 2H5.87537C4.40885 2 3.15728 3.06024 2.91618 4.5068L2.38878 7.6712C2.18561 8.89027 3.12569 10 4.36157 10H6.66732 M6.66732 10L6.2092 12.2906C6.09006 12.8863 6.43316 13.4775 7.0095 13.6696C7.57822 13.8592 8.19979 13.6017 8.46788 13.0655L10.6673 8.66667H11.334" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        </button>
        {#if copyText}
            <button type="button" aria-label="Copy message" onclick={async () => {
                try {
                    await navigator.clipboard.writeText(copyText);
                    copied = true;
                    setTimeout(() => (copied = false), 1000);
                } catch { copied = false; }
            }}>
                {#if copied}✓{:else}
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M8.66667 14H2.66667C2.29848 14 2 13.7015 2 13.3333V4.66667C2 4.29848 2.29848 4 2.66667 4H6.39053C6.56734 4 6.73691 4.07024 6.86193 4.19526L9.13807 6.4714C9.2631 6.59643 9.33334 6.766 9.33334 6.94281V13.3333C9.33334 13.7015 9.03486 14 8.66667 14Z M6.66602 4V2.66667C6.66602 2.29848 6.96449 2 7.33268 2H11.0565C11.2334 2 11.4029 2.07024 11.5279 2.19526L13.8041 4.4714C13.9291 4.59643 13.9994 4.766 13.9994 4.94281V11.3333C13.9994 11.7015 13.7009 12 13.3327 12H9.33268" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                {/if}
            </button>
        {/if}
    </div>
    {#if choice && !finalized}
        <label><span>{widgetText(language, "additionalfeedback")}</span>
            <textarea bind:value={comment} placeholder={widgetText(language, choice === "negative" ? "whatwastheissue" : "whatdidyoulike")}></textarea>
        </label>
        {#if choice === "negative"}
            {#each negativeReasons as reason}
                <label><input type="checkbox" checked={selectedReasons.includes(reason)}
                    onchange={(event) => {
                        selectedReasons = event.currentTarget.checked
                            ? [...selectedReasons, reason]
                            : selectedReasons.filter((item) => item !== reason);
                    }} />{widgetText(language, reason)}</label>
            {/each}
        {/if}
        <button type="button" disabled={pending} onclick={() => void submit(choice!, true)}>
            {widgetText(language, "submitfeedback")}
        </button>
    {/if}
    {#if finalized}<span class="sr-only" role="status">{widgetText(language, "feedbacksent")}</span>{/if}
    {#if error}<span role="alert">{error}</span>{/if}
</div>

<style>
    /* Vue teleports its small command icons below the answer bubble. */
    .feedback { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; width: 100%; }
    .controls { display: flex; gap: 6px; align-items: center; margin: 4px 10px 0 0; }
    .controls button { display: grid; place-items: center; width: 16px; height: 20px; padding: 0; border: 0; color: var(--chatfaq-color-thumbs-and-clipboard-light, #9a8eb5); background: transparent; cursor: pointer; }
    .controls button[aria-pressed="true"], .controls button:not(:disabled):hover { color: var(--chatfaq-color-chatMessageReference-text-light, #463075); }
    .controls button:disabled { cursor: default; }
    .feedback label { display: flex; flex-direction: column; align-self: stretch; gap: 12px; }
    .feedback textarea { box-sizing: border-box; width: 100%; height: 41px; min-height: 41px; padding: 10px 0 10px 16px; border: 1px solid var(--chatfaq-color-chatInput-border-light, #9c99a4); border-radius: 4px; box-shadow: 0 4px 4px var(--chatfaq-box-shadows-color, #00000018); color: inherit; background: var(--chatfaq-color-chat-background-light, #dfdaea); resize: none; font: 600 14px/19px "ChatFAQ Open Sans", "Open Sans", sans-serif; }
    .feedback textarea::placeholder { color: var(--chatfaq-color-chatPlaceholder-text-light, #62606c); font-style: italic; }
    .feedback:has(label) { position: relative; display: block; box-sizing: border-box; width: 100%; min-height: 148px; padding: 13px 12px 16px; border-radius: 0 0 6px 6px; background: var(--chatfaq-color-chatMessageBot-background-light, #cac2da); }
    .feedback:has(label)::before { content: ""; position: absolute; top: 0; left: 15px; right: 15px; height: 1px; background: var(--chatfaq-color-separator-light, #a397bc); }
    .feedback:has(label) .controls { position: absolute; top: 14px; right: 12px; margin: 0; }
    .feedback:has(label) label > span { margin-left: 3px; line-height: 19px; }
    .feedback:has(label) > button { display: block; margin: 12px 0 0 auto; padding: 8px 16px; border: 0; border-radius: 24px; background: var(--chatfaq-color-chatMessageHuman-background-light, #463075); color: white; text-transform: uppercase; font: 600 12px/19px "ChatFAQ Open Sans", "Open Sans", sans-serif; cursor: pointer; }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); }
    :global(.candidate.dark) .feedback:has(label) { background: var(--chatfaq-color-chatMessageBot-background-dark, #4d4160); }
    :global(.candidate.dark) .feedback textarea { background: var(--chatfaq-color-chat-background-dark, #242424); }
    @media (max-width: 600px) {
        /* Vue wraps the feedback heading around the icons and grows its input on phones. */
        .feedback:has(label) { padding-top: 8px; }
        .feedback:has(label) label > span { max-width: 193px; }
        .feedback:has(label) textarea { height: 57px; min-height: 57px; }
    }
</style>
