import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const view = readFileSync(new URL("../src/lib/components/ResourceView.svelte", import.meta.url), "utf8");
const copier = readFileSync(new URL("../scripts/copy-widget.mjs", import.meta.url), "utf8");

test("generated external embed loads both the JS and its separate stylesheet", () => {
    assert.match(view, /<link rel="stylesheet" href="\$\{origin\}\/widget\/chatfaq-widget\.css">/);
    assert.match(view, /<script src="\$\{origin\}\/widget\/chatfaq-widget\.umd\.js">/);
    assert.match(copier, /"chatfaq-widget\.umd\.js", "chatfaq-widget\.css"/);
});
