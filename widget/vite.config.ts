import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

/** Proxy Django HTTP and WebSocket traffic while developing the widget demo. */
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
