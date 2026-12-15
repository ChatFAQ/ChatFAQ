<!-- Separate user-feedback review from message labeling and knowledge review. -->
<script lang="ts">
    import { lang, translate } from "$lib/i18n";
    import { apiFetch } from "$lib/api-fetch";

    interface Feedback {
        id: string;
        feedback_data?: {
            thumb_value?: string;
            star_rating?: number;
            star_rating_max?: number;
            feedback_comment?: string;
            feedback_selection?: string[];
            feedback_comment_selection?: string[];
        };
    }

    let { messageId }: { messageId: string } = $props();
    let rows = $state<Feedback[]>([]);
    let loading = $state(true);
    let error = $state("");
    let loadGeneration = 0;

    async function load() {
        const generation = ++loadGeneration;
        const requested = messageId;
        rows = [];
        loading = true;
        error = "";
        try {
            const response = await apiFetch(`/back/api/broker/user-feedback/?message_target=${encodeURIComponent(requested)}`);
            if (!response.ok) throw new Error(`Feedback unavailable (${response.status})`);
            const result = await response.json();
            if (generation === loadGeneration) rows = result.results ?? [];
        } catch {
            if (generation === loadGeneration) error = translate($lang, "failedaction");
        } finally {
            if (generation === loadGeneration) loading = false;
        }
    }

    $effect(() => {
        void load();
        return () => { loadGeneration += 1; };
    });
</script>

{#if loading}
    <p role="status">Loading feedback…</p>
{:else if error}
    <p role="alert">{error}</p>
{:else if rows.length === 0}
    <p class="empty">{translate($lang, "nofeedbackyet")}</p>
{:else}
    {#each rows as row}
        {@const reasons = row.feedback_data?.feedback_comment_selection ?? row.feedback_data?.feedback_selection}
        <div class="row">
            {#if row.feedback_data?.thumb_value === "positive"}
                <img src="/icons/thumb-up.svg" alt="" />
            {:else if row.feedback_data?.thumb_value === "negative"}
                <img src="/icons/thumb-down.svg" alt="" />
            {/if}
            {#if row.feedback_data?.star_rating}
                <span>{"★".repeat(row.feedback_data.star_rating)} {row.feedback_data.star_rating}/{row.feedback_data.star_rating_max}</span>
            {/if}
            {#if row.feedback_data?.feedback_comment}
                <p>{translate($lang, "comment:")} {row.feedback_data.feedback_comment}</p>
            {/if}
            {#if reasons?.length}
                <p>{translate($lang, ". selections:")} {reasons.join(", ")}</p>
            {/if}
        </div>
    {/each}
{/if}

<style>
    .empty,
    p {
        color: #545a64;
        font-style: italic;
        font-size: 14px;
    }

    .row {
        display: flex;
        gap: 12px;
        align-items: center;
        margin-bottom: 10px;
    }

    img {
        width: 16px;
        height: 16px;
        padding: 12px;
        border-radius: 2px;
        background: #4630751a;
    }
</style>
