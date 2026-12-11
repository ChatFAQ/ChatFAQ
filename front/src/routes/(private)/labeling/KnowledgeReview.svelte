<!-- Show referenced knowledge alongside a labeling item to preserve review context. -->
<script lang="ts">
    import { lang, translate } from "$lib/i18n";
    import { apiFetch } from "$lib/api-fetch";

    interface Reference {
        knowledge_item_id?: string;
        title?: string;
        content?: string;
    }

    interface KnowledgeItem {
        id: string;
        title?: string;
        content?: string;
    }

    interface ReviewVote {
        knowledge_item_id: string;
        value: string | null;
    }

    let { messageId, references, onsaved }: {
        messageId: string;
        references: { knowledge_items?: Reference[]; knowledge_base_id?: string };
        onsaved?: () => void;
    } =
        $props();

    let items = $state<KnowledgeItem[]>([]);
    let choices = $state<KnowledgeItem[]>([]);
    let votes = $state<ReviewVote[]>([]);
    let reviewId = $state<string | null>(null);
    let alternatives = $state<Array<string | undefined>>([undefined]);
    let persistedAlternatives: Array<string | undefined> = [undefined];
    let saving = $state(false);
    let error = $state("");
    let loadGeneration = 0;

    async function load() {
        const generation = ++loadGeneration;
        items = [];
        choices = [];
        votes = [];
        reviewId = null;
        alternatives = [undefined];
        persistedAlternatives = [undefined];
        const loaded: KnowledgeItem[] = [];
        for (const reference of references.knowledge_items ?? []) {
            if (!reference.knowledge_item_id) {
                if (reference.title) loaded.push({ id: "", title: reference.title, content: reference.content });
                continue;
            }
            const response = await apiFetch(`/back/api/language-model/knowledge-items/${reference.knowledge_item_id}/`);
            if (response.ok) loaded.push(await response.json());
            else if (reference.title) loaded.push({ id: reference.knowledge_item_id, title: reference.title, content: reference.content });
        }
        if (generation !== loadGeneration) return;
        items = loaded;
        const reviewResponse = await apiFetch(`/back/api/broker/admin-review/?message=${messageId}&limit=1`);
        if (reviewResponse.ok) {
            const body = await reviewResponse.json();
            if (generation !== loadGeneration) return;
            const review = body.results?.[0];
            reviewId = review?.id ?? null;
            const entries: ReviewVote[] = review?.ki_review_data ?? [];
            votes = entries.filter((entry) => entry.value !== "alternative");
            alternatives = entries.filter((entry) => entry.value === "alternative" && entry.knowledge_item_id != null)
                .map((entry) => String(entry.knowledge_item_id));
            if (!alternatives.length) alternatives = [undefined];
            persistedAlternatives = [...alternatives];
        }
        if (references.knowledge_base_id) {
            const choiceResponse = await apiFetch(
                `/back/api/language-model/knowledge-items/?knowledge_base__id=${references.knowledge_base_id}&limit=50`,
            );
            if (choiceResponse.ok) {
                const next = (await choiceResponse.json()).results ?? [];
                if (generation === loadGeneration) choices = next;
            }
        }
    }

    function voteOf(id: string): string | null {
        return votes.find((vote) => String(vote.knowledge_item_id) === String(id))?.value ?? null;
    }

    async function saveReview(nextVotes: ReviewVote[], nextAlternatives: Array<string | undefined>) {
        if (saving) return false;
        const generation = loadGeneration;
        saving = true;
        error = "";
        const payload = {
            message: messageId,
            ki_review_data: [
                ...nextVotes,
                ...nextAlternatives.filter((id): id is string => Boolean(id))
                    .map((id) => ({ knowledge_item_id: id, value: "alternative" })),
            ],
        };
        try {
            const response = await apiFetch(reviewId ? `/back/api/broker/admin-review/${reviewId}/` : "/back/api/broker/admin-review/", {
                method: reviewId ? "PATCH" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            if (!response.ok) throw new Error("Review not saved");
            const saved = await response.json();
            if (generation !== loadGeneration) return false;
            if (saved.id != null) reviewId = String(saved.id);
            votes = nextVotes;
            alternatives = nextAlternatives;
            persistedAlternatives = [...nextAlternatives];
            onsaved?.();
            return true;
        } catch {
            if (generation === loadGeneration) error = translate($lang, "failedaction");
            return false;
        } finally {
            saving = false;
        }
    }

    async function vote(id: string, value: string) {
        const next = votes.filter((entry) => String(entry.knowledge_item_id) !== String(id));
        const current = voteOf(id);
        next.push({ knowledge_item_id: id, value: current === value ? null : value });
        await saveReview(next, alternatives);
    }

    async function changeAlternative(index: number, value: string, select: HTMLSelectElement) {
        const next = [...alternatives];
        next[index] = value || undefined;
        if (!await saveReview(votes, next)) {
            alternatives[index] = persistedAlternatives[index];
            select.value = persistedAlternatives[index] ?? "";
        }
    }

    $effect(() => {
        messageId;
        references;
        load();
    });
</script>

<div class="review">
    {#if error}<p role="alert">{error}</p>{/if}
    <p class="hint">{translate($lang, "pleaserateallthekis")}</p>
    <h2>{translate($lang, "knowledgeitems")}</h2>
    {#if items.length === 0}
        <p class="empty">{translate($lang, "noknowledgeitems")}</p>
    {/if}
    {#each items as item}
        <div class="ki">
            <div class="votes">
                <button type="button" disabled={saving} class="thumb" class:selected={voteOf(item.id) === "positive"} onclick={() => void vote(item.id, "positive")} aria-label="positive">
                    <img src="/icons/thumb-up.svg" alt="" />
                </button>
                <button type="button" disabled={saving} class="thumb" class:selected={voteOf(item.id) === "negative"} onclick={() => void vote(item.id, "negative")} aria-label="negative">
                    <img src="/icons/thumb-down.svg" alt="" />
                </button>
            </div>
            <div>
                <strong>{item.title}</strong>
                <p>{item.content}</p>
            </div>
        </div>
    {/each}
    <h2>{translate($lang, "alternativeknowledgeitem")}</h2>
    {#each alternatives as _, index}
        <select
            disabled={saving}
            bind:value={alternatives[index]}
            onchange={(event) => void changeAlternative(index, event.currentTarget.value, event.currentTarget)}
        >
            <option value=""></option>
            {#each choices as choice}
                <option value={String(choice.id)}>{choice.title}</option>
            {/each}
        </select>
    {/each}
    <button type="button" class="add" disabled={saving} onclick={() => (alternatives = [...alternatives, undefined])}>
        + {translate($lang, "addknowledgeitem")}
    </button>
</div>

<style>
    .hint {
        color: #8e959f;
        font-size: 12px;
        line-height: 20px;
    }

    h2 {
        margin: 16px 0 8px;
        color: #463075;
        font-size: 16px;
        font-weight: 600;
    }

    .empty {
        margin: 0 0 8px;
        color: #545a64;
        font-size: 14px;
        font-style: italic;
    }

    .ki {
        display: flex;
        gap: 12px;
        margin-bottom: 12px;
    }

    .votes {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .thumb {
        width: 32px;
        height: 32px;
        border: 0;
        border-radius: 2px;
        background: #4630751a;
        cursor: pointer;
    }

    .thumb.selected {
        background: #463075;
    }

    .thumb img {
        width: 16px;
        height: 16px;
    }

    .add {
        border: 0;
        background: transparent;
        color: #463075;
        font-size: 16px;
        font-weight: 600;
        cursor: pointer;
        padding: 0;
    }

    select {
        display: block;
        width: 100%;
        height: 40px;
        margin-bottom: 8px;
        border: 1px solid #dcdfe6;
        border-radius: 8px;
    }
</style>
