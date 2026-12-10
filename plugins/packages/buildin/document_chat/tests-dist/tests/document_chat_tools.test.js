"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const fake_runtime_js_1 = require("./support/fake_runtime.js");
const fake = new fake_runtime_js_1.FakeFiles();
const chat = new fake_runtime_js_1.FakeChat();
const completed = [];
const routes = [];
const entries = [];
function installGlobals() {
    const g = globalThis;
    g.Tools = { Files: fake.files, Chat: chat.chat };
    g.ToolPkg = {
        getConfigDir: () => fake.configDir,
        registerUiRoute: (def) => { routes.push(def); },
        registerNavigationEntry: (def) => { entries.push(def); },
        ipc: { on: () => undefined },
    };
    g.complete = (result) => { completed.push(result); };
}
// Globals first: dist/main.js calls ToolPkg.ipc.on at load time.
installGlobals();
const tools = require("../../dist/packages/document_chat_tools.js");
const main = require("../../dist/main.js");
async function call(name, params) {
    completed.length = 0;
    await tools[name](params);
    strict_1.default.equal(completed.length, 1, `${name} must complete exactly once`);
    return completed[0];
}
(0, node_test_1.test)("registerToolPkg registers the settings route and a toolbox entry", () => {
    strict_1.default.equal(main.registerToolPkg(), true);
    strict_1.default.equal(routes.length, 1);
    strict_1.default.equal(routes[0].route, "toolpkg:com.operit.document_chat:ui:settings");
    strict_1.default.equal(entries.length, 1);
    strict_1.default.equal(entries[0].surface, "toolbox");
});
(0, node_test_1.test)("every document chat tool works end to end through its wrapper", async () => {
    fake.writeFile("docs/guide.md", "# Guide\n\n## Install\n\nInstall from the store. Enable developer options first.\n\n## Troubleshoot\n\nClear the cache and try again.\n");
    fake.writeFile("docs/notes.txt", "plain notes about caching\n");
    const ingested = await call("ingest_documents", {});
    strict_1.default.equal(ingested.success, true);
    strict_1.default.equal(ingested.added, 2);
    strict_1.default.match(String(ingested.results), /keyword search/);
    const listed = await call("list_documents");
    strict_1.default.equal(listed.success, true);
    strict_1.default.equal(listed.documents.length, 2);
    const searched = await call("search_documents", { query: "developer options" });
    strict_1.default.equal(searched.success, true);
    strict_1.default.ok(searched.matches.length >= 1);
    strict_1.default.match(String(searched.results), /docs\/guide\.md > Guide > Install/);
    const answered = await call("answer_document_question", { question: "How do I install?" });
    strict_1.default.equal(answered.success, true);
    strict_1.default.equal(answered.modelUsed, true);
    strict_1.default.ok(answered.citations.some((c) => c.startsWith("docs/guide.md")));
    strict_1.default.match(String(answered.results), /docs\/guide\.md/);
    const removed = await call("remove_document", { file: "docs/notes.txt" });
    strict_1.default.equal(removed.success, true);
    const listedAgain = await call("list_documents");
    strict_1.default.equal(listedAgain.documents.length, 1);
    const missing = await call("remove_document", { file: "docs/nope.md" });
    strict_1.default.equal(missing.success, false);
    const empty = await call("search_documents", { query: "zzzzqqq" });
    strict_1.default.equal(empty.success, true);
    strict_1.default.equal(empty.matches.length, 0);
    const noQuestion = await call("answer_document_question", { question: "   " });
    strict_1.default.equal(noQuestion.success, false);
});
(0, node_test_1.test)("document chat settings tools round-trip through the config file", async () => {
    const before = await call("get_document_chat_settings");
    strict_1.default.equal(before.chunkChars, 2000);
    strict_1.default.equal(before.topK, 5);
    const updated = await call("update_document_chat_settings", { chunk_chars: 1000, top_k: 3 });
    strict_1.default.equal(updated.chunkChars, 1000);
    strict_1.default.equal(updated.topK, 3);
    strict_1.default.equal(updated.chunkOverlap, 200);
    const after = await call("get_document_chat_settings");
    strict_1.default.equal(after.chunkChars, 1000);
    strict_1.default.equal(JSON.parse(fake.readFile(".config/document_chat.json")).topK, 3);
});
