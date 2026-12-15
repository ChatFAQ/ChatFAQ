import adapter from "@sveltejs/adapter-node";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** Keep the standalone widget demo deployable without the Admin application. */
export default {
    preprocess: vitePreprocess(),
    kit: { adapter: adapter() },
};
