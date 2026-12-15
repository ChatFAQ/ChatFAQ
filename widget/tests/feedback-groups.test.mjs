import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/widget/feedback-groups.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { groupFeedback } = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);

function message(id, type, merge = false) {
    return {
        id, stack_id: String(id), sender: { type: "bot" },
        stack: [{ type, payload: { merge_to_prev: merge } }],
    };
}

test("merged controls attach to their last non-feedback target with original IDs", () => {
    const result = groupFeedback([
        message(1, "message"), message(2, "thumbs_rating", true),
        message(3, "star_rating", true), message(4, "message"),
        message(5, "text_feedback", true),
    ]);
    assert.deepEqual([...result.attached], [1, 2, 4]);
    assert.deepEqual(result.byTarget.get(0)?.map(({ source, target, type }) => [source, target, type]), [
        [2, 1, "thumbs_rating"], [3, 1, "star_rating"],
    ]);
    assert.deepEqual(result.byTarget.get(3)?.map(({ source, target }) => [source, target]), [[5, 4]]);
});

test("standalone feedback, mixed stacks and missing IDs remain independent", () => {
    const mixed = message(7, "thumbs_rating", true);
    mixed.stack.push({ type: "text", payload: { merge_to_prev: true } });
    const result = groupFeedback([
        message(1, "message"), message(2, "thumbs_rating"),
        mixed, message(undefined, "star_rating", true),
    ]);
    assert.equal(result.attached.size, 0);
    assert.equal(result.byTarget.size, 0);
});

test("legacy no-details thumbs attach to the answer without changing later feedback targets", () => {
    const result = groupFeedback([
        message(1, "message"), message(2, "thumbs_rating_without_details", true),
        message(3, "star_rating", true),
        message(4, "message"), message(5, "thumbs_rating_without_details"),
        message(6, "thumbs_rating", true),
    ]);
    assert.deepEqual([...result.attached], [1, 2, 5]);
    assert.deepEqual(result.byTarget.get(0)?.map(({ source, target, type }) => [source, target, type]), [
        [2, 1, "thumbs_rating_without_details"], [3, 1, "star_rating"],
    ]);
    assert.deepEqual(result.byTarget.get(3)?.map(({ source, target, type }) => [source, target, type]), [
        [6, 4, "thumbs_rating"],
    ]);
});
