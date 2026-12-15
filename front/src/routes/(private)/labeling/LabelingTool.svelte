<script lang="ts">
    import Icon from "$lib/components/Icon.svelte";
    import Loader from "$lib/components/Loader.svelte";
    import { lang, translate } from "$lib/i18n";
    import { apiFetch } from "$lib/api-fetch";
    import FeedbackReview from "./FeedbackReview.svelte";
    import KnowledgeReview from "./KnowledgeReview.svelte";
    import UserFeedbackPanel from "./UserFeedbackPanel.svelte";

    interface Reference {
        knowledge_item_id?: string;
        title?: string;
        content?: string;
    }

    interface StackItem {
        type?: string;
        payload?: string | { content?: string; references?: { knowledge_items?: Reference[]; knowledge_base_id?: string } };
    }

    interface ChatMessage {
        id: string;
        sender?: { type?: string };
        stack?: StackItem[];
        reviewed?: boolean;
    }

    interface Conversation {
        id?: string | number;
        name?: string;
        created_date?: string;
        fsm_defs?: string[];
        fsms?: string[];
        msgs_chain?: ChatMessage[];
    }

    let {
        id,
        name,
        onexit,
        onselect,
    }: {
        id: string;
        name?: string;
        onexit: () => void;
        onselect: (next: { id: string; name?: string }) => void;
    } = $props();

    const hiddenTypes = new Set([
        "gtm_tag",
        "close_conversation",
        "thumbs_rating",
        "thumbs_rating_without_details",
        "text_feedback",
        "star_rating",
        undefined,
    ]);

    let conversation = $state<Conversation>({});
    let progress = $state({ progress: 0, total: 0 });
    let selectedId = $state<string | null>(null);
    let tab = $state("knowledge-items");
    let saving = $state(false);
    let ready = $state(false);
    let error = $state("");
    let loadGeneration = 0;
    let neighbors = $state<{ previous?: Conversation; next?: Conversation }>({});

    const messages = $derived(
        (conversation.msgs_chain ?? []).filter(
            (message) => message.stack?.length && !hiddenTypes.has(message.stack[0]?.type),
        ),
    );

    const selectedMessage = $derived(messages.find((message) => message.id === selectedId) ?? null);

    function textOf(message: ChatMessage): string {
        const payload = message.stack?.[0]?.payload;
        if (typeof payload === "string") return payload;
        return payload?.content ?? "";
    }

    function referencesOf(message: ChatMessage | null): { knowledge_items?: Reference[]; knowledge_base_id?: string } {
        const merged: { knowledge_items?: Reference[]; knowledge_base_id?: string } = {};
        for (const stack of message?.stack ?? []) {
            const payload = stack.payload;
            if (payload && typeof payload !== "string" && payload.references) {
                Object.assign(merged, payload.references);
            }
        }
        return merged;
    }

    function formatDate(value?: string): string {
        if (!value) return "";
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return "";
        const pad = (part: number) => String(part).padStart(2, "0");
        return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    async function load(conversationId: string) {
        const generation = ++loadGeneration;
        ready = false;
        error = "";
        conversation = {};
        selectedId = null;
        neighbors = {};
        progress = { progress: 0, total: 0 };
        try {
            const [conversationResponse, progressResponse, listResponse] = await Promise.all([
                apiFetch(`/back/api/broker/conversations/${conversationId}/`),
                apiFetch(`/back/api/broker/conversations/${conversationId}/review_progress/`),
                apiFetch("/back/api/broker/conversations/?limit=50&offset=0"),
            ]);
            if (generation !== loadGeneration) return;
            if (!conversationResponse.ok) throw new Error(translate($lang, "failedaction"));
            const detail: Conversation = await conversationResponse.json();
            const nextProgress = progressResponse.ok ? await progressResponse.json() : null;
            const results: Conversation[] = listResponse.ok
                ? (await listResponse.json()).results ?? [] : [];
            if (generation !== loadGeneration) return;
            conversation = detail;
            const first = (conversation.msgs_chain ?? []).find(
                (message) => message.sender?.type === "bot" && message.stack?.length,
            );
            selectedId = first?.id ?? conversation.msgs_chain?.[0]?.id ?? null;
            if (nextProgress) progress = nextProgress;
            if (listResponse.ok) {
                const index = results.findIndex((item) => String(item.id) === String(conversationId));
                neighbors = {
                    previous: index > 0 ? results[index - 1] : undefined,
                    next: index >= 0 && index < results.length - 1 ? results[index + 1] : undefined,
                };
            }
        } catch {
            if (generation === loadGeneration) error = translate($lang, "failedaction");
        } finally {
            if (generation === loadGeneration) ready = true;
        }
    }

    function openNeighbor(item?: Conversation) {
        if (!item?.id) return;
        onselect({ id: String(item.id), name: item.name });
    }

    async function refreshReviewState() {
        const requestedId = String(id);
        const generation = loadGeneration;
        try {
            const [detailResponse, progressResponse] = await Promise.all([
                apiFetch(`/back/api/broker/conversations/${requestedId}/`),
                apiFetch(`/back/api/broker/conversations/${requestedId}/review_progress/`),
            ]);
            const detail = detailResponse.ok ? await detailResponse.json() : null;
            const nextProgress = progressResponse.ok ? await progressResponse.json() : null;
            if (generation !== loadGeneration || String(id) !== requestedId) return;
            if (detail) conversation = detail;
            if (nextProgress) progress = nextProgress;
        } catch {
            // The review was saved; retain the current view if refreshing fails.
        }
    }

    $effect(() => {
        void load(id);
    });
</script>

<div class="tool" class:is-pending={!ready}>
    {#if !ready}
        <Loader />
    {:else if error}
        <p role="alert">{error}</p>
    {:else}
    <div class="toolbar">
        <button type="button" data-testid="back" onclick={onexit}>
            <Icon name="arrow-left" size={14} />
            {translate($lang, "back")}
        </button>
        <div class="status">
            {#if saving}
                <span>{translate($lang, "saving...")}</span>
            {:else}
                <span><Icon name="check" size={14} /> {translate($lang, "saved")}</span>
            {/if}
            <span>{progress.progress}/{progress.total} {translate($lang, "items")}</span>
        </div>
    </div>
    <div class="panels">
        <section class="thread">
            <header>
                <div>{conversation.name ?? name}</div>
                {#if conversation.fsms?.length || conversation.fsm_defs?.length}
                    <div>{(conversation.fsms ?? conversation.fsm_defs ?? []).join(",")}</div>
                {/if}
                <div>{formatDate(conversation.created_date)}</div>
            </header>
            {#each messages as message}
                <div
                    class="turn"
                    class:selected={selectedId === message.id}
                    class:reviewed={message.reviewed}
                    class:quiet={message.sender?.type !== "bot"}
                >
                    <button
                        type="button"
                        class="bubble {message.sender?.type ?? "bot"}"
                        onclick={() => {
                            if (message.sender?.type === "bot") selectedId = message.id;
                        }}
                    >
                        {#if message.reviewed}<Icon name="circle-check" size={14} />{/if}
                        {textOf(message)}
                    </button>
                </div>
            {/each}
        </section>
        <aside>
            <div role="tablist">
                <button type="button" role="tab" aria-selected={tab === "knowledge-items"} onclick={() => (tab = "knowledge-items")}>
                    {translate($lang, "knowledgeitems")}
                </button>
                <button type="button" role="tab" aria-selected={tab === "give-feedback"} onclick={() => (tab = "give-feedback")}>
                    {translate($lang, "givefeedback")}
                </button>
                <button type="button" role="tab" aria-selected={tab === "users-feedback"} onclick={() => (tab = "users-feedback")}>
                    {translate($lang, "usersfeedback")}
                </button>
            </div>
            {#if !selectedMessage}
                <p class="empty">{translate($lang, "selectananswertolabel")}</p>
            {:else if tab === "knowledge-items"}
                <KnowledgeReview messageId={selectedMessage.id} references={referencesOf(selectedMessage)}
                    onsaved={() => void refreshReviewState()} />
            {:else if tab === "give-feedback"}
                <FeedbackReview
                    messageId={selectedMessage.id}
                    onsave={(active) => {
                        saving = active;
                        if (!active) void refreshReviewState();
                    }}
                />
            {:else}
                <UserFeedbackPanel messageId={selectedMessage.id} />
            {/if}
        </aside>
    </div>
    <div class="pager">
        <button type="button" disabled={!neighbors.previous} onclick={() => openNeighbor(neighbors.previous)}>
            <Icon name="arrow-left" size={14} />
            {translate($lang, "previous")}
        </button>
        <button type="button" disabled={!neighbors.next} onclick={() => openNeighbor(neighbors.next)}>
            {translate($lang, "next")}
            <Icon name="arrow-right" size={14} />
        </button>
    </div>
    {/if}
</div>

<style>
    .tool {
        padding: 0 60px 32px;
    }

    .toolbar,
    .pager {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin: 26px 0;
    }

    .toolbar button,
    .pager button {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        border: 1px solid #dfdaea;
        background: white;
        color: #463075;
        border-radius: 8px;
        padding: 8px 16px;
        font: inherit;
        cursor: pointer;
    }

    .toolbar button {
        border: 0;
        background: transparent;
        color: #545a64;
        padding: 0;
    }

    .pager button:disabled {
        color: #8e959f;
        cursor: default;
    }

    .status {
        display: flex;
        gap: 32px;
        color: #545a64;
        font-size: 12px;
    }

    .status span {
        display: inline-flex;
        align-items: center;
        gap: 6px;
    }

    .panels {
        display: flex;
        gap: 24px;
        height: 70vh;
    }

    .thread,
    aside {
        background: white;
        border: 1px solid #dfdaea;
        border-radius: 10px;
        overflow: auto;
    }

    .thread {
        flex: 1.75;
    }

    aside {
        flex: 1.25;
        padding: 8px 24px 24px;
    }

    header {
        position: sticky;
        top: 0;
        background: white;
        padding: 16px;
        text-align: center;
        color: #545a64;
        font-size: 12px;
        line-height: 18px;
    }

    .turn {
        padding: 16px;
    }

    .turn.selected {
        background: #dfdaea;
    }

    .bubble {
        display: block;
        max-width: 90%;
        border: 0;
        border-radius: 6px;
        padding: 8px 12px;
        text-align: left;
        font: inherit;
        overflow-wrap: anywhere;
        cursor: pointer;
    }

    .bubble.bot {
        background: #46307524;
        color: #020c1c;
    }

    .turn.reviewed:not(.selected) .bubble.bot {
        background: #edebf2;
    }

    .bubble.human {
        margin-left: auto;
        background: #463075;
        color: white;
    }

    .turn.reviewed:not(.selected) .bubble.human {
        background: #7e6e9c;
    }

    .turn.quiet {
        cursor: default;
    }

    aside [role="tablist"] {
        background: transparent;
        border: 0;
        padding: 16px 0 0;
        gap: 24px;
    }

    .empty {
        margin: 0 0 8px;
        color: #545a64;
        font-size: 14px;
        font-style: italic;
    }
</style>
