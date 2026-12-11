<!-- Review broker feedback in place before persisting its labeling decision. -->
<script lang="ts">
    import { onDestroy } from "svelte";
    import { lang, translate } from "$lib/i18n";
    import { apiFetch } from "$lib/api-fetch";

    let { messageId, onsave }: { messageId: string; onsave?: (saving: boolean) => void } = $props();

    let reviewId = $state<string | null>(null);
    let score = $state<number | null>(null);
    let kind = $state("");
    let message = $state("");
    let notice = $state<"success" | "error" | "">("");
    let loadToken = 0;
    let pendingLoad: Promise<void> | null = null;
    let pendingSave: Promise<void> | null = null;
    let intentRevision = 0;
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function showNotice(next: "success" | "error") {
        notice = next;
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => {
            notice = "";
        }, 4500);
    }

    function load() {
        const token = ++loadToken;
        const requested = messageId;
        reviewId = null;
        score = null;
        kind = "";
        message = "";
        const run = (async () => {
            const response = await apiFetch(`/back/api/broker/admin-review/?message=${requested}&limit=1`);
            if (!response.ok || token !== loadToken) return;
            const review = (await response.json()).results?.[0];
            if (token !== loadToken) return;
            reviewId = review?.id ?? null;
            score = review?.gen_review_val ?? null;
            kind = review?.gen_review_type ?? "";
            message = review?.gen_review_msg ?? "";
        })();
        pendingLoad = run;
        return run;
    }

    async function save(requestedId = String(messageId), token = loadToken) {
        const sentScore = score;
        const sentKind = kind;
        const sentMessage = message;
        const revision = intentRevision;
        const previous = pendingSave;
        const job = (async () => {
            if (previous) await previous;
            if (pendingLoad) await pendingLoad;
            if (token !== loadToken || requestedId !== String(messageId)) return;
            if (revision === intentRevision) {
                score = sentScore;
                kind = sentKind;
                message = sentMessage;
            }
            onsave?.(true);
            const payload = {
                message: requestedId,
                gen_review_val: sentScore,
                gen_review_type: sentKind || null,
                gen_review_msg: sentMessage,
            };
            try {
                const response = await apiFetch(reviewId ? `/back/api/broker/admin-review/${reviewId}/` : "/back/api/broker/admin-review/", {
                    method: reviewId ? "PATCH" : "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload),
                });
                if (!response.ok) {
                    if (token === loadToken) showNotice("error");
                    return;
                }
                const body = await response.json();
                if (token !== loadToken || requestedId !== String(messageId)) return;
                reviewId = body.id ?? reviewId;
                showNotice("success");
            } catch {
                if (token === loadToken && requestedId === String(messageId)) showNotice("error");
            } finally {
                onsave?.(false);
            }
        })();
        pendingSave = job;
        try {
            await job;
        } finally {
            if (pendingSave === job) pendingSave = null;
        }
    }

    $effect(() => {
        messageId;
        clearTimeout(timer);
        timer = undefined;
        void load();
        return () => clearTimeout(timer);
    });

    onDestroy(() => {
        ++loadToken;
        clearTimeout(timer);
        clearTimeout(noticeTimer);
    });
</script>

<div class="feedback">
    <h2>Rating</h2>
    <p>Read the guidelines in order to rate accordingly</p>
    <div class="ratings">
        {#each [0, 1, 2, 3, 4] as value}
            <button type="button" class:selected={score === value} onclick={() => { score = value; ++intentRevision; void save(); }}>{value + 1}</button>
        {/each}
    </div>
    <h2>Feedback</h2>
    <select
        value={kind}
        onchange={(event) => {
            kind = event.currentTarget.value;
            ++intentRevision;
            void save();
        }}
    >
        <option value=""></option>
        <option value="alternative_answer">Alternative Answer</option>
        <option value="review">Review</option>
    </select>
    <textarea
        rows="3"
        placeholder="Give an alternative answer"
        value={message}
        oninput={(event) => {
            message = event.currentTarget.value;
            ++intentRevision;
            clearTimeout(timer);
            const requestedId = String(messageId);
            const token = loadToken;
            timer = setTimeout(() => void save(requestedId, token), 400);
        }}
    ></textarea>
</div>

{#if notice}
    <div class="notice" class:error={notice === "error"} role="status">
        <span class="mark" aria-hidden="true">{notice === "success" ? "✓" : "!"}</span>
        <div>
            <strong>{notice === "success" ? "Success" : "Error"}</strong>
            <p>{translate($lang, notice === "success" ? "actionsuccess" : "failedaction")}</p>
        </div>
        <button type="button" aria-label="Close" onclick={() => (notice = "")}>×</button>
    </div>
{/if}

<style>
    h2 {
        margin: 16px 0 8px;
        color: #020c1c;
        font-size: 16px;
        font-weight: 600;
    }

    p {
        margin: 0 0 12px;
        color: #545a64;
        font-size: 14px;
    }

    .ratings {
        display: flex;
        gap: 8px;
    }

    .ratings button {
        width: 36px;
        height: 36px;
        border: 1px solid #dfdaea;
        border-radius: 8px;
        background: white;
        color: #463075;
        cursor: pointer;
    }

    .ratings button.selected {
        background: #463075;
        color: white;
    }

    select,
    textarea {
        display: block;
        width: 100%;
        margin-top: 8px;
        border: 1px solid #dcdfe6;
        border-radius: 8px;
        padding: 8px 12px;
        font: inherit;
    }

    textarea {
        resize: vertical;
    }

    .notice {
        position: fixed;
        z-index: 40;
        top: 16px;
        right: 16px;
        display: flex;
        align-items: flex-start;
        gap: 12px;
        width: 330px;
        padding: 14px 26px 14px 13px;
        border-radius: 8px;
        background: white;
        box-shadow: 0 2px 12px rgba(0, 0, 0, 0.12);
    }

    .notice strong {
        display: block;
        color: #020c1c;
        font-size: 16px;
        font-weight: 700;
    }

    .notice p {
        margin: 6px 0 0;
        color: #606266;
        font-size: 14px;
    }

    .mark {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        background: #67c23a;
        color: white;
        font-weight: 700;
    }

    .notice.error .mark {
        background: #f56c6c;
    }

    .notice button {
        position: absolute;
        top: 12px;
        right: 12px;
        border: 0;
        background: transparent;
        color: #909399;
        font-size: 16px;
        cursor: pointer;
    }
</style>
