<script lang="ts">
    import { onMount } from "svelte";
    import { page } from "$app/state";
    import { apiFetch } from "$lib/api-fetch";
    import { lang, translate } from "$lib/i18n";
    import { taskDate, taskDuration, taskListUrl, taskStateGroup } from "$lib/task-history";

    type Task = Record<string, unknown> & { task_id: string; name?: string; state?: string };
    let tasks = $state<Task[]>([]);
    let selected = $state<Task | null>(null);
    let count = $state(0);
    let offset = $state(0);
    let loading = $state(true);
    let error = $state("");
    let ordering = $state("-creation_time_ms");
    let loadGeneration = 0;
    const limit = 50;

    /** The Ray endpoint paginates results but filters IDs after pagination. */
    async function loadTasks() {
        const generation = ++loadGeneration;
        loading = true;
        error = "";
        try {
            const response = await apiFetch(taskListUrl(undefined, limit, offset, ordering));
            if (!response.ok) throw new Error(`Tasks unavailable (${response.status})`);
            const body = await response.json();
            if (generation !== loadGeneration) return;
            tasks = Array.isArray(body.results) ? body.results : [];
            count = Number(body.count) || 0;
        } catch (reason) {
            if (generation === loadGeneration) error = String(reason);
        } finally {
            if (generation === loadGeneration) loading = false;
        }
    }

    async function openTask(id: string) {
        selected = tasks.find((task) => task.task_id === id) ?? null;
        if (selected) return;
        try {
            // A direct link from the active-task panel may refer to another page.
            const response = await apiFetch(taskListUrl(id));
            if (!response.ok) throw new Error(`Task unavailable (${response.status})`);
            const body = await response.json();
            selected = body.results?.find((task: Task) => task.task_id === id) ?? null;
            if (!selected) throw new Error("Task not found");
        } catch (reason) {
            error = String(reason);
        }
    }

    function date(value: unknown): string {
        return taskDate(value)?.toLocaleString($lang) ?? "";
    }

    onMount(() => {
        void loadTasks().then(() => {
            const id = page.url.searchParams.get("task_id");
            if (id) void openTask(id);
        });
    });
</script>

<h1>{translate($lang, "taskhistory")}</h1>
{#if error}<p role="alert">{error}</p>{/if}
{#if selected}
    <button type="button" onclick={() => (selected = null)}>Back to tasks</button>
    <h2>{selected.name || selected.task_id}</h2>
    {#if selected.job_id}
        <a href={`/ray/#/jobs/${encodeURIComponent(String(selected.job_id))}/tasks/${encodeURIComponent(selected.task_id)}`}
            target="_blank" rel="noopener noreferrer">Ray logs</a>
    {/if}
    <section aria-label={translate($lang, "generalinfo")}>
        <h3>{translate($lang, "generalinfo")}</h3>
        <dl>
            {#each Object.entries(selected) as [key, value]}
                {#if !["events", "profiling_data", "runtime_env_info"].includes(key)}
                    <dt>{key}</dt>
                    <dd>{typeof value === "object" ? JSON.stringify(value, null, 2) : String(value ?? "")}</dd>
                {/if}
            {/each}
            <dt>{translate($lang, "duration")}</dt>
            <dd>{taskDuration(selected.start_time_ms, selected.end_time_ms)}</dd>
        </dl>
        {#each ["events", "profiling_data", "runtime_env_info"] as key}
            {#if selected[key]}
                <details><summary>{key}</summary><pre>{JSON.stringify(selected[key], null, 2)}</pre></details>
            {/if}
        {/each}
    </section>
{:else}
    <h2>{translate($lang, "asynctasks")}</h2>
    <p class="legend">
        <span class="status finished"></span> {translate($lang, "success")}
        <span class="status running"></span> {translate($lang, "started")}
        <span class="status waiting"></span> {translate($lang, "waiting")}
        <span class="status failed"></span> {translate($lang, "failure")}
    </p>
    {#if loading}<p role="status">Loading tasks…</p>
    {:else if error}<p>Unable to load tasks.</p>
    {:else if !tasks.length}<p>No tasks found.</p>
    {:else}
        <table>
            <thead><tr><th>State</th><th>{translate($lang, "task_name")}</th>
                <th><button type="button" aria-label="Sort by date created"
                    onclick={() => { ordering = ordering.startsWith("-") ? "creation_time_ms" : "-creation_time_ms";
                        offset = 0; void loadTasks(); }}>{translate($lang, "date_created")}</button></th>
                <th>{translate($lang, "duration")}</th>
                <th>{translate($lang, "view")}</th></tr></thead>
            <tbody>
                {#each tasks as task (task.task_id)}
                    <tr>
                        <td><span class={`status ${taskStateGroup(task.state)}`}></span>
                            <span class="sr-only">{task.state}</span></td>
                        <td>{task.name}</td><td>{date(task.creation_time_ms)}</td>
                        <td>{taskDuration(task.start_time_ms, task.end_time_ms)}</td>
                        <td><button type="button" onclick={() => void openTask(task.task_id)}>
                            {translate($lang, "view")}</button></td>
                    </tr>
                {/each}
            </tbody>
        </table>
    {/if}
    <div class="pagination">
        <button type="button" disabled={offset === 0 || loading}
            onclick={() => { offset -= limit; void loadTasks(); }}>Previous</button>
        <span>{count ? `${offset + 1}–${Math.min(offset + limit, count)} / ${count}` : "0"}</span>
        <button type="button" disabled={offset + limit >= count || loading}
            onclick={() => { offset += limit; void loadTasks(); }}>Next</button>
    </div>
{/if}

<style>
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: .5rem; border-bottom: 1px solid #ddd; text-align: left; }
    .status { display: inline-block; width: .65rem; height: .65rem; border-radius: 50%; background: #f2c94c; }
    .status.finished { background: #27ae60; }
    .status.running, .status.running_in_ray_get, .status.running_in_ray_wait { background: #2d9cdb; }
    .status.failed { background: #eb5757; }
    .legend { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; }
    .legend .status:not(:first-child) { margin-left: .75rem; }
    dl { display: grid; grid-template-columns: minmax(8rem, 16rem) 1fr; gap: .5rem; }
    dd { margin: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
    pre { overflow: auto; }
    .pagination { display: flex; align-items: center; gap: 1rem; margin-top: 1rem; }
    @media (max-width: 600px) {
        table { display: block; overflow-x: auto; }
        dl { grid-template-columns: 1fr; }
    }
</style>
