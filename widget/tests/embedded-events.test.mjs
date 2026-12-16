import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

async function load(path) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { embeddedEventHandler } = await load("../src/lib/widget/embedded-events.ts");
const { isMobileLandscape } = await load("../src/lib/widget/viewport.ts");
const frame = {};

test("iframe follow-ups require the exact frame and origin and fire only once", () => {
    const followUps = [];
    const handler = embeddedEventHandler(frame, "https://form.test",
        true, ["Merci !"], () => {}, (messages) => followUps.push(messages));
    // The CMS form includes its identity; it must not prevent the widget from accepting the event.
    const event = { source: frame, origin: "https://form.test",
        data: { type: "chatbot:showIframeMessages", formId: 42, formSlug: "formulaire-chatbot" } };
    handler({ ...event, source: {} });
    handler({ ...event, origin: "https://evil.test" });
    assert.deepEqual(followUps, []);
    handler(event);
    handler(event);
    assert.deepEqual(followUps, [["Merci !"]]);
});

test("dynamic sizing accepts finite values only from the active iframe", () => {
    const sizes = [];
    const handler = embeddedEventHandler(frame, "https://form.test",
        true, [], (height, width) => sizes.push([height, width]), () => {});
    handler({ source: {}, origin: "https://form.test",
        data: { type: "chatbot:resize", height: 210 } });
    handler({ source: frame, origin: "https://form.test",
        data: { type: "chatbot:resize", height: 210, width: Infinity } });
    assert.deepEqual(sizes, [[210, undefined]]);
    const disabled = embeddedEventHandler(frame, "https://form.test",
        false, [], (height) => sizes.push([height]), () => {});
    disabled({ source: frame, origin: "https://form.test",
        data: { type: "chatbot:resize", height: 123 } });
    assert.equal(sizes.length, 1);
});

test("the optional landscape rule excludes portrait and wide desktops", () => {
    assert.equal(isMobileLandscape(844, 390), true);
    assert.equal(isMobileLandscape(932, 430), true);
    assert.equal(isMobileLandscape(390, 844), false);
    assert.equal(isMobileLandscape(1280, 720), false);
    assert.equal(isMobileLandscape(900, 700), false);
});

test("the widget connects the iframe contract and replaces the panel only when opted in", () => {
    const embedded = readFileSync(new URL("../src/lib/widget/EmbeddedMessage.svelte", import.meta.url), "utf8");
    const candidate = readFileSync(new URL("../src/lib/widget/Candidate.svelte", import.meta.url), "utf8");
    assert.match(embedded, /onload=\{requestHeight\}/);
    assert.match(embedded, /postMessage\("heightRequest", new URL\(url\)\.origin\)/);
    assert.match(candidate, /onFollowUp=\{\(texts\) => showIframeMessages\(messageRenderKey\(message, index\), texts\)\}/);
    assert.match(candidate, /entry\.iframe_source_stack_id === sourceId/);
    assert.match(candidate, /dynamicHeight=\{iframeConfig\.dynamicHeight === true\}/);
    assert.match(candidate, /blockMobileLandscape = options\.blockMobileLandscape === true/);
    assert.match(candidate, /\{#if landscapeBlocked\}[\s\S]*role="alert"/);
});
