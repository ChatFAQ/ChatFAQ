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

test("Cawl-specific options accept embed flags and backend settings without affecting defaults", () => {
    for (const name of ["noMaximize", "noMenu", "noFeedbackToast", "noCopyToClipboard",
        "showIframeFullScreen", "showIframeFullScreenDelaySeconds", "enableConversationFeedback"]) {
        assert.ok(optionNames.includes(name), `missing ${name}`);
    }
    const options = resolveWidgetOptions(
        { enable_conversation_feedback: true, show_iframe_full_screen_delay_seconds: 4 },
        { noMenu: "true", noMaximize: "", noCopyToClipboard: "true", noFeedbackToast: "false" },
    );
    assert.equal(options.noMenu, true);
    assert.equal(options.noMaximize, true);
    assert.equal(options.noCopyToClipboard, true);
    assert.equal(options.noFeedbackToast, false);
    assert.equal(options.enableConversationFeedback, true);
    assert.equal(options.showIframeFullScreenDelaySeconds, 4);
    assert.equal(resolveWidgetOptions({}, {}).enableConversationFeedback, undefined);
    assert.ok(optionNames.includes("blockMobileLandscape"));
    assert.equal(resolveWidgetOptions({}, {}).blockMobileLandscape, undefined);
    assert.equal(resolveWidgetOptions({}, { blockMobileLandscape: "true" }).blockMobileLandscape, true);
    assert.equal(resolveWidgetOptions({}, { blockMobileLandscape: "false" }).blockMobileLandscape, false);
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

test("legacy backend JSON strings render configured plot messages", () => {
    const plot = { src: "https://example.test/chatfaq-chart", fullWidth: true };
    const backend = {
        custom_i_framed_msgs: JSON.stringify({ plot_message: plot }),
        initial_conversation_metadata: '{"origin":"dev2"}',
        not_renderable_stack_types: '["gtm_tag"]',
    };
    assert.deepEqual(resolveWidgetOptions(backend, {}), {
        customIFramedMsgs: { plot_message: plot },
        initialConversationMetadata: { origin: "dev2" },
        notRenderableStackTypes: ["gtm_tag"],
    });
    assert.deepEqual(resolveWidgetOptions(backend, {
        customIFramedMsgs: '{"plot_message":{"src":"https://embed.test"},"extra":{"src":"https://embed.test/extra"}}',
    }).customIFramedMsgs, { plot_message: plot, extra: { src: "https://embed.test/extra" } });
    assert.deepEqual(resolveWidgetOptions({ custom_i_framed_msgs: { plot_message: plot } }, {})
        .customIFramedMsgs, { plot_message: plot });
    assert.deepEqual(resolveWidgetOptions({ not_renderable_stack_types: null }, {})
        .notRenderableStackTypes, null);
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
    assert.throws(() => resolveWidgetOptions({ custom_i_framed_msgs: "[]" }, {}), /must be an object/);
    assert.throws(() => resolveWidgetOptions({ initial_conversation_metadata: '"{}"' }, {}), /must be an object/);
    assert.throws(() => resolveWidgetOptions({ not_renderable_stack_types: "{}" }, {}), /must be an array/);
    assert.throws(() => resolveWidgetOptions({ custom_i_framed_msgs: "not JSON" }, {}), SyntaxError);
});

test("state override JSON is decoded before adding it to the broker URL", () => {
    assert.deepEqual(resolveWidgetOptions({}, { stateOverride: '"running"' }), { stateOverride: "running" });
    assert.deepEqual(resolveWidgetOptions({}, { stateOverride: '{"next":"running"}' }), {
        stateOverride: { next: "running" },
    });
});
