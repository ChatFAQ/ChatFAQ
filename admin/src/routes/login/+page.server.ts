import { env } from "$env/dynamic/private";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const REMEMBER_DURATION_SECONDS = 60 * 60 * 24 * 30;

/** Rehydrate the login form without guessing whether the browser retained a session. */
export const load: PageServerLoad = ({ cookies }) => {
    const remembered = cookies.get("rememberme");
    const email = remembered?.match(/^[0-9a-f-]{36}-(.+)$/i)?.[1] ?? "";
    return { email, remembered: Boolean(remembered) };
};

/** Forward the backend's remember-me result: a server-side fetch does not forward Set-Cookie automatically. */
export const actions: Actions = {
    default: async ({ request, cookies, url, fetch }) => {
        const form = await request.formData();
        const email = String(form.get("email") ?? "");
        const password = String(form.get("password") ?? "");
        const remember = form.get("remember") === "on";
        const endpoint = new URL("/back/api/login/", env.API_URL || "http://127.0.0.1:8000");
        const response = await fetch(endpoint, {
            method: "POST",
            headers: {
                Authorization: `Basic ${Buffer.from(`${email}:${password}`).toString("base64")}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ rememberme: remember }),
        });

        if (!response.ok) return fail(400, { error: "Invalid email or password", email });
        const { token } = await response.json();
        const secure = url.protocol === "https:";
        if (remember) {
            const cookie = response.headers.getSetCookie().find((header) => header.startsWith("rememberme="));
            const value = cookie?.match(/^rememberme=([^;]+)/)?.[1]?.replace(/^"|"$/g, "");
            if (!value) return fail(502, { error: "Remember-me cookie was not returned by the backend", email });
            cookies.set("rememberme", decodeURIComponent(value.replace(/\+/g, "%20")), {
                path: "/",
                maxAge: REMEMBER_DURATION_SECONDS,
                httpOnly: true,
                sameSite: "lax",
                secure,
            });
        } else {
            cookies.delete("rememberme", { path: "/", secure });
        }
        cookies.set("token", token, { path: "/", httpOnly: false, sameSite: "lax", secure });
        redirect(303, "/");
    },
};
