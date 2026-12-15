import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Embed snippets must serve this source tree's Svelte build, not a stale npm Vue bundle.
const source = fileURLToPath(new URL("../../widget/dist/", import.meta.url));
const target = fileURLToPath(new URL("../static/widget/", import.meta.url));
await mkdir(target, { recursive: true });
// Vite emits CSS separately; external embeds must receive the same styles as Admin previews.
for (const name of ["chatfaq-widget.umd.js", "chatfaq-widget.css"]) {
    await copyFile(`${source}${name}`, `${target}${name}`);
}
