import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Embed snippets must serve this source tree's Svelte build, not a stale npm Vue bundle.
const widget = fileURLToPath(new URL("../widget-package/dist/chatfaq-widget.umd.js", import.meta.url));
const target = fileURLToPath(new URL("../static/widget/chatfaq-widget.umd.js", import.meta.url));
await mkdir(fileURLToPath(new URL("../static/widget/", import.meta.url)), { recursive: true });
await copyFile(widget, target);
