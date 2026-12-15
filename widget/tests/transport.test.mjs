import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

// Transpile the headless module without a DOM runner or a second bundler.
const source = readFileSync(new URL("../src/lib/widget/transport.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const {
    ChatTransport, deleteConversations, downloadConversations, loadFeedback,
    renameConversation, saveConversationFeedback, saveFeedback, saveFeedbackData,
} = await import(
    `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`
);
const urlSource = readFileSync(new URL("../src/lib/widget/urls.ts", import.meta.url), "utf8");
const { safeHttpUrl, iframeStackUrl, referenceImages } = await import(
    `data:text/javascript;base64,${Buffer.from(ts.transpileModule(urlSource, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText).toString("base64")}`
);
const speechSource = readFileSync(new URL("../src/lib/widget/speech.ts", import.meta.url), "utf8");
const { SpeechInput, SpeechOutput } = await import(
    `data:text/javascript;base64,${Buffer.from(ts.transpileModule(speechSource, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText).toString("base64")}`
);
const { renderMarkdown } = await import("../src/lib/widget/markdown.ts");

const connection = {
    apiOrigin: "http://localhost:3000",
    wsOrigin: "ws://localhost:3000",
    userId: "test-user",
    fsmDef: "simple_fsm",
    conversationId: "123",
    metadata: {},
};

class FakeSocket {
    static OPEN = 1;
    static instances = [];
    readyState = 0;
    sent = [];
    onopen = null;
    onmessage = null;
    onclose = null;

    constructor(url) {
        this.url = url;
        FakeSocket.instances.push(this);
    }

    send(value) {
        this.sent.push(JSON.parse(value));
    }

    close() {
        this.readyState = 3;
        this.onclose?.({ code: 1000, reason: "" });
    }
}

test("sends a Vue-compatible message to the real broker URL", (t) => {
    const previous = globalThis.WebSocket;
    globalThis.WebSocket = FakeSocket;
    t.after(() => (globalThis.WebSocket = previous));
    FakeSocket.instances.length = 0;
    const statuses = [];
    const transport = new ChatTransport(connection, () => {}, (value) => statuses.push(value), () => {});
    transport.connect();
    const socket = FakeSocket.instances[0];
    assert.match(socket.url, /^ws:\/\/localhost:3000\/back\/ws\/broker\/123\/simple_fsm\/test-user\/\?metadata=/);
    socket.readyState = 1;
    socket.onopen();
    transport.sendText("Hello");
    transport.reset("42");
    assert.equal(socket.sent[0].stack[0].payload.content, "Hello");
    assert.deepEqual(socket.sent[1], { reset: "42" });
    assert.equal(socket.sent[0].sender.type, "human");
    assert.ok(socket.sent[0].stack_id);
    assert.deepEqual(statuses, [false, true]);
    transport.dispose();
});

test("conversation feedback uses Cawl's public conversation ID and the existing auth contract", async (t) => {
    const previous = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
        calls.push({ url, init });
        return { ok: true, status: 201 };
    };
    t.after(() => (globalThis.fetch = previous));
    await saveConversationFeedback({ ...connection, token: "test-token" }, "public-42",
        ["rag_error"], "Test comment");
    assert.equal(calls[0].url, "http://localhost:3000/back/api/broker/conversation-feedback/");
    assert.deepEqual(JSON.parse(calls[0].init.body), {
        conversation_id: "public-42", tags: ["rag_error"], comment: "Test comment",
    });
    assert.equal(calls[0].init.headers.get("Authorization"), "Token test-token");
    globalThis.fetch = async () => ({ ok: false, status: 503 });
    await assert.rejects(saveConversationFeedback(connection, "public-42", ["rag_error"], ""), /503/);
});

