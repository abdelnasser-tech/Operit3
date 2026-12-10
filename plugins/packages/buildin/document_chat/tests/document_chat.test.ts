import { test } from "node:test";
import assert from "node:assert/strict";

import { chunkDocument } from "../src/chunking.js";
import { scoreChunk, searchChunks, tokenize } from "../src/search.js";
import {
  answerDocumentQuestion,
  collectDocumentFiles,
  emptyIndex,
  ingestDocuments,
  loadIndex,
  removeDocumentFromIndex,
  searchDocuments,
  buildAnswerContext,
  DOC_CHAT_LIMITS,
} from "../src/doc_chat.js";
import { defaultDocumentChatConfig, normalizeDocumentChatConfig, parseExtensions } from "../src/config.js";
import { FakeChat, FakeFiles } from "./support/fake_runtime.js";

const GUIDE = `# Install Guide

## Android

Install the app from the store. Enable developer options first.

## iOS

Install from TestFlight. Developer options are not needed.

# Troubleshooting

If the app crashes on launch, clear the cache and try again.
`;

test("chunking splits on headings, keeps section citations, and respects the size cap", () => {
  const chunks = chunkDocument("docs/guide.md", GUIDE, 200, 20);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => c.text.length <= 200));
  assert.ok(chunks.some((c) => c.section === "Install Guide > Android"));
  assert.ok(chunks.some((c) => c.section === "Install Guide > iOS"));
  assert.ok(chunks.some((c) => c.section === "Troubleshooting"));
  assert.ok(chunks.every((c) => c.file === "docs/guide.md"));
  assert.equal(chunkDocument("empty.md", "   \n\n", 200, 20).length, 0);
  assert.equal(chunkDocument("one.md", "single paragraph", 200, 20).length, 1);
  // A very long paragraph is hard-split, never dropped.
  const long = chunkDocument("long.md", "word ".repeat(500), 200, 0);
  assert.ok(long.length > 1);
  assert.equal(long.map((c) => c.text).join(" ").replace(/\s+/g, " ").trim(), "word ".repeat(500).trim());
});

test("keyword search ranks heading matches and exact phrases above plain matches", () => {
  const chunks = chunkDocument("docs/guide.md", GUIDE, 500, 0);
  const results = searchChunks(chunks, "developer options", 5);
  assert.ok(results.length >= 1);
  assert.equal(results[0].chunk.section, "Install Guide > Android");
  assert.ok(results[0].snippet.toLowerCase().includes("developer"));
  assert.equal(searchChunks(chunks, "nonexistentword", 5).length, 0);
  assert.equal(searchChunks(chunks, "the", 2).length, 2);
  assert.deepEqual(tokenize("Hello, HELLO world! a"), ["hello", "hello", "world"]);
  const scored = scoreChunk(chunks[0], ["install"], "install");
  assert.ok(scored > 0);
});

test("ingest collects .md/.txt recursively, skips hidden files and other extensions", async () => {
  const fake = new FakeFiles();
  try {
    fake.writeFile("docs/guide.md", GUIDE);
    fake.writeFile("docs/notes.txt", "plain text notes about caching");
    fake.writeFile("docs/skip.pdf", "not a document");
    fake.writeFile("docs/.hidden.md", "hidden doc");
    fake.writeFile("docs/sub/deep.md", "# Deep\n\ndeep content here");
    const config = defaultDocumentChatConfig();
    const collected = await collectDocumentFiles(fake.files, "", parseExtensions(config.extensions), false);
    assert.deepEqual(collected.files.sort(), ["docs/guide.md", "docs/notes.txt", "docs/sub/deep.md"]);
    const result = await ingestDocuments(fake.deps, config);
    assert.equal(result.added, 3);
    assert.equal(result.updated, 0);
    assert.equal(result.skipped, 0);
    assert.ok(result.totalChunks >= 5);
    const index = await loadIndex(fake.deps);
    assert.equal(index.documents.length, 3);
    // Re-ingest updates instead of duplicating.
    const second = await ingestDocuments(fake.deps, config);
    assert.equal(second.added, 0);
    assert.equal(second.updated, 3);
    const reloaded = await loadIndex(fake.deps);
    assert.equal(reloaded.documents.length, 3);
    assert.equal(reloaded.chunks.filter((c) => c.file === "docs/guide.md").length,
      index.chunks.filter((c) => c.file === "docs/guide.md").length);
  } finally {
    fake.cleanup();
  }
});

