/** Reuse the browser's Knox session token for Admin calls without exposing it in URL parameters. */
export function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (!headers.has("authorization")) {
        const token = readToken();
        if (token) headers.set("Authorization", `Token ${token}`);
    }
    return fetch(input, { ...init, headers });
}

function readToken(): string {
    if (typeof document === "undefined") return "";
    const match = /(?:^|;\s*)token=([^;]*)/.exec(document.cookie);
    if (!match?.[1]) return "";
    try {
        return decodeURIComponent(match[1]);
    } catch {
        return match[1];
    }
}
