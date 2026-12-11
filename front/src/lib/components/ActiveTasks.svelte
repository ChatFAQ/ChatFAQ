<script lang="ts">
    import { onMount } from "svelte";
    import { env } from "$env/dynamic/public";
    import { lang, translate } from "$lib/i18n";

    type ActiveTask = { task_id: string; name?: string; state?: string; date_created?: string };
    const waiting = new Set(["NIL", "PENDING_ARGS_AVAIL", "PENDING_NODE_ASSIGNMENT",
        "PENDING_OBJ_STORE_MEM_AVAIL", "PENDING_ARGS_FETCH", "SUBMITTED_TO_WORKER"]);
    const running = new Set(["RUNNING", "RUNNING_IN_RAY_GET", "RUNNING_IN_RAY_WAIT"]);
    let tasks = $state<ActiveTask[]>([]);
    let opened = $state(false);

    /** Retain recently finished tasks until dismissed, as the Vue status panel does. */
    function updateTasks(incoming: ActiveTask[], seenAt: number) {
        const byId = new Map(tasks.map((task) => [task.task_id, task]));
        for (const task of incoming) {
            if (!task.task_id) continue;
            const date = new Date(task.date_created ?? "").getTime();
            if (byId.has(task.task_id) || waiting.has(task.state ?? "")
                || running.has(task.state ?? "") || date >= seenAt - 1000) {
                byId.set(task.task_id, task);
            }
        }
        tasks = [...byId.values()];
    }

    onMount(() => {
        const token = document.cookie.match(/(?:^|;\s*)token=([^;]+)/)?.[1];
        if (!token) return;
        let decodedToken = token;
        try { decodedToken = decodeURIComponent(token); } catch { /* The raw cookie may already be decoded. */ }
        const origin = env.PUBLIC_CHATFAQ_WS
            || `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}`;
        let disposed = false;
        let socket: WebSocket | undefined;
        let retry: ReturnType<typeof setTimeout> | undefined;
        let seenAt = Date.now();
        function connect() {
            if (disposed) return;
            socket = new WebSocket(`${origin.replace(/\/$/, "")}/back/ws/broker/tasks/?token=${encodeURIComponent(decodedToken)}`);
            socket.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (Array.isArray(data)) updateTasks(data, seenAt);
                    seenAt = Date.now();
                } catch {
                    // A broken status packet must not hide the rest of the Admin.
                }
            };
            socket.onclose = () => {
                if (!disposed) retry = setTimeout(connect, 1000);
            };
        }
        connect();
        return () => {
            disposed = true;
            clearTimeout(retry);
            if (socket) {
                socket.onclose = null;
                socket.close();
            }
        };
    });
</script>

{#if tasks.length}
    <aside class="active-tasks" aria-label={translate($lang, "asynctasks")}>
        <button type="button" class="heading" aria-expanded={opened} onclick={() => (opened = !opened)}>
            {translate($lang, "numberofactivetasks").replace("{number}", String(tasks.length))}
        </button>
        {#if opened}
            <ul>
                {#each tasks as task (task.task_id)}
                    <li>
                        <a href={`/task_history?task_id=${encodeURIComponent(task.task_id)}`}>
                            {task.name?.split(".").at(-1) || task.task_id} — {task.state}
                        </a>
                        {#if !waiting.has(task.state ?? "") && !running.has(task.state ?? "")}
                            <button type="button" aria-label={`Dismiss ${task.name || task.task_id}`}
                                onclick={() => (tasks = tasks.filter((entry) => entry.task_id !== task.task_id))}>
                                {translate($lang, "close")}
                            </button>
                        {/if}
                        <progress aria-label={task.state} max="100"
                            value={running.has(task.state ?? "") ? 50 : waiting.has(task.state ?? "") ? 0 : 100}></progress>
                    </li>
                {/each}
            </ul>
        {/if}
    </aside>
{/if}

<style>
    .active-tasks { position: fixed; right: 1rem; bottom: 1rem; z-index: 3; width: min(330px, calc(100vw - 2rem)); background: white; box-shadow: 0 0 12px #0002; }
    .heading { width: 100%; padding: 1rem; border: 0; background: #23804d; color: white; cursor: pointer; }
    ul { max-height: 400px; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
    li { padding: .75rem; border-bottom: 1px solid #ddd; overflow-wrap: anywhere; }
    li a { display: inline-block; margin-right: .5rem; }
    progress { width: 100%; }
</style>
