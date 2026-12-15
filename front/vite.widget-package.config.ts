import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

/** Build the canonical npm package entry without the SvelteKit application. */
export default defineConfig({
    plugins: [svelte()],
    build: {
        target: "es2018",
        outDir: "widget-package/dist",
        emptyOutDir: true,
        lib: {
            entry: "src/lib/widget-embed.ts",
            name: "ChatFAQWidget",
            formats: ["es", "umd"],
            fileName: (format) => format === "es" ? "chatfaq-widget.mjs" : "chatfaq-widget.umd.js",
            cssFileName: "chatfaq-widget",
        },
    },
});