test("search and answer cite file and section, and the model only sees retrieved passages", async () => {
  const fake = new FakeFiles();
  const chat = new FakeChat();
  try {
    fake.writeFile("docs/guide.md", GUIDE);
    const config = defaultDocumentChatConfig();
    await ingestDocuments(fake.deps, config);
    const index = await loadIndex(fake.deps);
    const results = searchDocuments(index, "developer options android", 5);
    assert.ok(results.length >= 1);
    assert.ok(results[0].chunk.file === "docs/guide.md");
    const answer = await answerDocumentQuestion(fake.deps, config, chat.chat, "How do I install on Android?", 5);
    assert.equal(answer.modelUsed, true);
    assert.equal(answer.retrieved, searchDocuments(index, "How do I install on Android?", 5).length);
    assert.ok(answer.retrieved >= 1);
    assert.ok(answer.citations.some((c) => c.startsWith("docs/guide.md > Install Guide > Android")));
    assert.ok(answer.answer.includes("docs/guide.md"));
    assert.ok(answer.limits.includes("keyword search"));
    // The model call received the passages and the grounding instruction.
    assert.equal(chat.lastCall?.functionType, "DOCUMENT_CHAT");
    const systemTurn = chat.lastCall?.turns.find((t) => t.kind === "SYSTEM");
    assert.ok(systemTurn?.content.includes("ONLY the passages"));
    const userTurn = chat.lastCall?.turns.find((t) => t.kind === "USER");
    assert.ok(userTurn?.content.includes("developer options"));
    // No match: no model call, honest empty answer.
    const empty = await answerDocumentQuestion(fake.deps, config, chat.chat, "quantum flux capacitance", 5);
    assert.equal(empty.modelUsed, false);
    assert.equal(empty.retrieved, 0);
    assert.match(empty.answer, /No ingested document matches/);
  } finally {
    fake.cleanup();
  }
});

test("answer falls back to the retrieved passages when the model call fails", async () => {
  const fake = new FakeFiles();
  const chat = new FakeChat();
  chat.failNext = "model unavailable";
  try {
    fake.writeFile("docs/guide.md", GUIDE);
    const config = defaultDocumentChatConfig();
    await ingestDocuments(fake.deps, config);
    const answer = await answerDocumentQuestion(fake.deps, config, chat.chat, "install android", 5);
    assert.equal(answer.modelUsed, false);
    assert.ok(answer.answer.includes("model unavailable"));
    assert.ok(answer.answer.includes("developer options"));
    assert.ok(answer.citations.length >= 1);
  } finally {
    fake.cleanup();
  }
});

test("remove drops a document and its chunks; context builder caps characters", async () => {
  const fake = new FakeFiles();
  try {
    fake.writeFile("a.md", "# A\n\napple banana");
    fake.writeFile("b.md", "# B\n\nbanana cherry");
    const config = defaultDocumentChatConfig();
    await ingestDocuments(fake.deps, config);
    const index = await loadIndex(fake.deps);
    assert.equal(removeDocumentFromIndex(index, "a.md"), true);
    assert.equal(removeDocumentFromIndex(index, "a.md"), false);
    assert.equal(index.documents.length, 1);
    assert.ok(index.chunks.every((c) => c.file === "b.md"));
    assert.equal(searchDocuments(index, "apple", 5).length, 0);
    assert.ok(searchDocuments(index, "banana", 5).length >= 1);
    const results = searchDocuments(index, "banana cherry", 5);
    const context = buildAnswerContext(results, 20);
    assert.ok(context.length <= 60, "context stops adding blocks past the cap");
    assert.equal(emptyIndex().documents.length, 0);
  } finally {
    fake.cleanup();
  }
});

test("document chat config defaults and normalization clamp invalid values", () => {
  const defaults = defaultDocumentChatConfig();
  assert.equal(defaults.chunkChars, 2000);
  assert.equal(defaults.chunkOverlap, 200);
  assert.equal(defaults.topK, 5);
  assert.equal(defaults.extensions, ".md,.txt");
  assert.equal(defaults.includeHiddenFiles, false);
  const normalized = normalizeDocumentChatConfig({
    chunkChars: 99999, chunkOverlap: -5, topK: 0, maxAnswerChars: 5, extensions: "  ", includeHiddenFiles: true,
  });
  assert.equal(normalized.chunkChars, 8000);
  assert.equal(normalized.chunkOverlap, 0);
  assert.equal(normalized.topK, 1);
  assert.equal(normalized.maxAnswerChars, 1000);
  assert.equal(normalized.extensions, ".md,.txt");
  assert.equal(normalized.includeHiddenFiles, true);
  assert.deepEqual(parseExtensions(".MD, .txt,,.rst"), [".md", ".txt", ".rst"]);
  assert.deepEqual(normalizeDocumentChatConfig(null), defaults);
  assert.ok(DOC_CHAT_LIMITS.includes("keyword search"));
});
