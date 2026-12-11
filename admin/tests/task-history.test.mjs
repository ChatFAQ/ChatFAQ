import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/task-history.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { taskDate, taskDuration, taskListUrl, taskStateGroup } = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);

test("direct task links omit pagination because backend filters after slicing", () => {
    assert.equal(taskListUrl("one/two"), "/back/api/language-model/tasks/?task_id=one%2Ftwo");
    assert.equal(taskListUrl(undefined, 20, 40, "creation_time_ms"),
        "/back/api/language-model/tasks/?limit=20&offset=40&ordering=creation_time_ms");
});

test("task durations and detailed Ray status colors follow the Vue contract", () => {
    const start = "2026-12-10T10:00:00.000";
    assert.equal(taskDuration(start, "2026-12-10T10:00:02.500"), "2.5 s");
    assert.equal(taskDuration(1_796_896_800_000, 1_796_896_802_500), "2.5 s");
    assert.equal(taskDate(1_796_896_800_000)?.getTime(), 1_796_896_800_000);
    assert.equal(taskDate("invalid"), null);
    assert.equal(taskDuration(start, null), "");
    assert.equal(taskDuration(start, "2026-12-09T10:00:00.000"), "");
    assert.deepEqual(["FINISHED", "RUNNING_IN_RAY_GET", "PENDING_ARGS_FETCH", "FAILED"]
        .map(taskStateGroup), ["finished", "running", "waiting", "failed"]);
});
