import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/intent-urls.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { intentReferencesUrl, intentsListUrl, intentTaskUrl } = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);

test("intent tabs preserve the backend's suggested filter and Vue reference routes", () => {
    assert.equal(intentsListUrl(false, "42", "hello world", 50),
        "/back/api/language-model/intents/?suggested_intent=false&limit=50&offset=50&knowledge_base__id=42&search=hello+world");
    assert.equal(intentsListUrl(true),
        "/back/api/language-model/intents/?suggested_intent=true&limit=50&offset=0");
    assert.equal(intentReferencesUrl(false, "7"),
        "/back/api/language-model/knowledge-items/?intent__id=7&limit=0&offset=0");
    assert.equal(intentReferencesUrl(true, "8"),
        "/back/api/broker/messages/?intent__id=8&limit=0&offset=0");
});

test("intent tasks require a selected knowledge base", () => {
    assert.throws(() => intentTaskUrl(false, ""));
    assert.equal(intentTaskUrl(false, "5"),
        "/back/api/language-model/intents/5/generate-intents/?generate_titles=1");
    assert.equal(intentTaskUrl(true, "5"),
        "/back/api/language-model/intents/5/suggest-intents/?generate_titles=1");
});
