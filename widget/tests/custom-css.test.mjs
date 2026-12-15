import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/widget/custom-css.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { scopedCustomCss } = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);

test("custom widget variables and selectors are scoped to one instance", () => {
    const css = scopedCustomCss(":root { --chatfaq-color-primary-200: red; } .candidate { color: blue; }", "candidate-test");
    assert.match(css, /^@scope \(\.candidate-host\[data-chatfaq-theme-scope="candidate-test"\]\) \{/);
    assert.match(css, /:scope\[data-chatfaq-theme-scope="candidate-test"\] \{ --chatfaq-color-primary-200: red;/);
    assert.match(css, /\.candidate \{ color: blue; \}/);
    assert.doesNotMatch(css, /:root/);
});
