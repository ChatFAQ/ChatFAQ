/** Register the package's canonical Svelte custom element only on the client. */
export async function registerWidgetElement(): Promise<void> {
    if (customElements.get("chatfaq-widget")) return;
    const { ChatfaqWidgetCustomElement } = await import("./svelte-widget-element");
    if (customElements.get("chatfaq-widget")) return;
    customElements.define("chatfaq-widget", ChatfaqWidgetCustomElement);
}
