import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/data-source-form.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { sourceDefaults, sourceForm } = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);

test("CSV source sends multipart file, knowledge base and required indices", () => {
    const file = new File(["title,content,url\nx,y,z"], "sample.csv", { type: "text/csv" });
    const form = sourceForm("7", "csv", sourceDefaults(), file);
    assert.equal(form.get("knowledge_base"), "7");
    assert.equal(form.get("original_csv").name, "sample.csv");
    assert.equal(form.get("title_index_col"), "0");
    assert.equal(form.get("content_index_col"), "1");
    assert.equal(form.get("url_index_col"), "2");
    assert.equal(form.get("csv_header"), "true");
    assert.equal(form.has("original_pdf"), false);
    assert.equal(form.has("original_url"), false);
});

test("editing URL or PDF never clears the existing upload by omission", () => {
    const url = sourceForm("8", "url", { ...sourceDefaults(), original_url: "https://example.org" }, null);
    assert.equal(url.get("original_url"), "https://example.org");
    assert.equal(url.get("splitter"), "sentences");
    assert.equal(url.get("chunk_size"), "128");
    assert.equal(url.has("original_pdf"), false);
    const pdf = sourceForm("8", "pdf", sourceDefaults(), null);
    assert.equal(pdf.get("strategy"), "no_parsing");
    assert.equal(pdf.has("original_pdf"), false);
});
