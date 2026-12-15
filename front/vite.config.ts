import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

/** Keep the browser on one origin so the existing widget can reach Django and its WebSocket. */
export default defineConfig({
    plugins: [sveltekit()],
    server: {
        proxy: {
            "/back": {
                target: process.env.API_URL || "http://127.0.0.1:8000",
                changeOrigin: true,
                ws: true,
            },
        },
    },
});
