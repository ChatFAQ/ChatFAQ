import type { WidgetMessage } from "./transport";

/** Skip broker-only layers without discarding renderable siblings in a mixed stack. */
export function visibleLayers(
    stack: WidgetMessage["stack"],
    hiddenTypes: string[],
    showToolMessages: boolean,
): WidgetMessage["stack"] {
    return stack.filter((layer) =>
        !["gtm_tag", "close_conversation", "showIframeFullScreen", ...hiddenTypes].includes(layer.type)
        && (showToolMessages || !["tool_use", "tool_result"].includes(layer.type)));
}
