/** Register the package's canonical Svelte custom element only on the client. */
export async function registerWidgetElement(): Promise<void> {
    if (customElements.get("chatfaq-widget")) return;
    const { ChatfaqWidgetCustomElement } = await import("chatfaq-widget");
    if (customElements.get("chatfaq-widget")) return;
    customElements.define("chatfaq-widget", ChatfaqWidgetCustomElement);
}
