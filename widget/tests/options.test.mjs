import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/widget/options.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { optionNames, resolveWidgetOptions } = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);

test("the public embed contract retains the original Vue options", () => {
    for (const name of ["fullScreen", "onlyChat", "fitToParent", "startSmallMode",
        "startWithHistoryClosed", "stickInputPrompt", "splitScreenIframe",
        "customCss", "lang", "previewMode", "allowAttachments", "enableLogout",
        "speechRecognitionBeep", "notRenderableStackTypes"]) {
        assert.ok(optionNames.includes(name), `missing ${name}`);
    }
});

test("embed options preserve Vue's truthy scalar and server-priority JSON merge", () => {
    assert.deepEqual(resolveWidgetOptions(
        { hide_sources: true, speech_recognition: false, title: "Server" },
        { hideSources: "false", speechRecognition: "", title: "Embed" },
    ), { hideSources: true, speechRecognition: true, title: "Embed" });
    assert.deepEqual(resolveWidgetOptions(
        { custom_i_framed_msgs: { report: { src: "server" } }, not_renderable_stack_types: ["hidden"] },
        { customIFramedMsgs: '{"report":{"src":"embed"},"new":{"src":"extra"}}',
            notRenderableStackTypes: '["visible"]', fullScreen: "false" },
    ), {
        customIFramedMsgs: { report: { src: "server" }, new: { src: "extra" } },
        notRenderableStackTypes: ["hidden"],
        fullScreen: false,
    });
});

test("direct embeds and JSON options work without a backend widget", () => {
    assert.deepEqual(resolveWidgetOptions({}, {
        initialConversationMetadata: '{"origin":"site"}',
        customIFramedMsgs: '{"report":{"src":"https://example.test"}}',
        notRenderableStackTypes: '["gtm_tag"]',
    }), {
        initialConversationMetadata: { origin: "site" },
        customIFramedMsgs: { report: { src: "https://example.test" } },
        notRenderableStackTypes: ["gtm_tag"],
    });
});

test("invalid JSON option shapes fail explicitly", () => {
    assert.throws(() => resolveWidgetOptions({}, { notRenderableStackTypes: "{}" }), /must be an array/);
    assert.throws(() => resolveWidgetOptions({}, { customIFramedMsgs: "[]" }), /must be an object/);
});

test("state override JSON is decoded before adding it to the broker URL", () => {
    assert.deepEqual(resolveWidgetOptions({}, { stateOverride: '"running"' }), { stateOverride: "running" });
    assert.deepEqual(resolveWidgetOptions({}, { stateOverride: '{"next":"running"}' }), {
        stateOverride: { next: "running" },
    });
});
