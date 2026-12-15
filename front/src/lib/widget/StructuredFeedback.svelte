<script lang="ts">
    import { onMount } from "svelte";
    import { loadFeedback, saveFeedbackData, type ChatConnection } from "./transport";
    import { widgetStarLabel, widgetText, type WidgetLanguage } from "./i18n";

    let {
        connection, source, target, type, data, language = "en",
    }: {
        connection: ChatConnection;
        source: number;
        target: number;
        type: "star_rating" | "text_feedback";
        data: Record<string, unknown>;
        language?: WidgetLanguage;
    } = $props();
    let rating = $state(0);
    let comment = $state("");
    let submitted = $state(false);
    let pending = $state(false);
    let error = $state("");
    const maxStars = $derived(Math.min(10, Math.max(1, Number(data.num_stars) || 5)));

    onMount(() => {
        let disposed = false;
        void loadFeedback(connection, source).then((existing) => {
            if (disposed || !existing) return;
            rating = existing.feedback_data.star_rating ?? 0;
            comment = existing.feedback_data.feedback_comment ?? "";
            submitted = true;
        }).catch((reason) => { if (!disposed) error = String(reason); });
        return () => { disposed = true; };
    });

    /** Match the Vue feedback payload, retaining the source/target message IDs. */
    async function submit(value?: number) {
        if (pending || submitted) return;
        const text = comment.trim();
        if (type === "text_feedback" && !text) return;
        pending = true;
        error = "";
        try {
            await saveFeedbackData(connection, source, target, type === "star_rating"
                ? { star_rating: value, star_rating_max: maxStars }
                : { feedback_comment: text });
            rating = value ?? 0;
            submitted = true;
        } catch (reason) {
            error = String(reason);
        } finally {
            pending = false;
        }
    }
</script>

<div class="structured-feedback" class:stars={type === "star_rating"}>
    {#if data.hint}<p>{String(data.hint)}</p>{/if}
    {#if type === "star_rating"}
        <div class="star-row" role="group" aria-label={widgetText(language, "ratethisanswer")}>
            {#each Array(maxStars) as _, index}
                <button type="button" class:filled={index < rating}
                    aria-label={widgetStarLabel(language, index + 1, maxStars)}
                    aria-pressed={rating === index + 1} disabled={pending || submitted}
                     onclick={() => void submit(index + 1)}>★</button>
            {/each}
        </div>
        {#if data.explanation}<p>{String(data.explanation)}</p>{/if}
    {:else}
        {#if !submitted}
            <label>
                <span class="sr-only">{widgetText(language, "writtenfeedback")}</span>
                <textarea bind:value={comment} placeholder={String(data.placeholder ?? "")} disabled={pending}></textarea>
            </label>
            <button class="submit" type="button" disabled={pending || !comment.trim()} onclick={() => void submit()}>{widgetText(language, "submitfeedback")}</button>
        {/if}
    {/if}
    {#if submitted}<span class="sr-only" role="status">{widgetText(language, "feedbacksent")}</span>{/if}
    {#if error}<span role="alert">{error}</span>{/if}
</div>

<style>
    /* A feedback stack is a Vue-sized message card; only the editable control has a border. */
    .structured-feedback { display: flex; flex-direction: column; gap: 8px; width: 100%; }
    .structured-feedback p { margin: 0; line-height: 19px; }
    .star-row { display: flex; gap: 4px; margin-top: 4px; }
    .star-row button { padding: 0; border: 0; color: var(--chatfaq-star-rating-icon-color-light, #463075); background: transparent; opacity: .25; font: 24px/24px "ChatFAQ Open Sans", "Open Sans", sans-serif; cursor: pointer; }
    .star-row button:hover, .star-row button:focus-visible, .star-row button.filled { opacity: 1; }
    .star-row button:disabled { cursor: default; }
    .stars p:last-of-type { color: var(--chatfaq-color-chatMessageReferenceTitle-text-light, #4d4160); font-size: 12px; font-style: italic; line-height: 16px; }
    label { display: block; margin: 12px 0 0; }
    textarea { display: block; box-sizing: border-box; width: 100%; min-height: 102px; max-height: 200px; padding: 10px 16px; border: 1px solid var(--chatfaq-color-chatInput-border-light, #9c99a4); border-radius: 4px; box-shadow: 0 4px 4px var(--chatfaq-box-shadows-color, #00000018); color: inherit; background: var(--chatfaq-color-chat-background-light, #dfdaea); resize: vertical; font: 600 14px/19px "ChatFAQ Open Sans", "Open Sans", sans-serif; }
    textarea::placeholder { color: var(--chatfaq-color-chatPlaceholder-text-light, #62606c); font-style: italic; }
    .submit { align-self: flex-end; margin-top: 3px; padding: 8px 16px; border: 0; border-radius: 24px; color: var(--chatfaq-color-chatMessageHuman-background-light, #463075); background: transparent; text-decoration: underline; text-underline-offset: 4px; font: 700 14px/20px "ChatFAQ Open Sans", "Open Sans", sans-serif; cursor: pointer; }
    .submit:disabled { opacity: 1; }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); }
    :global(.candidate.dark) textarea { background: var(--chatfaq-color-chat-background-dark, #242424); }
    :global(.candidate.dark) .stars p:last-of-type { color: var(--chatfaq-color-chatMessageReferenceTitle-text-dark, #aaa); }
</style>
