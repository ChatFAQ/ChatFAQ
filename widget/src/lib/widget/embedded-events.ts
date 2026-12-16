/** Accept iframe messages only from the configured frame and its own origin. */
export function embeddedEventHandler(
    frame: Window,
    origin: string,
    dynamicHeight: boolean,
    messages: string[],
    onResize: (height?: number, width?: number) => void,
    onFollowUp: (messages: string[]) => void,
): (event: MessageEvent) => void {
    let shown = false;
    return (event) => {
        if (event.source !== frame || event.origin !== origin) return;
        if (event.data?.type === "chatbot:showIframeMessages") {
            if (!shown && messages.length) {
                shown = true;
                onFollowUp(messages);
            }
        } else if ((dynamicHeight && event.data?.type === "chatbot:resize")
            || (event.data && !event.data.type && (typeof event.data.height === "number"
                || typeof event.data.width === "number"))) {
            const height = event.data.height;
            const width = event.data.width;
            onResize(
                typeof height === "number" && Number.isFinite(height) ? height : undefined,
                typeof width === "number" && Number.isFinite(width) ? width : undefined,
            );
        }
    };
}
