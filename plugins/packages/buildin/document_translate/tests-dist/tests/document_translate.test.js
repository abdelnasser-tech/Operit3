"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const config_js_1 = require("../src/config.js");
const languages_js_1 = require("../src/languages.js");
const translate_js_1 = require("../src/translate.js");
const fake_runtime_js_1 = require("./support/fake_runtime.js");
function ctx(overrides = {}) {
    const runtime = new fake_runtime_js_1.FakeTranslateRuntime();
    const context = {
        config: { ...(0, config_js_1.defaultDocumentTranslateConfig)(), ...overrides },
        runtime,
        getEnv: () => undefined,
    };
    return { ctx: context, runtime };
}
(0, node_test_1.test)("language codes normalize and reject unknown codes", () => {
    strict_1.default.equal((0, languages_js_1.normalizeLanguageCode)("EN-GB"), "en");
    strict_1.default.equal((0, languages_js_1.normalizeLanguageCode)("pt-BR"), "pt");
    strict_1.default.equal((0, languages_js_1.normalizeLanguageCode)("xx"), "en");
    strict_1.default.equal((0, languages_js_1.isSupportedLanguage)("zh"), true);
    strict_1.default.equal((0, languages_js_1.isSupportedLanguage)("xx"), false);
    strict_1.default.equal((0, languages_js_1.deeplTargetCode)("en"), "EN-US");
    strict_1.default.equal((0, languages_js_1.deeplTargetCode)("zh"), "ZH-HANS");
    strict_1.default.equal((0, languages_js_1.deeplTargetCode)("fr"), "FR");
});
(0, node_test_1.test)("chunkText breaks at paragraph and sentence boundaries, never mid-word unless forced", () => {
    const text = "First paragraph here. Second sentence follows.\n\nSecond paragraph is here.";
    const chunks = (0, translate_js_1.chunkText)(text, 30);
    strict_1.default.ok(chunks.every((c) => c.length <= 30));
    strict_1.default.equal(chunks.join(""), text);
    strict_1.default.equal((0, translate_js_1.chunkText)("short", 4000).length, 1);
    strict_1.default.equal((0, translate_js_1.chunkText)("", 100).length, 0);
    const longWord = "a".repeat(100);
    strict_1.default.equal((0, translate_js_1.chunkText)(longWord, 10).length, 10);
});
(0, node_test_1.test)("splitMarkdown keeps fenced code blocks intact", () => {
    const md = "Hello world\n\n```python\nprint('hi')\n```\n\nMore text";
    const segments = (0, translate_js_1.splitMarkdown)(md);
    strict_1.default.equal(segments.length, 3);
    strict_1.default.equal(segments[0].type, "text");
    strict_1.default.equal(segments[1].type, "code");
    strict_1.default.ok(segments[1].text.includes("print('hi')"));
    strict_1.default.equal(segments[2].type, "text");
});
(0, node_test_1.test)("inline code and links are masked and restored", () => {
    const text = "Run `npm test` and see [docs](https://example.com/a) now.";
    const { masked, masks } = (0, translate_js_1.maskInlineCode)(text);
    strict_1.default.ok(!masked.includes("npm test"));
    strict_1.default.ok(!masked.includes("https://example.com/a"));
    strict_1.default.equal((0, translate_js_1.unmaskInlineCode)(masked, masks), text);
});
(0, node_test_1.test)("Google response parsing joins segments and reports source language", () => {
    const parsed = (0, translate_js_1.parseGoogleResponse)(JSON.stringify([[["Hola ", "Hello ", null, null, 1], ["mundo", "world", null, null, 1]], null, "en"]));
    strict_1.default.equal(parsed.text, "Hola mundo");
    strict_1.default.equal(parsed.sourceLanguage, "en");
    strict_1.default.throws(() => (0, translate_js_1.parseGoogleResponse)("not json"), /not JSON/);
    strict_1.default.throws(() => (0, translate_js_1.parseGoogleResponse)("{}"), /unexpected response shape/);
});
(0, node_test_1.test)("DeepL response parsing reads text and detected language", () => {
    const parsed = (0, translate_js_1.parseDeeplResponse)(JSON.stringify({ translations: [{ detected_source_language: "DE", text: "Hallo" }] }));
    strict_1.default.equal(parsed.text, "Hallo");
    strict_1.default.equal(parsed.sourceLanguage, "de");
    strict_1.default.throws(() => (0, translate_js_1.parseDeeplResponse)(JSON.stringify({ translations: [] })), /no translations/);
});
(0, node_test_1.test)("translateText uses Google with no key and reports provider", async () => {
    const { ctx: c, runtime } = ctx();
    const result = await (0, translate_js_1.translateText)("Hello", "es", c);
    strict_1.default.equal(result.text, "Hola");
    strict_1.default.equal(result.provider, "google");
    strict_1.default.equal(result.sourceLanguage, "en");
    strict_1.default.equal(result.chunks, 1);
    strict_1.default.equal(runtime.requests.length, 1);
    strict_1.default.ok(runtime.requests[0].url.includes("tl=es"));
});
(0, node_test_1.test)("translateText uses DeepL when a key is configured, and falls back to Google on DeepL failure", async () => {
    const { ctx: c, runtime } = ctx({ deeplApiKey: "test-key:fx" });
    const result = await (0, translate_js_1.translateText)("Hello", "es", c);
    strict_1.default.equal(result.provider, "deepl");
    strict_1.default.equal(result.text, "Hola");
    strict_1.default.ok(runtime.requests[0].url.includes("api-free.deepl.com"));
    strict_1.default.ok(runtime.requests[0].headers?.Authorization?.includes("test-key:fx"));
    runtime.failDeepl = true;
    const fallback = await (0, translate_js_1.translateText)("Hello", "es", c);
    strict_1.default.equal(fallback.provider, "google");
    strict_1.default.equal(fallback.text, "Hola");
});
(0, node_test_1.test)("translateText with an explicit provider deepl and no key still falls back instead of failing", async () => {
    const { ctx: c } = ctx({ provider: "deepl" });
    const result = await (0, translate_js_1.translateText)("Hello", "es", c);
    strict_1.default.equal(result.provider, "google");
    strict_1.default.equal(result.text, "Hola");
});
(0, node_test_1.test)("translateMarkdown leaves code fences untouched and translates prose", async () => {
    const { ctx: c } = ctx();
    const md = "# Title\n\nHello world\n\n```python\nprint('hi')\n```\n\nMore text here.";
    const result = await (0, translate_js_1.translateMarkdown)(md, "es", c);
    strict_1.default.ok(result.text.includes("print('hi')"));
    // Headings are prose, so they are translated like the rest; only the fenced code block is byte-identical.
    strict_1.default.ok(!result.text.includes("Hello world"));
    strict_1.default.ok(!result.text.includes("More text here."));
});
(0, node_test_1.test)("SRT round-trips numbering and timestamps, translating only text lines", async () => {
    const { ctx: c } = ctx();
    const srt = "1\n00:00:01,000 --> 00:00:04,000\nHello world\n\n2\n00:00:05,000 --> 00:00:08,000\nSecond line";
    const result = await (0, translate_js_1.translateSrt)(srt, "es", c);
    strict_1.default.ok(result.text.includes("00:00:01,000 --> 00:00:04,000"));
    strict_1.default.ok(result.text.includes("00:00:05,000 --> 00:00:08,000"));
    strict_1.default.ok(result.text.startsWith("1\n"));
    const blocks = (0, translate_js_1.parseSrt)(result.text);
    strict_1.default.equal(blocks.length, 2);
    strict_1.default.throws(() => (0, translate_js_1.parseSrt)("not srt at all"), /valid SRT/);
    strict_1.default.equal((0, translate_js_1.renderSrt)((0, translate_js_1.parseSrt)(srt)), srt + "\n");
});
(0, node_test_1.test)("config normalization keeps large chunk size and rejects bad providers", () => {
    const normalized = (0, config_js_1.normalizeDocumentTranslateConfig)({ chunkChars: 99999, provider: "bogus", targetLanguage: "XX" });
    strict_1.default.equal(normalized.chunkChars, 99999);
    strict_1.default.equal(normalized.provider, "auto");
    strict_1.default.equal(normalized.targetLanguage, "en");
    strict_1.default.equal(normalized.preserveMarkdown, true);
});
(0, node_test_1.test)("outputPathFor inserts the language before the extension", () => {
    strict_1.default.equal((0, translate_js_1.outputPathFor)("/sdcard/notes.md", "es"), "/sdcard/notes.es.md");
    strict_1.default.equal((0, translate_js_1.outputPathFor)("/sdcard/subs.srt", "fr"), "/sdcard/subs.fr.srt");
    strict_1.default.equal((0, translate_js_1.outputPathFor)("/sdcard/plain", "de"), "/sdcard/plain.de");
});
