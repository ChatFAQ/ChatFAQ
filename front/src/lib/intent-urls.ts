/** Keep both Ray-only Admin tabs on the Vue endpoints and Boolean filter contract. */
export function intentsListUrl(suggested: boolean, base = "", search = "", offset = 0): string {
    const params = new URLSearchParams({
        suggested_intent: String(suggested), limit: "50", offset: String(offset),
    });
    if (base) params.set("knowledge_base__id", base);
    if (search.trim()) params.set("search", search.trim());
    return `/back/api/language-model/intents/?${params}`;
}

/** Match the Vue reference dialog's different sources for the two intent kinds. */
export function intentReferencesUrl(suggested: boolean, id: string): string {
    const endpoint = suggested ? "/back/api/broker/messages/" : "/back/api/language-model/knowledge-items/";
    return `${endpoint}?${new URLSearchParams({ intent__id: id, limit: "0", offset: "0" })}`;
}

/** Do not construct a task URL until the operator explicitly selects a base. */
export function intentTaskUrl(suggested: boolean, base: string): string {
    if (!base) throw new Error("Select a knowledge base before starting a task");
    const operation = suggested ? "suggest-intents" : "generate-intents";
    return `/back/api/language-model/intents/${encodeURIComponent(base)}/${operation}/?generate_titles=1`;
}
