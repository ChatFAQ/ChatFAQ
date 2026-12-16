/** Public constructor API of the ChatFAQ custom-element package. */
export declare class ChatfaqSvelteWidget {
    constructor(options: { element: HTMLElement | string; [key: string]: unknown });
    mount(): void;
    unmount(): void;
}

/** Compatibility alias for consumers of the original widget constructor. */
export { ChatfaqSvelteWidget as ChatfaqWidget };

/** The unregistered custom element constructor used by framework integrations. */
export declare class ChatfaqWidgetCustomElement extends HTMLElement {
    static observedAttributes: string[];
    connectedCallback(): void;
    disconnectedCallback(): void;
    attributeChangedCallback(name: string, previous: string | null, current: string | null): void;
}
