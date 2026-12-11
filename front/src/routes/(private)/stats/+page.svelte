<!-- Keep the selected date range when switching between statistics panels. -->
<script lang="ts">
    import { onMount } from "svelte";
    import DateRange from "$lib/components/DateRange.svelte";
    import Loader from "$lib/components/Loader.svelte";
    import { lang, translate } from "$lib/i18n";
    import { apiFetch } from "$lib/api-fetch";

    interface Stats {
        total_conversations?: number;
        conversations_message_avg?: number | null;
        chit_chats_count?: number;
        chit_chats_percentage?: number;
        unanswerable_queries_count?: number;
        unanswerable_queries_percentage?: number;
        answerable_queries_count?: number;
        answerable_queries_percentage?: number;
        precision?: number;
        recall?: number;
        f1?: number;
        admin_quality?: number;
        user_quality?: number;
    }

    let stats = $state<Stats | null>(null);
    let ready = $state(false);
    let loading = $state(false);
    let error = $state("");
    let loadGeneration = 0;
    let start = $state("");
    let end = $state("");

    const groups: { title: string; cards: { key: keyof Stats; label: string; percentage?: boolean }[] }[] = [
        {
            title: "conversations",
            cards: [
                { key: "total_conversations", label: "totalconversations" },
                { key: "conversations_message_avg", label: "conversationsmessagecount" },
            ],
        },
        {
            title: "messages",
            cards: [
                { key: "chit_chats_count", label: "chitchatscount" },
                { key: "chit_chats_percentage", label: "chitchatspercentage", percentage: true },
                { key: "unanswerable_queries_count", label: "unanswerablequeriescount" },
                { key: "unanswerable_queries_percentage", label: "unanswerablequeriespercentage", percentage: true },
                { key: "answerable_queries_count", label: "answerablequeriescount" },
                { key: "answerable_queries_percentage", label: "answerablequeriespercentage", percentage: true },
            ],
        },
        {
            title: "reviewsandfeedback",
            cards: [
                { key: "precision", label: "precision", percentage: true },
                { key: "recall", label: "recall", percentage: true },
                { key: "f1", label: "f1", percentage: true },
                { key: "admin_quality", label: "adminquality", percentage: true },
                { key: "user_quality", label: "userquality", percentage: true },
            ],
        },
    ];

    async function load() {
        const generation = ++loadGeneration;
        loading = true;
        error = "";
        try {
            const params = new URLSearchParams();
            if (start) params.set("min_date", start.slice(0, 10));
            if (end) params.set("max_date", end.slice(0, 10));
            const response = await apiFetch(`/back/api/broker/stats/${params.size ? `?${params}` : ""}`);
            if (!response.ok) throw new Error(`Statistics unavailable (${response.status})`);
            const result: Stats = await response.json();
            if (generation === loadGeneration) stats = result;
        } catch {
            if (generation === loadGeneration) error = translate($lang, "failedaction");
        } finally {
            if (generation === loadGeneration) {
                loading = false;
                ready = true;
            }
        }
    }

    onMount(load);
</script>

<h1>{translate($lang, "stats")}</h1>
<div class="stats-body" class:is-pending={!ready}>
    <div class="text-explanation">{@html translate($lang, "statsexplanation")}</div>
    <div class="filters resource">
        <div class="filters">
            <div class="date" data-testid="filter created_date">
                <DateRange
                    {start}
                    {end}
                    startPlaceholder={translate($lang, "startdate")}
                    endPlaceholder={translate($lang, "enddate")}
                    between={translate($lang, "to")}
                    onchange={(nextStart, nextEnd) => {
                        start = nextStart;
                        end = nextEnd;
                        load();
                    }}
                />
            </div>
        </div>
    </div>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if ready && loading}<p role="status">Loading statistics…</p>{/if}
    {#if !ready}
        <Loader />
    {:else if stats}
        {#each groups as group}
            <div class="stat-section">{translate($lang, group.title)}</div>
            <div class="stat-grid">
                {#each group.cards as card}
                    {@const title = translate($lang, card.label)}
                    {@const value = stats[card.key]}
                    <div class="stat-card" data-testid={`stat ${title}`}>
                        <div class="stat-title">{title}</div>
                        <div class="stat-content">
                            {value == null ? "—" : value}{card.percentage && value != null ? "%" : ""}
                        </div>
                    </div>
                {/each}
            </div>
        {/each}
    {/if}
</div>
