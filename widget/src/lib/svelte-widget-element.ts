import { mount, unmount } from "svelte";
import Candidate from "./widget/Candidate.svelte";
import { optionNames } from "./widget/options";

/** Keep the existing public constructor API when the implementation changes to Svelte. */
export class ChatfaqSvelteWidget {
    private element: HTMLElement;
    private attributes: Record<string, unknown>;
    private widget?: HTMLElement;

    constructor({ element, ...attributes }: { element: HTMLElement | string; [key: string]: unknown }) {
        const target = typeof element === "string" ? document.querySelector(element) : element;
        if (!(target instanceof HTMLElement)) throw new Error("ChatFAQ widget target not found");
        this.element = target;
        this.attributes = { ...target.dataset, ...attributes };
    }

    mount(): void {
        if (this.widget) return;
        registerSvelteWidgetElement();
        const widget = document.createElement("chatfaq-svelte-widget");
        for (const [key, value] of Object.entries(this.attributes)) {
            if (value !== undefined && value !== null) {
                widget.dataset[key] = typeof value === "object" ? JSON.stringify(value) : String(value);
            }
        }
        this.widget = widget;
        this.element.append(widget);
    }

    unmount(): void {
        this.widget?.remove();
        this.widget = undefined;
    }
}

/** Preserve the constructor name used by integrations of the original package. */
export { ChatfaqSvelteWidget as ChatfaqWidget };

/** Canonical custom element exposed from the Svelte-backed npm package. */
export class ChatfaqWidgetCustomElement extends HTMLElement {
    static observedAttributes = ["data-split-screen-iframe"];
    private instance?: ReturnType<typeof mount>;
    private root?: HTMLDivElement;

    connectedCallback(): void {
        if (this.instance) return;
        const widgetId = this.dataset.widgetConfigId;
        const attributes = Object.fromEntries(optionNames
            .filter((name) => this.dataset[name] !== undefined)
            .map((name) => [name, this.dataset[name]]));
        this.root = document.createElement("div");
        // Fit-to-parent can come from the backend after mounting, not just from an attribute.
        // Keep the intermediate wrapper at the host's height in either case.
        this.root.style.height = "100%";
        if (this.dataset.fitToParent === "" || this.dataset.fitToParent === "true") {
            this.style.display ||= "block";
            this.style.height ||= "100%";
        }
        this.append(this.root);
        const wsOrigin = this.dataset.chatfaqWs
            || `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}`;
        this.instance = mount(Candidate, {
            target: this.root,
            props: {
                widgetId,
                wsOrigin,
                apiOrigin: this.dataset.chatfaqApi || location.origin,
                widgetUserId: this.dataset.userId,
                initialConversationId: this.dataset.conversationId,
                initialConversationMetadata: this.dataset.initialConversationMetadata,
                stateOverride: this.dataset.stateOverride,
                authToken: this.dataset.authToken,
                fsmDef: this.dataset.fsmDef,
                attributes,
            },
        });
    }

    disconnectedCallback(): void {
        const instance = this.instance;
        this.instance = undefined;
        if (instance) void unmount(instance);
        this.root?.remove();
        this.root = undefined;
    }

    attributeChangedCallback(name: string, previous: string | null, current: string | null): void {
        if (name === "data-split-screen-iframe" && previous !== current && this.instance) {
            this.dispatchEvent(new CustomEvent("chatfaq-split-screen-change", { detail: current }));
        }
    }
}

/** Legacy Svelte alias for standalone embeds; the package exports the canonical element. */
export function registerSvelteWidgetElement(): void {
    if (customElements.get("chatfaq-svelte-widget")) return;
    // A custom-element constructor cannot be registered under two names.
    customElements.define("chatfaq-svelte-widget", class extends ChatfaqWidgetCustomElement {});
}