test("switch and dispose close sockets without leaving reconnect timers", async (t) => {
    const previous = globalThis.WebSocket;
    globalThis.WebSocket = FakeSocket;
    t.after(() => (globalThis.WebSocket = previous));
    FakeSocket.instances.length = 0;
    const transport = new ChatTransport(connection, () => {}, () => {}, () => {});
    transport.connect();
    const first = FakeSocket.instances[0];
    transport.switchConversation("456");
    assert.equal(first.readyState, 3);
    assert.equal(FakeSocket.instances.length, 2);
    assert.match(FakeSocket.instances[1].url, /\/456\/simple_fsm\//);
    transport.dispose();
    assert.equal(FakeSocket.instances[1].readyState, 3);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    assert.equal(FakeSocket.instances.length, 2);
});

test("retries network closures but never retries authentication failures", async (t) => {
    const previous = globalThis.WebSocket;
    globalThis.WebSocket = FakeSocket;
    t.after(() => (globalThis.WebSocket = previous));
    FakeSocket.instances.length = 0;
    const errors = [];
    const transport = new ChatTransport(connection, () => {}, () => {}, (error) => errors.push(error));
    transport.connect();
    FakeSocket.instances[0].onclose({ code: 1006, reason: "" });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    assert.equal(FakeSocket.instances.length, 2);
    FakeSocket.instances[1].onclose({ code: 3000, reason: "Authentication failed" });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    assert.equal(FakeSocket.instances.length, 2);
    assert.deepEqual(errors, ["Authentication failed"]);
    transport.dispose();
});

test("reports an unavailable chat service when the broker closes without a reason", (t) => {
    const previous = globalThis.WebSocket;
    globalThis.WebSocket = FakeSocket;
    t.after(() => (globalThis.WebSocket = previous));
    FakeSocket.instances.length = 0;
    const errors = [];
    const transport = new ChatTransport(connection, () => {}, () => {}, (error) => errors.push(error));
    transport.connect();
    FakeSocket.instances[0].onclose({ code: 4000, reason: "" });
    assert.deepEqual(errors, ["Chat service unavailable"]);
    transport.dispose();
});

test("feedback preserves source, target and POST/PATCH semantics", async (t) => {
    const previous = globalThis.fetch;
    t.after(() => (globalThis.fetch = previous));
    const calls = [];
    globalThis.fetch = async (url, options) => {
        calls.push({ url: String(url), options });
        return new Response(JSON.stringify({ id: 8, feedback_data: { thumb_value: "negative" }, results: [] }), {
            headers: { "Content-Type": "application/json" },
        });
    };
    const auth = { ...connection, token: "test-only" };
    await saveFeedback(auth, 10, 9, "negative", "  Incorrect  ", ["irrelevant"]);
    assert.equal(calls[0].options.method, "POST");
    assert.equal(calls[0].options.headers.get("Authorization"), "Token test-only");
    assert.deepEqual(JSON.parse(calls[0].options.body), {
        message_source: 10,
        message_target: 9,
        feedback_data: {
            thumb_value: "negative",
            feedback_comment: "Incorrect",
            feedback_comment_selection: ["irrelevant"],
        },
    });
    await saveFeedback(auth, 10, 9, "positive", "", [], 8);
    assert.match(calls[1].url, /\/user-feedback\/8\/$/);
    assert.equal(calls[1].options.method, "PATCH");
    await loadFeedback(auth, 10);
    assert.match(calls[2].url, /message_source=10/);
});

test("history writes use database IDs and downloads preserve the server filename", async (t) => {
    const previous = globalThis.fetch;
    t.after(() => (globalThis.fetch = previous));
    const calls = [];
    globalThis.fetch = async (url, options) => {
        calls.push({ url: String(url), options });
        if (String(url).endsWith("/download/")) {
            return new Response("history", { headers: {
                "Content-Disposition": 'attachment; filename="conversation.zip"',
            } });
        }
        return new Response(null, { status: options.method === "DELETE" ? 204 : 200 });
    };
    const auth = { ...connection, token: "test-only" };
    await renameConversation(auth, 42, "Renamed");
    await deleteConversations(auth, [42, 43]);
    const archive = await downloadConversations(auth, [42, 43]);
    assert.deepEqual(calls.map(({ url, options }) => [url, options.method]), [
        ["http://localhost:3000/back/api/broker/conversations/42/", "PATCH"],
        ["http://localhost:3000/back/api/broker/conversations/42/", "DELETE"],
        ["http://localhost:3000/back/api/broker/conversations/43/", "DELETE"],
        ["http://localhost:3000/back/api/broker/conversations/42,43/download/", "POST"],
    ]);
    assert.deepEqual(JSON.parse(calls[0].options.body), { name: "Renamed" });
    assert.equal(calls[3].options.headers.get("Authorization"), "Token test-only");
    assert.equal(archive.filename, "conversation.zip");
    assert.equal(await archive.blob.text(), "history");
});

test("star ratings and comments use Vue's feedback_data contract", async (t) => {
    const previous = globalThis.fetch;
    t.after(() => (globalThis.fetch = previous));
    const calls = [];
    globalThis.fetch = async (_url, options) => {
        calls.push(JSON.parse(options.body));
        return new Response(JSON.stringify({ id: 9 }), {
            headers: { "Content-Type": "application/json" },
        });
    };
    await saveFeedbackData(connection, 11, 10, { star_rating: 3, star_rating_max: 5 });
    await saveFeedbackData(connection, 12, 10, { feedback_comment: "Clear answer" });
    assert.deepEqual(calls.map((body) => body.feedback_data), [
        { star_rating: 3, star_rating_max: 5 },
        { feedback_comment: "Clear answer" },
    ]);
    assert.deepEqual(calls.map((body) => body.message_source), [11, 12]);
});

test("uploads allowed files to signed URLs before notifying the broker", async (t) => {
    const previousSocket = globalThis.WebSocket;
    const previousFetch = globalThis.fetch;
    t.after(() => {
        globalThis.WebSocket = previousSocket;
        globalThis.fetch = previousFetch;
    });
    globalThis.WebSocket = FakeSocket;
    FakeSocket.instances.length = 0;
    const uploads = [];
    globalThis.fetch = async (url, options) => {
        uploads.push({ url, options });
        return new Response(null, { status: 200 });
    };
    const transport = new ChatTransport(connection, () => {}, () => {}, () => {});
    transport.connect();
    FakeSocket.instances[0].readyState = FakeSocket.OPEN;
    const file = new File(["test"], "sample.pdf", { type: "application/pdf" });
    const request = {
        max_files: 1,
        files: {
            pdf: {
                max_size: 100,
                presigned_urls: ["https://storage.example/upload"],
                s3_paths: ["documents/sample.pdf"],
                content_type: "application/pdf",
            },
        },
    };
    await assert.rejects(transport.sendFiles([new File(["bad"], "sample.exe")], request), /not allowed/);
    assert.equal(uploads.length, 0);
    const message = await transport.sendFiles([file], request);
    assert.equal(uploads[0].url, "https://storage.example/upload");
    assert.equal(uploads[0].options.method, "PUT");
    assert.equal(message.stack[0].type, "file_uploaded");
    assert.deepEqual(FakeSocket.instances[0].sent[0].stack[0].payload.files, [
        { name: "sample.pdf", s3_path: "documents/sample.pdf" },
    ]);
    transport.dispose();
});

test("switching conversations cancels an in-flight upload", async (t) => {
    const previousSocket = globalThis.WebSocket;
    const previousFetch = globalThis.fetch;
    t.after(() => {
        globalThis.WebSocket = previousSocket;
        globalThis.fetch = previousFetch;
    });
    globalThis.WebSocket = FakeSocket;
    FakeSocket.instances.length = 0;
    globalThis.fetch = (_url, options) => new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });
    const transport = new ChatTransport(connection, () => {}, () => {}, () => {});
    transport.connect();
    FakeSocket.instances[0].readyState = FakeSocket.OPEN;
    const pending = transport.sendFiles([new File(["ok"], "sample.pdf")], {
        files: { pdf: {
            max_size: 100,
            presigned_urls: ["https://storage.example/upload"],
            s3_paths: ["documents/sample.pdf"],
        } },
    });
    transport.switchConversation("456");
    await assert.rejects(pending, /AbortError/);
    assert.equal(FakeSocket.instances[0].sent.length, 0);
    assert.equal(FakeSocket.instances[1].sent.length, 0);
    transport.dispose();
});

