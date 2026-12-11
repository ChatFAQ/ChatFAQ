import type { WidgetMessage } from "./transport";

/** Older human messages can have no stack_id; their database ID remains stable across reloads. */
export function messageIdentity(message: WidgetMessage): string | undefined {
    if (typeof message.stack_id === "string" && message.stack_id) return `stack:${message.stack_id}`;
    if (typeof message.id === "number" || typeof message.id === "string") return `id:${message.id}`;
    return undefined;
}

export function messageRenderKey(message: WidgetMessage, index: number): string {
    return messageIdentity(message) ?? `position:${index}`;
}

/** Preserve live socket updates received while an older history GET was pending. */
export function mergeHistory(saved: WidgetMessage[], live: WidgetMessage[]): WidgetMessage[] {
    const merged: WidgetMessage[] = [];
    const positions = new Map<string, number>();
    for (const message of [...saved, ...live]) {
        const key = messageIdentity(message);
        const index = key === undefined ? undefined : positions.get(key);
        if (index === undefined) {
            if (key !== undefined) positions.set(key, merged.length);
            merged.push(message);
        } else {
            merged[index] = message;
        }
    }
    return merged;
}

/** Reopened chats still wait when the last human turn has no completed bot reply. */
export function waitingForReply(messages: WidgetMessage[]): boolean {
    const last = messages.at(-1);
    if (!last) return false; // A new conversation must allow its first prompt.
    return last.sender?.type === "human" ||
        (last.sender?.type === "bot" && (last.last !== true || last.last_chunk === false));
}
