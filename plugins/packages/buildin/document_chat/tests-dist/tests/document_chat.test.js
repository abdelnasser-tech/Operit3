"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const chunking_js_1 = require("../src/chunking.js");
const search_js_1 = require("../src/search.js");
const doc_chat_js_1 = require("../src/doc_chat.js");
const config_js_1 = require("../src/config.js");
const fake_runtime_js_1 = require("./support/fake_runtime.js");
const GUIDE = `# Install Guide

## Android

Install the app from the store. Enable developer options first.

## iOS

Install from TestFlight. Developer options are not needed.

# Troubleshooting

If the app crashes on launch, clear the cache and try again.
`;
(0, node_test_1.test)("chunking splits on headings, keeps section citations, and respects the size cap", () => {
    const chunks = (0, chunking_js_1.chunkDocument)("docs/guide.md", GUIDE, 200, 20);
    strict_1.default.ok(chunks.length >= 3);
    strict_1.default.ok(chunks.every((c) => c.text.length <= 200));
    strict_1.default.ok(chunks.some((c) => c.section === "Install Guide > Android"));
    strict_1.default.ok(chunks.some((c) => c.section === "Install Guide > iOS"));
    strict_1.default.ok(chunks.some((c) => c.section === "Troubleshooting"));
    strict_1.default.ok(chunks.every((c) => c.file === "docs/guide.md"));
    strict_1.default.equal((0, chunking_js_1.chunkDocument)("empty.md", "   \n\n", 200, 20).length, 0);
    strict_1.default.equal((0, chunking_js_1.chunkDocument)("one.md", "single paragraph", 200, 20).length, 1);
    // A very long paragraph is hard-split, never dropped.
    const long = (0, chunking_js_1.chunkDocument)("long.md", "word ".repeat(500), 200, 0);
    strict_1.default.ok(long.length > 1);
    strict_1.default.equal(long.map((c) => c.text).join(" ").replace(/\s+/g, " ").trim(), "word ".repeat(500).trim());
});
(0, node_test_1.test)("keyword search ranks heading matches and exact phrases above plain matches", () => {
    const chunks = (0, chunking_js_1.chunkDocument)("docs/guide.md", GUIDE, 500, 0);
    const results = (0, search_js_1.searchChunks)(chunks, "developer options", 5);
    strict_1.default.ok(results.length >= 1);
    strict_1.default.equal(results[0].chunk.section, "Install Guide > Android");
    strict_1.default.ok(results[0].snippet.toLowerCase().includes("developer"));
    strict_1.default.equal((0, search_js_1.searchChunks)(chunks, "nonexistentword", 5).length, 0);
    strict_1.default.equal((0, search_js_1.searchChunks)(chunks, "the", 2).length, 2);
    strict_1.default.deepEqual((0, search_js_1.tokenize)("Hello, HELLO world! a"), ["hello", "hello", "world"]);
    const scored = (0, search_js_1.scoreChunk)(chunks[0], ["install"], "install");
    strict_1.default.ok(scored > 0);
});
(0, node_test_1.test)("ingest collects .md/.txt recursively, skips hidden files and other extensions", async () => {
    const fake = new fake_runtime_js_1.FakeFiles();
    try {
        fake.writeFile("docs/guide.md", GUIDE);
        fake.writeFile("docs/notes.txt", "plain text notes about caching");
        fake.writeFile("docs/skip.pdf", "not a document");
        fake.writeFile("docs/.hidden.md", "hidden doc");
        fake.writeFile("docs/sub/deep.md", "# Deep\n\ndeep content here");
        const config = (0, config_js_1.defaultDocumentChatConfig)();
        const collected = await (0, doc_chat_js_1.collectDocumentFiles)(fake.files, "", (0, config_js_1.parseExtensions)(config.extensions), false);
        strict_1.default.deepEqual(collected.files.sort(), ["docs/guide.md", "docs/notes.txt", "docs/sub/deep.md"]);
        const result = await (0, doc_chat_js_1.ingestDocuments)(fake.deps, config);
        strict_1.default.equal(result.added, 3);
        strict_1.default.equal(result.updated, 0);
        strict_1.default.equal(result.skipped, 0);
        strict_1.default.ok(result.totalChunks >= 5);
        const index = await (0, doc_chat_js_1.loadIndex)(fake.deps);
        strict_1.default.equal(index.documents.length, 3);
        // Re-ingest updates instead of duplicating.
        const second = await (0, doc_chat_js_1.ingestDocuments)(fake.deps, config);
        strict_1.default.equal(second.added, 0);
        strict_1.default.equal(second.updated, 3);
        const reloaded = await (0, doc_chat_js_1.loadIndex)(fake.deps);
        strict_1.default.equal(reloaded.documents.length, 3);
        strict_1.default.equal(reloaded.chunks.filter((c) => c.file === "docs/guide.md").length, index.chunks.filter((c) => c.file === "docs/guide.md").length);
    }
    finally {
        fake.cleanup();
    }
});
(0, node_test_1.test)("search and answer cite file and section, and the model only sees retrieved passages", async () => {
    const fake = new fake_runtime_js_1.FakeFiles();
    const chat = new fake_runtime_js_1.FakeChat();
    try {
        fake.writeFile("docs/guide.md", GUIDE);
        const config = (0, config_js_1.defaultDocumentChatConfig)();
        await (0, doc_chat_js_1.ingestDocuments)(fake.deps, config);
        const index = await (0, doc_chat_js_1.loadIndex)(fake.deps);
        const results = (0, doc_chat_js_1.searchDocuments)(index, "developer options android", 5);
        strict_1.default.ok(results.length >= 1);
        strict_1.default.ok(results[0].chunk.file === "docs/guide.md");
        const answer = await (0, doc_chat_js_1.answerDocumentQuestion)(fake.deps, config, chat.chat, "How do I install on Android?", 5);
        strict_1.default.equal(answer.modelUsed, true);
        strict_1.default.equal(answer.retrieved, (0, doc_chat_js_1.searchDocuments)(index, "How do I install on Android?", 5).length);
        strict_1.default.ok(answer.retrieved >= 1);
        strict_1.default.ok(answer.citations.some((c) => c.startsWith("docs/guide.md > Install Guide > Android")));
        strict_1.default.ok(answer.answer.includes("docs/guide.md"));
        strict_1.default.ok(answer.limits.includes("keyword search"));
        // The model call received the passages and the grounding instruction.
        strict_1.default.equal(chat.lastCall?.functionType, "DOCUMENT_CHAT");
        const systemTurn = chat.lastCall?.turns.find((t) => t.kind === "SYSTEM");
        strict_1.default.ok(systemTurn?.content.includes("ONLY the passages"));
        const userTurn = chat.lastCall?.turns.find((t) => t.kind === "USER");
        strict_1.default.ok(userTurn?.content.includes("developer options"));
        // No match: no model call, honest empty answer.
        const empty = await (0, doc_chat_js_1.answerDocumentQuestion)(fake.deps, config, chat.chat, "quantum flux capacitance", 5);
        strict_1.default.equal(empty.modelUsed, false);
        strict_1.default.equal(empty.retrieved, 0);
        strict_1.default.match(empty.answer, /No ingested document matches/);
    }
    finally {
        fake.cleanup();
    }
});
(0, node_test_1.test)("answer falls back to the retrieved passages when the model call fails", async () => {
    const fake = new fake_runtime_js_1.FakeFiles();
    const chat = new fake_runtime_js_1.FakeChat();
    chat.failNext = "model unavailable";
    try {
        fake.writeFile("docs/guide.md", GUIDE);
        const config = (0, config_js_1.defaultDocumentChatConfig)();
        await (0, doc_chat_js_1.ingestDocuments)(fake.deps, config);
        const answer = await (0, doc_chat_js_1.answerDocumentQuestion)(fake.deps, config, chat.chat, "install android", 5);
        strict_1.default.equal(answer.modelUsed, false);
        strict_1.default.ok(answer.answer.includes("model unavailable"));
        strict_1.default.ok(answer.answer.includes("developer options"));
        strict_1.default.ok(answer.citations.length >= 1);
    }
    finally {
        fake.cleanup();
    }
});
(0, node_test_1.test)("remove drops a document and its chunks; context builder caps characters", async () => {
    const fake = new fake_runtime_js_1.FakeFiles();
    try {
        fake.writeFile("a.md", "# A\n\napple banana");
        fake.writeFile("b.md", "# B\n\nbanana cherry");
        const config = (0, config_js_1.defaultDocumentChatConfig)();
        await (0, doc_chat_js_1.ingestDocuments)(fake.deps, config);
        const index = await (0, doc_chat_js_1.loadIndex)(fake.deps);
        strict_1.default.equal((0, doc_chat_js_1.removeDocumentFromIndex)(index, "a.md"), true);
        strict_1.default.equal((0, doc_chat_js_1.removeDocumentFromIndex)(index, "a.md"), false);
        strict_1.default.equal(index.documents.length, 1);
        strict_1.default.ok(index.chunks.every((c) => c.file === "b.md"));
        strict_1.default.equal((0, doc_chat_js_1.searchDocuments)(index, "apple", 5).length, 0);
        strict_1.default.ok((0, doc_chat_js_1.searchDocuments)(index, "banana", 5).length >= 1);
        const results = (0, doc_chat_js_1.searchDocuments)(index, "banana cherry", 5);
        const context = (0, doc_chat_js_1.buildAnswerContext)(results, 20);
        strict_1.default.ok(context.length <= 60, "context stops adding blocks past the cap");
        strict_1.default.equal((0, doc_chat_js_1.emptyIndex)().documents.length, 0);
    }
    finally {
        fake.cleanup();
    }
});
(0, node_test_1.test)("document chat config defaults and normalization clamp invalid values", () => {
    const defaults = (0, config_js_1.defaultDocumentChatConfig)();
    strict_1.default.equal(defaults.chunkChars, 2000);
    strict_1.default.equal(defaults.chunkOverlap, 200);
    strict_1.default.equal(defaults.topK, 5);
    strict_1.default.equal(defaults.extensions, ".md,.txt");
    strict_1.default.equal(defaults.includeHiddenFiles, false);
    const normalized = (0, config_js_1.normalizeDocumentChatConfig)({
        chunkChars: 99999, chunkOverlap: -5, topK: 0, maxAnswerChars: 5, extensions: "  ", includeHiddenFiles: true,
    });
    strict_1.default.equal(normalized.chunkChars, 8000);
    strict_1.default.equal(normalized.chunkOverlap, 0);
    strict_1.default.equal(normalized.topK, 1);
    strict_1.default.equal(normalized.maxAnswerChars, 1000);
    strict_1.default.equal(normalized.extensions, ".md,.txt");
    strict_1.default.equal(normalized.includeHiddenFiles, true);
    strict_1.default.deepEqual((0, config_js_1.parseExtensions)(".MD, .txt,,.rst"), [".md", ".txt", ".rst"]);
    strict_1.default.deepEqual((0, config_js_1.normalizeDocumentChatConfig)(null), defaults);
    strict_1.default.ok(doc_chat_js_1.DOC_CHAT_LIMITS.includes("keyword search"));
});
