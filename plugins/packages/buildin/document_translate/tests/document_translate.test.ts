import { test } from "node:test";
import assert from "node:assert/strict";

import { defaultDocumentTranslateConfig, normalizeDocumentTranslateConfig } from "../src/config.js";
import { deeplTargetCode, isSupportedLanguage, normalizeLanguageCode } from "../src/languages.js";
import {
  chunkText,
  maskInlineCode,
  outputPathFor,
  parseDeeplResponse,
  parseGoogleResponse,
  parseSrt,
  renderSrt,
  splitMarkdown,
  translateMarkdown,
  translateSrt,
  translateText,
  unmaskInlineCode,
  type TranslateContext,
} from "../src/translate.js";
import { FakeTranslateRuntime } from "./support/fake_runtime.js";

function ctx(overrides: Partial<ReturnType<typeof defaultDocumentTranslateConfig>> = {}): { ctx: TranslateContext; runtime: FakeTranslateRuntime } {
  const runtime = new FakeTranslateRuntime();
  const context: TranslateContext = {
    config: { ...defaultDocumentTranslateConfig(), ...overrides },
    runtime,
    getEnv: () => undefined,
  };
  return { ctx: context, runtime };
}

test("language codes normalize and reject unknown codes", () => {
  assert.equal(normalizeLanguageCode("EN-GB"), "en");
  assert.equal(normalizeLanguageCode("pt-BR"), "pt");
  assert.equal(normalizeLanguageCode("xx"), "en");
  assert.equal(isSupportedLanguage("zh"), true);
  assert.equal(isSupportedLanguage("xx"), false);
  assert.equal(deeplTargetCode("en"), "EN-US");
  assert.equal(deeplTargetCode("zh"), "ZH-HANS");
  assert.equal(deeplTargetCode("fr"), "FR");
});

test("chunkText breaks at paragraph and sentence boundaries, never mid-word unless forced", () => {
  const text = "First paragraph here. Second sentence follows.\n\nSecond paragraph is here.";
  const chunks = chunkText(text, 30);
  assert.ok(chunks.every((c) => c.length <= 30));
  assert.equal(chunks.join(""), text);
  assert.equal(chunkText("short", 4000).length, 1);
  assert.equal(chunkText("", 100).length, 0);
  const longWord = "a".repeat(100);
  assert.equal(chunkText(longWord, 10).length, 10);
});

test("splitMarkdown keeps fenced code blocks intact", () => {
  const md = "Hello world\n\n```python\nprint('hi')\n```\n\nMore text";
  const segments = splitMarkdown(md);
  assert.equal(segments.length, 3);
  assert.equal(segments[0].type, "text");
  assert.equal(segments[1].type, "code");
  assert.ok(segments[1].text.includes("print('hi')"));
  assert.equal(segments[2].type, "text");
});

test("inline code and links are masked and restored", () => {
  const text = "Run `npm test` and see [docs](https://example.com/a) now.";
  const { masked, masks } = maskInlineCode(text);
  assert.ok(!masked.includes("npm test"));
  assert.ok(!masked.includes("https://example.com/a"));
  assert.equal(unmaskInlineCode(masked, masks), text);
});

test("Google response parsing joins segments and reports source language", () => {
  const parsed = parseGoogleResponse(JSON.stringify([[["Hola ", "Hello ", null, null, 1], ["mundo", "world", null, null, 1]], null, "en"]));
  assert.equal(parsed.text, "Hola mundo");
  assert.equal(parsed.sourceLanguage, "en");
  assert.throws(() => parseGoogleResponse("not json"), /not JSON/);
  assert.throws(() => parseGoogleResponse("{}"), /unexpected response shape/);
});

test("DeepL response parsing reads text and detected language", () => {
  const parsed = parseDeeplResponse(JSON.stringify({ translations: [{ detected_source_language: "DE", text: "Hallo" }] }));
  assert.equal(parsed.text, "Hallo");
  assert.equal(parsed.sourceLanguage, "de");
  assert.throws(() => parseDeeplResponse(JSON.stringify({ translations: [] })), /no translations/);
});

test("translateText uses Google with no key and reports provider", async () => {
  const { ctx: c, runtime } = ctx();
  const result = await translateText("Hello", "es", c);
  assert.equal(result.text, "Hola");
  assert.equal(result.provider, "google");
  assert.equal(result.sourceLanguage, "en");
  assert.equal(result.chunks, 1);
  assert.equal(runtime.requests.length, 1);
  assert.ok(runtime.requests[0].url.includes("tl=es"));
});

test("translateText uses DeepL when a key is configured, and falls back to Google on DeepL failure", async () => {
  const { ctx: c, runtime } = ctx({ deeplApiKey: "test-key:fx" });
  const result = await translateText("Hello", "es", c);
  assert.equal(result.provider, "deepl");
  assert.equal(result.text, "Hola");
  assert.ok(runtime.requests[0].url.includes("api-free.deepl.com"));
  assert.ok(runtime.requests[0].headers?.Authorization?.includes("test-key:fx"));

  runtime.failDeepl = true;
  const fallback = await translateText("Hello", "es", c);
  assert.equal(fallback.provider, "google");
  assert.equal(fallback.text, "Hola");
});

test("translateText with an explicit provider deepl and no key still falls back instead of failing", async () => {
  const { ctx: c } = ctx({ provider: "deepl" });
  const result = await translateText("Hello", "es", c);
  assert.equal(result.provider, "google");
  assert.equal(result.text, "Hola");
});

test("translateMarkdown leaves code fences untouched and translates prose", async () => {
  const { ctx: c } = ctx();
  const md = "# Title\n\nHello world\n\n```python\nprint('hi')\n```\n\nMore text here.";
  const result = await translateMarkdown(md, "es", c);
  assert.ok(result.text.includes("print('hi')"));
  // Headings are prose, so they are translated like the rest; only the fenced code block is byte-identical.
  assert.ok(!result.text.includes("Hello world"));
  assert.ok(!result.text.includes("More text here."));
});

test("SRT round-trips numbering and timestamps, translating only text lines", async () => {
  const { ctx: c } = ctx();
  const srt = "1\n00:00:01,000 --> 00:00:04,000\nHello world\n\n2\n00:00:05,000 --> 00:00:08,000\nSecond line";
  const result = await translateSrt(srt, "es", c);
  assert.ok(result.text.includes("00:00:01,000 --> 00:00:04,000"));
  assert.ok(result.text.includes("00:00:05,000 --> 00:00:08,000"));
  assert.ok(result.text.startsWith("1\n"));
  const blocks = parseSrt(result.text);
  assert.equal(blocks.length, 2);
  assert.throws(() => parseSrt("not srt at all"), /valid SRT/);
  assert.equal(renderSrt(parseSrt(srt)), srt + "\n");
});

test("config normalization keeps large chunk size and rejects bad providers", () => {
  const normalized = normalizeDocumentTranslateConfig({ chunkChars: 99999, provider: "bogus", targetLanguage: "XX" });
  assert.equal(normalized.chunkChars, 99999);
  assert.equal(normalized.provider, "auto");
  assert.equal(normalized.targetLanguage, "en");
  assert.equal(normalized.preserveMarkdown, true);
});

test("outputPathFor inserts the language before the extension", () => {
  assert.equal(outputPathFor("/sdcard/notes.md", "es"), "/sdcard/notes.es.md");
  assert.equal(outputPathFor("/sdcard/subs.srt", "fr"), "/sdcard/subs.fr.srt");
  assert.equal(outputPathFor("/sdcard/plain", "de"), "/sdcard/plain.de");
});
