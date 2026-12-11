import { copyFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const widgetDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const frontDir = resolve(widgetDir, "../front");

// Build from source rather than shipping a stale Svelte artifact alongside Vue.
// In a fresh checkout the frontend dependencies are not installed with widget/.
// Ignore install scripts here: front/ links this very package as a local dependency.
if (!existsSync(resolve(frontDir, "node_modules/.bin/vite"))) {
    execFileSync("pnpm", ["install", "--frozen-lockfile", "--ignore-scripts"], {
        cwd: frontDir, stdio: "inherit",
    });
}
execFileSync("pnpm", ["run", "build:widget"], { cwd: frontDir, stdio: "inherit" });
const destination = resolve(widgetDir, "dist");
await mkdir(destination, { recursive: true });
for (const name of ["chatfaq-widget.mjs", "chatfaq-widget.umd.js", "chatfaq-widget.css"]) {
    await copyFile(resolve(frontDir, "widget-package/dist", name), resolve(destination, name));
}
