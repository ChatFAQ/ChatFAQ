import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/widget/visible-layers.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { visibleLayers } = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);

test("hidden tools and broker control layers do not mask text in a mixed stack", () => {
    const stack = [
        { type: "tool_use", payload: { name: "lookup" } },
        { type: "gtm_tag" },
        { type: "showIframeFullScreen" },
        { type: "text", payload: { content: "Answer" } },
    ];
    assert.deepEqual(visibleLayers(stack, [], false), [stack[3]]);
    assert.deepEqual(visibleLayers(stack.slice(0, 1), [], false), []);
    assert.deepEqual(visibleLayers(stack, [], true), [stack[0], stack[3]]);
    assert.deepEqual(visibleLayers(stack, ["text"], true), [stack[0]]);
});
