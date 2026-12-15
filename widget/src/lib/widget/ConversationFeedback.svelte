<script lang="ts">
    import { saveConversationFeedback, type ChatConnection } from "./transport";
    import { widgetText, type WidgetLanguage } from "./i18n";

    let { connection, conversationId, language, previewMode = false }: {
        connection: ChatConnection | undefined; conversationId: string;
        language: WidgetLanguage; previewMode?: boolean;
    } = $props();

    const tags = [
        "wrong_business_logic", "safeguard_not_respected",
        "insufficient_conversation_quality", "rag_error", "conversion_incorrect",
        "technical_robustness", "multi_turn_inconsistency",
    ] as const;
    let open = $state(false);
    let sent = $state(false);
    let pending = $state(false);
    let error = $state("");
    let chosen = $state<string[]>([]);
    let comment = $state("");

    /** A failed request must keep the selection editable for a retry. */
    async function submit() {
        if (pending || sent || !chosen.length || (!connection && !previewMode)) return;
        pending = true;
        error = "";
        try {
            if (!previewMode && connection) {
                await saveConversationFeedback(connection, conversationId, chosen, comment.trim());
            }
            sent = true;
            open = false;
        } catch (reason) {
            error = String(reason);
        } finally {
            pending = false;
        }
    }
</script>

{#if sent}
    <span role="status">{widgetText(language, "conversation_feedback_submitted")}</span>
{:else}
    <button type="button" class="conversation-feedback-toggle" disabled={!connection && !previewMode}
        onclick={() => (open = true)}>{widgetText(language, "conversation_feedback_evaluate")}</button>
{/if}
{#if open}
    <div class="feedback-backdrop">
        <dialog open aria-label={widgetText(language, "conversation_feedback_evaluate")}
            class="conversation-feedback-panel">
            <header>
                <h2>{widgetText(language, "conversation_feedback_evaluate")}</h2>
                <button type="button" aria-label={widgetText(language, "close")} onclick={() => (open = false)}>×</button>
            </header>
            <p>{widgetText(language, "conversation_feedback_desc")}</p>
            <div class="feedback-tags">
                {#each tags as tag}
                    <label title={widgetText(language, `tag_${tag}_hover`)}><input type="checkbox" checked={chosen.includes(tag)}
                        onchange={(event) => {
                            chosen = event.currentTarget.checked
                                ? [...chosen, tag] : chosen.filter((value) => value !== tag);
                        }} />{widgetText(language, `tag_${tag}` as `tag_${typeof tags[number]}`)}</label>
                {/each}
            </div>
            <textarea aria-label={widgetText(language, "conversation_feedback_comment_placeholder")}
                placeholder={widgetText(language, "conversation_feedback_comment_placeholder")}
                maxlength="1000" bind:value={comment}></textarea>
            {#if error}<p role="alert">{error}</p>{/if}
            <button type="button" disabled={!chosen.length || pending} onclick={() => void submit()}>
                {widgetText(language, "send")}
            </button>
        </dialog>
    </div>
{/if}

<style>
    .conversation-feedback-toggle { border: 0; border-radius: 20px; padding: 8px 12px; color: white; background: var(--chatfaq-color-primary-500, #463075); cursor: pointer; }
    .feedback-backdrop { position: absolute; inset: 0; z-index: 6; display: grid; place-items: center; padding: 16px; background: #020c1cba; }
    .conversation-feedback-panel { position: relative; box-sizing: border-box; width: min(460px, 100%); max-height: 90%; overflow-y: auto; margin: 0; padding: 20px; border: 0; border-radius: 12px; color: var(--chatfaq-color-chatMessageBot-text-light, #020c1c); background: var(--chatfaq-color-chat-background-light, #dfdaea); }
    .conversation-feedback-panel header { display: flex; justify-content: space-between; align-items: center; }
    .conversation-feedback-panel h2 { margin: 0; font-size: 18px; }
    .conversation-feedback-panel header button { border: 0; background: transparent; color: inherit; font-size: 24px; cursor: pointer; }
    .feedback-tags { display: grid; gap: 8px; margin: 16px 0; }
    .feedback-tags label { display: flex; align-items: center; gap: 8px; }
    .conversation-feedback-panel textarea { box-sizing: border-box; width: 100%; min-height: 72px; padding: 8px; font: inherit; }
    .conversation-feedback-panel > button { display: block; margin: 12px 0 0 auto; padding: 8px 16px; border: 0; border-radius: 20px; background: #463075; color: white; cursor: pointer; }
    .conversation-feedback-panel > button:disabled { opacity: .5; cursor: default; }
</style>
