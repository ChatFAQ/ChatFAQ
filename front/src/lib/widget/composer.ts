import type { WidgetMessage } from "./transport";

/** Skip bot turns and non-text uploads when recalling Vue's human prompt history. */
export function recalledPrompt(
    messages: WidgetMessage[],
    index: number,
    direction: "previous" | "next",
): { index: number; text: string } | null {
    const start = index < 0 ? messages.length : index;
    for (let cursor = start + (direction === "previous" ? -1 : 1);
        cursor >= 0 && cursor < messages.length;
        cursor += direction === "previous" ? -1 : 1) {
        const message = messages[cursor];
        const content = message.stack?.[0]?.payload?.content;
        if (message.sender?.type === "human" && typeof content === "string") {
            return { index: cursor, text: content };
        }
    }
    return null;
}