test("downloads and custom frames reject active URLs and preserve the message stack", () => {
    const origin = "https://chat.example";
    assert.equal(safeHttpUrl("javascript:alert(1)", origin), null);
    assert.equal(safeHttpUrl("data:text/html,hi", origin), null);
    assert.equal(safeHttpUrl("/report.pdf", origin), "https://chat.example/report.pdf");
    const stack = [{ type: "chart", payload: { count: 2 } }];
    const frame = iframeStackUrl("/graph?view=compact", stack, origin);
    assert.equal(iframeStackUrl("javascript:alert(1)", stack, origin), null);
    assert.equal(new URL(frame).searchParams.get("view"), "compact");
    assert.deepEqual(JSON.parse(new URL(frame).searchParams.get("stack")), stack);
});

test("reference gallery matches Markdown filenames to safe broker image URLs", () => {
    const images = referenceImages("![Cat](cat.png) ![Bad](bad.svg)\n![Another](next.png) ![Missing](none.png)",
        { knowledge_item_images: {
            "cat.png": "https://cdn.example/cat.png",
            "bad.svg": "javascript:alert(1)",
            "next.png": "/images/next.png",
        } }, "https://chat.example");
    assert.deepEqual(images, [
        { alt: "Cat", url: "https://cdn.example/cat.png" },
        { alt: "Another", url: "https://chat.example/images/next.png" },
    ]);
    assert.deepEqual(referenceImages("![Cat](cat.png)", null, "https://chat.example"), []);
    assert.deepEqual(referenceImages("![Cat](cat.png)", { knowledge_item_images: [] }, "https://chat.example"), []);
});

