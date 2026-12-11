/** Reject active/non-web URL schemes from broker payloads before creating links or frames. */
export function safeHttpUrl(value: unknown, base: string): string | null {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
        const url = new URL(value, base);
        return ["https:", "http:"].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

/** Only show Markdown images backed by an explicit, safe broker reference URL. */
export function referenceImages(
    content: string,
    references: unknown,
    base: string,
): Array<{ alt: string; url: string }> {
    const images = (references as { knowledge_item_images?: unknown } | null)?.knowledge_item_images;
    if (!images || typeof images !== "object" || Array.isArray(images)) return [];
    const urls = images as Record<string, unknown>;
    const matches = content.matchAll(/!\[([^\]]+)\][ \n]*\(([^)]+)\)/g);
    return [...matches].flatMap((match) => {
        const url = safeHttpUrl(Object.hasOwn(urls, match[2]) ? urls[match[2]] : null, base);
        return url ? [{ alt: match[1], url }] : [];
    });
}

/** Custom message frames receive the same stack query parameter as the Vue widget. */
export function iframeStackUrl(source: unknown, stack: unknown, base: string): string | null {
    const url = safeHttpUrl(source, base);
    if (!url) return null;
    const parsed = new URL(url);
    parsed.searchParams.set("stack", JSON.stringify(stack));
    return parsed.href;
}
