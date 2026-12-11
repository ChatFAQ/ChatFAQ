/** Render the same elapsed-time units as the Vue task history. */
export function taskDate(value: unknown): Date | null {
    if (typeof value !== "string" && typeof value !== "number") return null;
    if (value === "") return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
}

/** Ignore missing or reversed task timestamps instead of displaying negative durations. */
export function taskDuration(start: unknown, end: unknown): string {
    const first = taskDate(start);
    const last = taskDate(end);
    if (!first || !last) return "";
    const elapsed = last.getTime() - first.getTime();
    if (elapsed < 0) return "";
    if (elapsed < 1000) return `${elapsed.toFixed(1)} ms`;
    if (elapsed < 60_000) return `${(elapsed / 1000).toFixed(1)} s`;
    if (elapsed < 3_600_000) return `${(elapsed / 60_000).toFixed(1)} min`;
    return `${(elapsed / 3_600_000).toFixed(1)} h`;
}

/** Match Ray's detailed states to the four colors in the Vue legend. */
export function taskStateGroup(state: unknown): "finished" | "running" | "waiting" | "failed" {
    if (state === "FINISHED") return "finished";
    if (state === "FAILED") return "failed";
    if (String(state).startsWith("RUNNING")) return "running";
    return "waiting";
}

/** The backend filters by task ID only after pagination, so omit paging on direct links. */
export function taskListUrl(taskId?: string, limit = 50, offset = 0, ordering = "-creation_time_ms"): string {
    const params = taskId
        ? new URLSearchParams({ task_id: taskId })
        : new URLSearchParams({ limit: String(limit), offset: String(offset), ordering });
    return `/back/api/language-model/tasks/?${params}`;
}
