import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/widget/composer.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { recalledPrompt } = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);

const messages = [
    { sender: { type: "human" }, stack: [{ type: "message", payload: { content: "first" } }] },
    { sender: { type: "bot" }, stack: [{ type: "text", payload: { content: "answer" } }] },
    { sender: { type: "human" }, stack: [{ type: "file", payload: { name: "upload.pdf" } }] },
    { sender: { type: "human" }, stack: [{ type: "message", payload: { content: "second\nline" } }] },
];

test("up/down recall only human text, including multiline prompts", () => {
    const newest = recalledPrompt(messages, -1, "previous");
    assert.deepEqual(newest, { index: 3, text: "second\nline" });
    const older = recalledPrompt(messages, newest.index, "previous");
    assert.deepEqual(older, { index: 0, text: "first" });
    assert.deepEqual(recalledPrompt(messages, older.index, "next"), newest);
});

test("recall leaves the current draft unchanged when there is no matching turn", () => {
    assert.equal(recalledPrompt(messages, 0, "previous"), null);
    assert.equal(recalledPrompt(messages, 3, "next"), null);
    assert.equal(recalledPrompt(messages, -1, "next"), null);
    assert.equal(recalledPrompt([], -1, "previous"), null);
});
