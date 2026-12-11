import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

/** Separate, opt-in browser bundle. The default Vue embed remains unchanged. */
export default defineConfig({
    plugins: [svelte()],
    build: {
        outDir: "static/widget/svelte",
        emptyOutDir: true,
        lib: {
            entry: "src/lib/widget-embed.ts",
            name: "ChatfaqSvelteWidget",
            formats: ["iife"],
            fileName: () => "chatfaq-svelte-widget.js",
            cssFileName: "chatfaq-svelte-widget",
        },
    },
});
