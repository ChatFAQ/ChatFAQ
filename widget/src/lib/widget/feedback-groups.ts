import type { WidgetMessage } from "./transport";

type FeedbackType = "thumbs_rating" | "thumbs_rating_without_details" | "star_rating" | "text_feedback";
export interface AttachedFeedback {
    source: number;
    target: number;
    type: FeedbackType;
    data: Record<string, unknown>;
}

const feedbackTypes = new Set<string>([
    "thumbs_rating", "thumbs_rating_without_details", "star_rating", "text_feedback",
]);

/** Match Vue's merge_to_prev without moving unrelated layers or changing feedback IDs. */
export function groupFeedback(messages: WidgetMessage[]): {
    byTarget: Map<number, AttachedFeedback[]>;
    attached: Set<number>;
} {
    const byTarget = new Map<number, AttachedFeedback[]>();
    const attached = new Set<number>();
    let targetIndex = -1;
    for (const [index, message] of messages.entries()) {
        const layers = message.stack ?? [];
        if (layers.length && layers.every((layer) =>
            feedbackTypes.has(layer.type) && layer.payload?.merge_to_prev === true
        ) && targetIndex >= 0 && typeof message.id === "number") {
            const target = messages[targetIndex];
            if (typeof target.id === "number") {
                const controls = byTarget.get(targetIndex) ?? [];
                controls.push(...layers.map((layer) => ({
                    source: message.id as number, target: target.id as number,
                    type: layer.type as FeedbackType, data: layer.payload ?? {},
                })));
                byTarget.set(targetIndex, controls);
                attached.add(index);
            }
        } else if (typeof message.id === "number" && !layers.some((layer) => feedbackTypes.has(layer.type))) {
            targetIndex = index;
        }
    }
    return { byTarget, attached };
}
