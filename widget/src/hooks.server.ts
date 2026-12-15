import { env } from "$env/dynamic/private";
import type { Handle } from "@sveltejs/kit";

/** The standalone demo shares an HTTP origin with Django even without an ingress.
 * WebSocket upgrades still need an ingress or PUBLIC_CHATFAQ_WS.
 */
export const handle: Handle = async ({ event, resolve }) => {
    if (!event.url.pathname.startsWith("/back/")) return resolve(event);
    const target = new URL(event.url.pathname + event.url.search, env.API_URL || "http://127.0.0.1:8000");
    const headers = new Headers(event.request.headers);
    headers.delete("host");
    const token = event.cookies.get("token");
    if (token && !headers.has("authorization")) {
        // Knox expects an Authorization header; the demo browser carries only
        // the Admin session cookie when both services share a domain.
        headers.set("Authorization", `Token ${token}`);
    }
    return fetch(target, {
        method: event.request.method,
        headers,
        body: event.request.method === "GET" || event.request.method === "HEAD"
            ? undefined
            : await event.request.arrayBuffer(),
        redirect: "manual",
    });
};