test("Markdown preserves formatting and code without executing raw HTML or active links", () => {
    const markup = renderMarkdown(
        "**bold** [docs](https://example.com) <img src=x onerror=alert(1)> [bad](javascript:alert(1))\n\n"
        + "```js\nconsole.log(1)\n```",
    );
    assert.match(markup, /<strong>bold<\/strong>/);
    assert.match(markup, /href="https:\/\/example.com"/);
    assert.doesNotMatch(markup, /<img|href="javascript:/);
    assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.match(markup, /<pre><code>/);
    assert.match(markup, /class="copy-code-button"/);
});

class FakeRecognition {
    static instances = [];
    starts = 0;
    aborts = 0;
    constructor() { FakeRecognition.instances.push(this); }
    start() { this.starts++; this.onstart?.(); }
    stop() { this.onend?.(); }
    abort() { this.aborts++; }
    result(text) {
        this.onresult?.({ results: [{ isFinal: true, 0: { transcript: text } }] });
    }
}

test("speech dictation uses the configured language, auto-sends and stops on unmount", () => {
    FakeRecognition.instances.length = 0;
    const texts = [];
    const statuses = [];
    let sends = 0;
    const speech = new SpeechInput(FakeRecognition, {
        lang: "es-ES", interim: true, autoSend: true, alwaysOn: false,
    }, (text) => texts.push(text), () => sends++, (status) => statuses.push(status), () => {});
    const recognizer = FakeRecognition.instances[0];
    assert.equal(recognizer.lang, "es-ES");
    assert.equal(recognizer.interimResults, true);
    speech.toggle();
    recognizer.result("Hola");
    speech.toggle();
    assert.deepEqual(texts, ["Hola"]);
    assert.equal(sends, 1);
    speech.dispose();
    assert.equal(recognizer.aborts, 1);
    recognizer.result("ignored");
    assert.deepEqual(texts, ["Hola"]);
    assert.deepEqual(statuses, [true, false, false]);
});

test("speech activation phrase restarts safely and denial prevents further listening", () => {
    FakeRecognition.instances.length = 0;
    const errors = [];
    const speech = new SpeechInput(FakeRecognition, {
        lang: "en-US", interim: false, autoSend: false, alwaysOn: false, phrase: "hello bot",
    }, () => {}, () => {}, () => {}, (error) => errors.push(error));
    const [transcription, activation] = FakeRecognition.instances;
    assert.equal(activation.starts, 1);
    activation.result("hello bot");
    assert.equal(transcription.starts, 1);
    transcription.onerror({ error: "not-allowed" });
    transcription.stop();
    assert.equal(activation.starts, 1);
    speech.toggle();
    assert.equal(transcription.starts, 1);
    assert.deepEqual(errors, ["Microphone access denied"]);
    speech.dispose();
    assert.equal(activation.aborts > 0, true);
});

test("speech output reads streaming deltas once, honors voice settings and cancels on teardown", () => {
    const spoken = [];
    let cancellations = 0;
    const synthesis = {
        getVoices: () => [{ voiceURI: "preferred" }],
        speak: (utterance) => spoken.push(utterance),
        cancel: () => cancellations++,
    };
    class FakeUtterance { constructor(text) { this.text = text; } }
    const output = new SpeechOutput(synthesis, FakeUtterance, {
        enabled: true, pitch: 1.2, rate: 0.9, voices: "preferred",
    });
    output.push("stack", "First sen", false);
    output.push("stack", "First sentence. Last", false);
    output.push("stack", "First sentence. Last bit", true);
    output.push("stack", "First sentence. Last bit", true);
    assert.deepEqual(spoken.map((utterance) => utterance.text), ["First sentence.", "Last bit"]);
    assert.equal(spoken[0].pitch, 1.2);
    assert.equal(spoken[0].rate, 0.9);
    assert.equal(spoken[0].voice.voiceURI, "preferred");
    output.setEnabled(false);
    assert.equal(cancellations, 1);
    output.push("other", "Do not speak.", true);
    output.dispose();
    assert.equal(cancellations, 2);
    assert.equal(spoken.length, 2);
});
