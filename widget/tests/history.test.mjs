import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/widget/history.ts", import.meta.url), "utf8");
const candidate = readFileSync(new URL("../src/lib/widget/Candidate.svelte", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { mergeHistory, messageRenderKey, waitingForReply } = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);
const feedbackSource = readFileSync(new URL("../src/lib/widget/feedback-groups.ts", import.meta.url), "utf8");
const feedbackOutput = ts.transpileModule(feedbackSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { groupFeedback } = await import(
    `data:text/javascript;base64,${Buffer.from(feedbackOutput).toString("base64")}`
);

function message(stack_id, content) {
    return {
        stack_id, stack: [{ type: "text", payload: { content } }],
        sender: { type: "bot" },
    };
}

test("a delayed history response cannot discard a new broker message", () => {
    assert.deepEqual(mergeHistory([message("old", "saved")], [message("live", "new")])
        .map((entry) => entry.stack_id), ["old", "live"]);
});

test("streamed updates win over an older snapshot of the same stack", () => {
    assert.deepEqual(mergeHistory(
        [message("shared", "stale"), message("old", "saved")],
        [message("shared", "newer"), message("live", "last")],
    ).map((entry) => entry.stack[0].payload.content), ["newer", "saved", "last"]);
});

test("legacy messages without stack IDs keep distinct, stable database keys on reload", () => {
    const first = { ...message(null, "first question"), id: 11, sender: { type: "human" } };
    const second = { ...message(null, "second question"), id: 12, sender: { type: "human" } };
    const saved = [first, second, message("answer", "old chunk"), message("answer", "finished")];
    const merged = mergeHistory(saved, []);
    assert.deepEqual(merged.map((entry, index) => messageRenderKey(entry, index)),
        ["id:11", "id:12", "stack:answer"]);
    assert.deepEqual(merged.map((entry) => entry.stack[0].payload.content),
        ["first question", "second question", "finished"]);
    assert.deepEqual(mergeHistory(saved, [message("answer", "live update")])
        .map((entry) => entry.stack[0].payload.content),
        ["first question", "second question", "live update"]);
});

test("reopening history blocks a second send until the bot finishes", () => {
    const human = { ...message("human", "question"), sender: { type: "human" }, last: true };
    const partial = { ...message("bot", "loading"), last: false };
    const chunk = { ...message("bot", "streaming"), last: true, last_chunk: false };
    const done = { ...message("bot", "answer"), last: true, last_chunk: true };
    assert.equal(waitingForReply([]), false);
    assert.equal(waitingForReply([human]), true);
    assert.equal(waitingForReply([human, partial]), true);
    assert.equal(waitingForReply([human, chunk]), true);
    assert.equal(waitingForReply([human, done]), false);
    assert.equal(waitingForReply([human, { ...message("bot", "unknown"), last: undefined }]), true);
});

test("the three-dot reply bubble follows pending turns, not initial loading or failures", () => {
    assert.match(candidate, /\{#if awaitingReply && connected && !busy && !restoringHistory && !conversationClosed && !error\}/);
    assert.match(candidate, /<div class="reply-indicator" role="status">[\s\S]*?widgetText\(language, "waitingforreply"\)[\s\S]*?<span class="reply-dots" aria-hidden="true">/);
    assert.match(candidate, /@keyframes reply-dots/);
    assert.match(candidate, /--chatfaq-color-loader-light/);
    assert.match(candidate, /--chatfaq-color-loader-dark/);
    assert.match(candidate, /@media \(prefers-reduced-motion: reduce\) \{ \.reply-dots \{ animation: none; \} \}/);
});

test("reopened legacy feedback keeps its database source and answer target", () => {
    const saved = [
        { ...message("answer", "saved answer"), id: 21 },
        { ...message("legacy-feedback", ""), id: 22,
            stack: [{ type: "thumbs_rating_without_details", payload: { merge_to_prev: true } }] },
    ];
    const restored = mergeHistory(saved, []);
    assert.deepEqual(restored.map((entry, index) => messageRenderKey(entry, index)),
        ["stack:answer", "stack:legacy-feedback"]);
    assert.deepEqual(groupFeedback(restored).byTarget.get(0)?.map(({ source, target, type }) =>
        [source, target, type]), [[22, 21, "thumbs_rating_without_details"]]);
    assert.deepEqual([...groupFeedback(restored).attached], [1]);
});
