import { env } from "$env/dynamic/private";
import type { RequestEvent } from "@sveltejs/kit";
import makeApiClient from "$lib/api";
import { ApiError, type User } from "$lib/client";

export interface AuthState {
    user: User | null;
    authUnavailable: boolean;
}

/**
 * One authentication lookup per request. Layouts share the promise, so
 * /back/api/people/people/ is called at most once.
 */
export function createAuthStateGetter({
    fetch,
    cookies,
    url,
}: Pick<RequestEvent, "fetch" | "cookies" | "url">): () => Promise<AuthState> {
    let authStatePromise: Promise<AuthState> | undefined;

    /** A browser restart drops the session token but retains the backend-issued remember cookie. */
    async function restoreRememberedSession(): Promise<boolean> {
        const remembered = cookies.get("rememberme");
        if (!remembered) return false;
        const endpoint = new URL("/back/api/login/", env.API_URL || "http://127.0.0.1:8000");
        const response = await fetch(endpoint, {
            method: "POST",
            headers: {
                Cookie: `rememberme=${encodeURIComponent(remembered)}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ rememberme: true }),
        });
        if (!response.ok) return false;
        const { token } = await response.json();
        if (typeof token !== "string" || !token) return false;
        const secure = url.protocol === "https:";
        const issued = response.headers.getSetCookie().find((header) => header.startsWith("rememberme="));
        const value = issued?.match(/^rememberme=([^;]+)/)?.[1]?.replace(/^"|"$/g, "");
        if (!value) return false;
        cookies.set("rememberme", decodeURIComponent(value.replace(/\+/g, "%20")), {
            path: "/",
            maxAge: 60 * 60 * 24 * 30,
            httpOnly: true,
            sameSite: "lax",
            secure,
        });
        cookies.set("token", token, { path: "/", httpOnly: false, sameSite: "lax", secure });
        return true;
    }

    return () => {
        authStatePromise ??= (async () => {
            const api = makeApiClient({ fetch, cookies });
            try {
                if (!cookies.get("token") && cookies.get("rememberme")) {
                    await restoreRememberedSession();
                }
                const user = await api.me.getCurrentUser();
                return { user, authUnavailable: false };
            } catch (error) {
                if (error instanceof ApiError && error.status < 500) {
                    let restored = false;
                    if (cookies.get("token") && cookies.get("rememberme")) {
                        try {
                            restored = await restoreRememberedSession();
                        } catch {
                            // A failed refresh must not make an invalid token valid.
                        }
                    }
                    if (restored) {
                        try {
                            return { user: await api.me.getCurrentUser(), authUnavailable: false };
                        } catch {
                            // An invalid remember cookie must not authenticate anyone.
                        }
                    }
                    return { user: { is_authenticated: false }, authUnavailable: false };
                }
                return { user: null, authUnavailable: true };
            }
        })();
        return authStatePromise;
    };
}
