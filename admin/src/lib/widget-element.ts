/** Register the package's canonical custom element only in the browser. */
export async function registerWidgetElement(): Promise<void> {
    if (customElements.get("chatfaq-widget")) return;
    const { ChatfaqWidgetCustomElement } = await import("chatfaq-widget");
    if (customElements.get("chatfaq-widget")) return;
    customElements.define("chatfaq-widget", ChatfaqWidgetCustomElement);
}
