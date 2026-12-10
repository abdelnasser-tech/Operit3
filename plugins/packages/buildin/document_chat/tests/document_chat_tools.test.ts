import { test } from "node:test";
import assert from "node:assert/strict";

import { FakeChat, FakeFiles } from "./support/fake_runtime.js";

const fake = new FakeFiles();
const chat = new FakeChat();
const completed: Record<string, unknown>[] = [];
const routes: { id: string; route: string }[] = [];
const entries: { id: string; surface: string }[] = [];

function installGlobals(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  g.Tools = { Files: fake.files, Chat: chat.chat };
  g.ToolPkg = {
    getConfigDir: () => fake.configDir,
    registerUiRoute: (def: { id: string; route: string }) => { routes.push(def); },
    registerNavigationEntry: (def: { id: string; surface: string }) => { entries.push(def); },
    ipc: { on: () => undefined },
  };
  g.complete = (result: unknown) => { completed.push(result as Record<string, unknown>); };
}

// Globals first: dist/main.js calls ToolPkg.ipc.on at load time.
installGlobals();
const tools = require("../../dist/packages/document_chat_tools.js") as Record<string, (params: any) => Promise<void>>;
const main = require("../../dist/main.js") as { registerToolPkg: () => boolean };

async function call(name: string, params?: unknown): Promise<Record<string, unknown>> {
  completed.length = 0;
  await tools[name](params);
  assert.equal(completed.length, 1, `${name} must complete exactly once`);
  return completed[0];
}

test("registerToolPkg registers the settings route and a toolbox entry", () => {
  assert.equal(main.registerToolPkg(), true);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].route, "toolpkg:com.operit.document_chat:ui:settings");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].surface, "toolbox");
});

test("every document chat tool works end to end through its wrapper", async () => {
  fake.writeFile("docs/guide.md", "# Guide\n\n## Install\n\nInstall from the store. Enable developer options first.\n\n## Troubleshoot\n\nClear the cache and try again.\n");
  fake.writeFile("docs/notes.txt", "plain notes about caching\n");
  const ingested = await call("ingest_documents", {});
  assert.equal(ingested.success, true);
  assert.equal(ingested.added, 2);
  assert.match(String(ingested.results), /keyword search/);
  const listed = await call("list_documents");
  assert.equal(listed.success, true);
  assert.equal((listed.documents as { file: string }[]).length, 2);
  const searched = await call("search_documents", { query: "developer options" });
  assert.equal(searched.success, true);
  assert.ok((searched.matches as { chunk: { file: string } }[]).length >= 1);
  assert.match(String(searched.results), /docs\/guide\.md > Guide > Install/);
  const answered = await call("answer_document_question", { question: "How do I install?" });
  assert.equal(answered.success, true);
  assert.equal(answered.modelUsed, true);
  assert.ok((answered.citations as string[]).some((c) => c.startsWith("docs/guide.md")));
  assert.match(String(answered.results), /docs\/guide\.md/);
  const removed = await call("remove_document", { file: "docs/notes.txt" });
  assert.equal(removed.success, true);
  const listedAgain = await call("list_documents");
  assert.equal((listedAgain.documents as unknown[]).length, 1);
  const missing = await call("remove_document", { file: "docs/nope.md" });
  assert.equal(missing.success, false);
  const empty = await call("search_documents", { query: "zzzzqqq" });
  assert.equal(empty.success, true);
  assert.equal((empty.matches as unknown[]).length, 0);
  const noQuestion = await call("answer_document_question", { question: "   " });
  assert.equal(noQuestion.success, false);
});

test("document chat settings tools round-trip through the config file", async () => {
  const before = await call("get_document_chat_settings");
  assert.equal(before.chunkChars, 2000);
  assert.equal(before.topK, 5);
  const updated = await call("update_document_chat_settings", { chunk_chars: 1000, top_k: 3 });
  assert.equal(updated.chunkChars, 1000);
  assert.equal(updated.topK, 3);
  assert.equal(updated.chunkOverlap, 200);
  const after = await call("get_document_chat_settings");
  assert.equal(after.chunkChars, 1000);
  assert.equal(JSON.parse(fake.readFile(".config/document_chat.json")).topK, 3);
});
