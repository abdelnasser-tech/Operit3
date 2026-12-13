"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_zlib_1 = __importDefault(require("node:zlib"));
const bytes_js_1 = require("../src/bytes.js");
const inflate_js_1 = require("../src/inflate.js");
const config_js_1 = require("../src/config.js");
const tts_js_1 = require("../src/tts.js");
const epub_js_1 = require("../src/epub.js");
const separation_js_1 = require("../src/separation.js");
/* ---------- bytes / inflate ---------- */
(0, node_test_1.test)("base64 and UTF-8 helpers round-trip against node Buffer", () => {
    const text = "Hello, world! Kokoro \u5fc3\u60c5 \uD83C\uDFB5";
    const encoded = Buffer.from(text, "utf8").toString("base64");
    strict_1.default.equal((0, bytes_js_1.bytesToBase64)((0, bytes_js_1.utf8Encode)(text)), encoded);
    strict_1.default.deepEqual(Array.from((0, bytes_js_1.base64ToBytes)(encoded)), Array.from(Buffer.from(text, "utf8")));
    strict_1.default.equal((0, bytes_js_1.utf8Decode)((0, bytes_js_1.utf8Encode)(text)), text);
    strict_1.default.equal((0, bytes_js_1.utf8Decode)((0, bytes_js_1.base64ToBytes)("aGVsbG8=")), "hello");
    strict_1.default.equal((0, bytes_js_1.bytesToBase64)(new Uint8Array([104, 101, 108, 108, 111])), "aGVsbG8=");
    strict_1.default.throws(() => (0, bytes_js_1.base64ToBytes)("!!!"), /Invalid base64/);
});
(0, node_test_1.test)("inflateRaw decodes stored, fixed, and dynamic Huffman streams like node zlib", () => {
    const cases = [
        "",
        "hello",
        "word ".repeat(500),
        "The quick brown fox jumps over the lazy dog. ".repeat(50),
        "aaaaaaaaaabbbbbbbbbbccccccccccddddddddddeeeeeeeeee",
    ];
    for (const text of cases) {
        for (const level of [0, 1, 6, 9]) {
            const compressed = node_zlib_1.default.deflateRawSync(Buffer.from(text, "utf8"), { level });
            strict_1.default.equal((0, bytes_js_1.utf8Decode)((0, inflate_js_1.inflateRaw)(new Uint8Array(compressed))), text);
        }
    }
    strict_1.default.throws(() => (0, inflate_js_1.inflateRaw)(new Uint8Array([0xff, 0xff, 0xff])), /DEFLATE/);
});
/* ---------- config ---------- */
(0, node_test_1.test)("config normalize keeps large values and never leaks keys through the public view", () => {
    const cfg = (0, config_js_1.normalizeVoiceStudioConfig)({
        defaultProvider: "nope",
        elevenlabsApiKey: "  sk-secret  ",
        elevenlabsStability: 5,
        elevenlabsSimilarity: -1,
        defaultSpeed: 99,
        defaultPitch: 0,
        chunkChars: 1,
        audiobookMaxChapters: 9999,
        outputFormat: "flac",
        fishLatency: "weird",
        separationMode: "carrier_pigeon",
        lalalApiKey: "lalal-secret",
    });
    strict_1.default.equal(cfg.defaultProvider, "elevenlabs");
    strict_1.default.equal(cfg.elevenlabsApiKey, "sk-secret");
    strict_1.default.equal(cfg.elevenlabsStability, 1);
    strict_1.default.equal(cfg.elevenlabsSimilarity, 0);
    strict_1.default.equal(cfg.defaultSpeed, 99);
    strict_1.default.equal(cfg.defaultPitch, 0.01);
    strict_1.default.equal(cfg.chunkChars, 1);
    strict_1.default.equal(cfg.audiobookMaxChapters, 9999);
    strict_1.default.equal(cfg.outputFormat, "mp3");
    strict_1.default.equal(cfg.fishLatency, "normal");
    strict_1.default.equal(cfg.separationMode, "lalal");
    const pub = (0, config_js_1.publicVoiceStudioConfig)(cfg);
    strict_1.default.equal(pub.elevenlabsKeyConfigured, true);
    strict_1.default.equal(pub.lalalKeyConfigured, true);
    strict_1.default.equal("elevenlabsApiKey" in pub, false);
    strict_1.default.equal("lalalApiKey" in pub, false);
    strict_1.default.equal(JSON.stringify(pub).includes("sk-secret"), false);
    strict_1.default.equal(JSON.stringify(pub).includes("lalal-secret"), false);
    strict_1.default.deepEqual((0, config_js_1.normalizeVoiceStudioConfig)(null), (0, config_js_1.defaultVoiceStudioConfig)());
    strict_1.default.deepEqual((0, config_js_1.normalizeVoiceStudioConfig)("garbage"), (0, config_js_1.defaultVoiceStudioConfig)());
});
/* ---------- TTS request building ---------- */
function testConfig() {
    return {
        ...(0, config_js_1.defaultVoiceStudioConfig)(),
        elevenlabsApiKey: "el-key",
        cartesiaApiKey: "cart-key",
        fishApiKey: "fish-key",
        lalalApiKey: "lalal-key",
        kokoroServerUrl: "http://192.168.1.10:8880",
    };
}
(0, node_test_1.test)("ElevenLabs request: URL, xi-api-key header, voice settings, MP3 output", () => {
    const cfg = testConfig();
    const req = (0, tts_js_1.elevenlabsTtsRequest)({ text: "Hello", provider: "elevenlabs" }, cfg);
    strict_1.default.equal(req.url, "https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM?output_format=mp3_44100_128");
    strict_1.default.equal(req.method, "POST");
    strict_1.default.equal(req.headers?.["xi-api-key"], "el-key");
    strict_1.default.equal(req.responseType, "arraybuffer");
    const body = JSON.parse(req.body ?? "{}");
    strict_1.default.equal(body.text, "Hello");
    strict_1.default.equal(body.model_id, "eleven_multilingual_v2");
    strict_1.default.equal(body.voice_settings.stability, 0.5);
    strict_1.default.equal(body.voice_settings.similarity_boost, 0.75);
    strict_1.default.equal(body.voice_settings.use_speaker_boost, true);
    // No speed/pitch field exists in the ElevenLabs API: the builder must not invent one.
    strict_1.default.equal("speed" in body, false);
    strict_1.default.equal("pitch" in body, false);
});
(0, node_test_1.test)("Cartesia request: version header, voice id mode, speed mapping, emotion controls", () => {
    const cfg = testConfig();
    const req = (0, tts_js_1.cartesiaTtsRequest)({ text: "Hello", provider: "cartesia", speed: 1.8, emotion: "positivity:highest" }, cfg);
    strict_1.default.equal(req.url, "https://api.cartesia.ai/tts/bytes");
    strict_1.default.equal(req.headers?.["X-API-Key"], "cart-key");
    strict_1.default.equal(req.headers?.["Cartesia-Version"], "2024-06-10");
    const body = JSON.parse(req.body ?? "{}");
    strict_1.default.equal(body.model_id, "sonic-3");
    strict_1.default.equal(body.transcript, "Hello");
    strict_1.default.deepEqual(body.voice, { mode: "id", id: "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4" });
    strict_1.default.equal(body.language, "en");
    strict_1.default.deepEqual(body.experimental_controls, { speed: "fastest", emotion: ["positivity:highest"] });
    const plain = (0, tts_js_1.cartesiaTtsRequest)({ text: "Hi", provider: "cartesia" }, cfg);
    strict_1.default.equal("experimental_controls" in JSON.parse(plain.body ?? "{}"), false);
    strict_1.default.equal((0, tts_js_1.cartesiaSpeedName)(0.4), "slowest");
    strict_1.default.equal((0, tts_js_1.cartesiaSpeedName)(0.7), "slow");
    strict_1.default.equal((0, tts_js_1.cartesiaSpeedName)(1), "normal");
    strict_1.default.equal((0, tts_js_1.cartesiaSpeedName)(1.4), "fast");
    strict_1.default.equal((0, tts_js_1.cartesiaSpeedName)(2), "fastest");
});
(0, node_test_1.test)("Fish Audio request: Bearer auth, model header, reference id, wav format", () => {
    const cfg = { ...testConfig(), fishVoice: "ref-123" };
    const req = (0, tts_js_1.fishTtsRequest)({ text: "Hello", provider: "fish", outputFormat: "wav" }, cfg);
    strict_1.default.equal(req.url, "https://api.fish.audio/v1/tts");
    strict_1.default.equal(req.headers?.Authorization, "Bearer fish-key");
    strict_1.default.equal(req.headers?.model, "s3-pro");
    const body = JSON.parse(req.body ?? "{}");
    strict_1.default.equal(body.reference_id, "ref-123");
    strict_1.default.equal(body.format, "wav");
    strict_1.default.equal(body.normalize, true);
    const noVoice = (0, tts_js_1.fishTtsRequest)({ text: "Hi", provider: "fish" }, testConfig());
    strict_1.default.equal("reference_id" in JSON.parse(noVoice.body ?? "{}"), false);
});
(0, node_test_1.test)("Kokoro server request: OpenAI-compatible speech endpoint with speed, no key", () => {
    const cfg = testConfig();
    const req = (0, tts_js_1.kokoroServerTtsRequest)({ text: "Hello", provider: "kokoro_server", voice: "am_adam", speed: 1.25 }, cfg);
    strict_1.default.equal(req.url, "http://192.168.1.10:8880/v1/audio/speech");
    const body = JSON.parse(req.body ?? "{}");
    strict_1.default.equal(body.model, "kokoro");
    strict_1.default.equal(body.voice, "am_adam");
    strict_1.default.equal(body.speed, 1.25);
    strict_1.default.equal(body.response_format, "mp3");
    strict_1.default.equal(req.headers?.Authorization, undefined);
});
(0, node_test_1.test)("ignored controls are reported per provider, never silently dropped", () => {
    strict_1.default.deepEqual((0, tts_js_1.ignoredControls)("elevenlabs", { text: "x", provider: "elevenlabs", speed: 1.5, pitch: 1.2, emotion: "happy:high" }), ["speed 1.5", "pitch 1.2", "emotion happy:high"]);
    strict_1.default.deepEqual((0, tts_js_1.ignoredControls)("cartesia", { text: "x", provider: "cartesia", speed: 1.5, pitch: 1.2 }), ["pitch 1.2"]);
    strict_1.default.deepEqual((0, tts_js_1.ignoredControls)("fish", { text: "x", provider: "fish", speed: 1 }), []);
    strict_1.default.deepEqual((0, tts_js_1.ignoredControls)("kokoro_server", { text: "x", provider: "kokoro_server", speed: 1.5, pitch: 1.2 }), ["pitch 1.2"]);
    strict_1.default.deepEqual((0, tts_js_1.ignoredControls)("kokoro_host", { text: "x", provider: "kokoro_host", speed: 1.5, pitch: 1.2 }), []);
    strict_1.default.equal(tts_js_1.PROVIDER_CAPS.elevenlabs.clone, true);
    strict_1.default.equal(tts_js_1.PROVIDER_CAPS.kokoro_host.clone, false);
});
(0, node_test_1.test)("voice catalogs: ElevenLabs 8, Cartesia 1 builtin, Kokoro 27, matching TtsCatalog.rs", () => {
    strict_1.default.equal(tts_js_1.ELEVENLABS_BUILTIN_VOICES.length, 8);
    strict_1.default.equal(tts_js_1.ELEVENLABS_BUILTIN_VOICES[0].id, "21m00Tcm4TlvDq8ikWAM");
    strict_1.default.equal((0, tts_js_1.builtinVoices)("cartesia").length, 1);
    strict_1.default.equal(tts_js_1.KOKORO_BUILTIN_VOICES.length, 27);
    strict_1.default.ok(tts_js_1.KOKORO_BUILTIN_VOICES.some((v) => v.id === "af_heart"));
    strict_1.default.ok(tts_js_1.KOKORO_BUILTIN_VOICES.some((v) => v.id === "bm_lewis"));
    strict_1.default.deepEqual((0, tts_js_1.builtinVoices)("fish"), []);
    strict_1.default.deepEqual((0, tts_js_1.builtinVoices)("system"), []);
});
(0, node_test_1.test)("key-test and voice-list requests use the documented endpoints and headers", () => {
    const cfg = testConfig();
    const el = (0, tts_js_1.keyTestRequest)("elevenlabs", cfg);
    strict_1.default.equal(el?.url, "https://api.elevenlabs.io/v1/user");
    strict_1.default.equal(el?.headers?.["xi-api-key"], "el-key");
    const cart = (0, tts_js_1.keyTestRequest)("cartesia", cfg);
    strict_1.default.equal(cart?.url, "https://api.cartesia.ai/voices");
    strict_1.default.equal(cart?.headers?.["Cartesia-Version"], "2024-06-10");
    const fish = (0, tts_js_1.keyTestRequest)("fish", cfg);
    strict_1.default.equal(fish?.url, "https://api.fish.audio/wallet/self/package");
    const kokoro = (0, tts_js_1.keyTestRequest)("kokoro_server", cfg);
    strict_1.default.equal(kokoro?.url, "http://192.168.1.10:8880/v1/audio/voices");
    strict_1.default.equal((0, tts_js_1.keyTestRequest)("kokoro_host", cfg), null);
    strict_1.default.equal((0, tts_js_1.keyTestRequest)("system", cfg), null);
    strict_1.default.equal((0, tts_js_1.listVoicesRequest)("fish", cfg)?.url, "https://api.fish.audio/model?page_size=20&page_number=1");
    strict_1.default.equal((0, tts_js_1.listVoicesRequest)("kokoro_host", cfg), null);
});
(0, node_test_1.test)("voice list and key-test parsers handle real shapes and garbage safely", () => {
    const el = (0, tts_js_1.parseElevenlabsVoices)(JSON.stringify({ voices: [
            { voice_id: "abc", name: "Rachel", category: "premade", labels: { gender: "female" } },
            { voice_id: 42, name: "Broken" },
        ] }));
    strict_1.default.equal(el.length, 1);
    strict_1.default.equal(el[0].source, "live");
    strict_1.default.match(el[0].description, /premade/);
    strict_1.default.deepEqual((0, tts_js_1.parseElevenlabsVoices)("not json"), []);
    const cart = (0, tts_js_1.parseCartesiaVoices)(JSON.stringify([{ id: "uuid-1", name: "Skylar", language: "en", gender: "female" }]));
    strict_1.default.equal(cart.length, 1);
    strict_1.default.equal(cart[0].id, "uuid-1");
    strict_1.default.deepEqual((0, tts_js_1.parseCartesiaVoices)("{}"), []);
    const fish = (0, tts_js_1.parseFishVoices)(JSON.stringify({ items: [{ _id: "ref-1", title: "Marcus", languages: ["en"] }] }));
    strict_1.default.equal(fish.length, 1);
    strict_1.default.equal(fish[0].id, "ref-1");
    strict_1.default.match((0, tts_js_1.parseKeyTest)("elevenlabs", { status: 200, body: JSON.stringify({ subscription: { tier: "creator", character_count: 100, character_limit: 100000 } }), ok: true }), /creator.*100\/100000/);
    strict_1.default.match((0, tts_js_1.parseKeyTest)("cartesia", { status: 200, body: "[]", ok: true }), /works/);
    strict_1.default.match((0, tts_js_1.parseKeyTest)("elevenlabs", { status: 401, body: "unauthorized", ok: false }), /failed \(HTTP 401\)/);
    strict_1.default.equal((0, tts_js_1.parseFishAsr)(JSON.stringify({ text: "hello" })), "hello");
    strict_1.default.equal((0, tts_js_1.parseFishAsr)("{}"), null);
});
(0, node_test_1.test)("voice-clone uploads use multipart file fields per provider; Kokoro cannot clone", () => {
    const cfg = testConfig();
    const el = (0, tts_js_1.cloneVoiceUpload)("elevenlabs", cfg, "samples/me.mp3", "My Voice");
    strict_1.default.equal(el?.url, "https://api.elevenlabs.io/v1/voices/add");
    strict_1.default.equal(el?.files[0].field_name, "files");
    strict_1.default.equal(el?.formData?.name, "My Voice");
    const cart = (0, tts_js_1.cloneVoiceUpload)("cartesia", cfg, "samples/me.mp3", "My Voice");
    strict_1.default.equal(cart?.url, "https://api.cartesia.ai/voices/clone");
    strict_1.default.equal(cart?.files[0].field_name, "clip");
    const fish = (0, tts_js_1.cloneVoiceUpload)("fish", cfg, "samples/me.mp3", "My Voice", "desc");
    strict_1.default.equal(fish?.url, "https://api.fish.audio/model");
    strict_1.default.equal(fish?.files[0].field_name, "voices");
    strict_1.default.equal(fish?.formData?.train_mode, "fast");
    strict_1.default.equal((0, tts_js_1.cloneVoiceUpload)("kokoro_host", cfg, "samples/me.mp3", "X"), null);
    strict_1.default.equal((0, tts_js_1.cloneVoiceUpload)("system", cfg, "samples/me.mp3", "X"), null);
    strict_1.default.equal((0, tts_js_1.parseCloneResult)("elevenlabs", { status: 200, body: JSON.stringify({ voice_id: "v-1" }), ok: true }), "v-1");
    strict_1.default.equal((0, tts_js_1.parseCloneResult)("cartesia", { status: 200, body: JSON.stringify({ id: "uuid-9" }), ok: true }), "uuid-9");
    strict_1.default.equal((0, tts_js_1.parseCloneResult)("fish", { status: 200, body: JSON.stringify({ _id: "ref-9" }), ok: true }), "ref-9");
    const asr = (0, tts_js_1.fishAsrUpload)(cfg, "audio/clip.mp3", "en");
    strict_1.default.equal(asr.url, "https://api.fish.audio/v1/asr");
    strict_1.default.equal(asr.files[0].field_name, "audio");
});
/* ---------- EPUB / audiobook ---------- */
function crc32(buf) {
    let table = crc32.table;
    if (!table) {
        table = [];
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++)
                c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            table[n] = c >>> 0;
        }
        crc32.table = table;
    }
    let crc = 0xffffffff;
    for (const byte of buf)
        crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}
/** Builds a minimal valid EPUB zip in memory (stored + deflated entries). */
function buildTestEpub() {
    const files = [
        { name: "mimetype", data: Buffer.from("application/epub+zip", "utf8"), method: 0 },
        { name: "META-INF/container.xml", data: Buffer.from('<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>', "utf8"), method: 8 },
        { name: "OEBPS/content.opf", data: Buffer.from('<?xml version="1.0"?><package><metadata><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">Test Book</dc:title></metadata><manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>', "utf8"), method: 8 },
        { name: "OEBPS/ch1.xhtml", data: Buffer.from('<html><head><title>First</title></head><body><h1>First</h1><p>Hello world. This is chapter one.</p><p>Second paragraph here.</p></body></html>', "utf8"), method: 8 },
        { name: "OEBPS/ch2.xhtml", data: Buffer.from('<html><head><title>Second</title></head><body><h1>Second</h1><p>Chapter two text &amp; more.</p></body></html>', "utf8"), method: 0 },
    ];
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const file of files) {
        const nameBuf = Buffer.from(file.name, "utf8");
        const compressed = file.method === 8 ? node_zlib_1.default.deflateRawSync(file.data) : file.data;
        const crc = crc32(file.data);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x0800, 6); // UTF-8 flag
        local.writeUInt16LE(file.method, 8);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(compressed.length, 18);
        local.writeUInt32LE(file.data.length, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        localParts.push(local, nameBuf, compressed);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x0800, 8);
        central.writeUInt16LE(file.method, 10);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(compressed.length, 20);
        central.writeUInt32LE(file.data.length, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt32LE(offset, 42);
        centralParts.push(central, nameBuf);
        offset += 30 + nameBuf.length + compressed.length;
    }
    const centralDir = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(files.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    return Buffer.concat([...localParts, centralDir, eocd]);
}
(0, node_test_1.test)("ZipArchive + parseEpub: spine order, titles, entities, stored and deflated entries", () => {
    const epub = buildTestEpub();
    const zip = new epub_js_1.ZipArchive(new Uint8Array(epub));
    strict_1.default.equal(zip.getText("mimetype"), "application/epub+zip");
    strict_1.default.equal(zip.getText("missing.txt"), null);
    const parsed = (0, epub_js_1.parseEpub)(new Uint8Array(epub));
    strict_1.default.equal(parsed.title, "Test Book");
    strict_1.default.equal(parsed.chapters.length, 2);
    strict_1.default.equal(parsed.chapters[0].title, "First");
    strict_1.default.match(parsed.chapters[0].text, /Hello world/);
    strict_1.default.match(parsed.chapters[0].text, /Second paragraph/);
    strict_1.default.equal(parsed.chapters[1].title, "Second");
    strict_1.default.match(parsed.chapters[1].text, /Chapter two text & more/);
    strict_1.default.throws(() => (0, epub_js_1.parseEpub)(new Uint8Array(Buffer.from("not a zip"))), /Not a ZIP/);
});
(0, node_test_1.test)("xhtmlToText strips tags, keeps paragraphs, decodes entities", () => {
    const { title, text } = (0, epub_js_1.xhtmlToText)('<html><head><title>My Ch</title></head><body><p>One &amp; two.</p><script>var x = 1;</script><p>Three.</p></body></html>');
    strict_1.default.equal(title, "My Ch");
    strict_1.default.match(text, /One & two\./);
    strict_1.default.match(text, /Three\./);
    strict_1.default.equal(text.includes("var x"), false);
});
(0, node_test_1.test)("Markdown chapters split on headings and clean markup for speech", () => {
    const md = "# Book\n\nIntro text.\n\n## Chapter One\n\nBody with [a link](https://example.com) and `code`.\n\n```ts\nconst x = 1;\n```\n\nMore body.\n";
    const chapters = (0, epub_js_1.splitMarkdownChapters)("book.md", md);
    strict_1.default.equal(chapters.length, 2);
    strict_1.default.equal(chapters[0].title, "Book");
    strict_1.default.equal(chapters[1].title, "Chapter One");
    strict_1.default.match(chapters[1].text, /a link/);
    strict_1.default.equal(chapters[1].text.includes("https://example.com"), false);
    strict_1.default.equal(chapters[1].text.includes("const x"), false);
    strict_1.default.equal((0, epub_js_1.markdownToSpeechText)("Hello **bold** and *em*."), "Hello bold and em.");
    strict_1.default.deepEqual((0, epub_js_1.splitMarkdownChapters)("one.md", "just text"), [{ index: 1, title: "one.md", text: "just text", chars: 9 }]);
});
(0, node_test_1.test)("plain-text chapters split at paragraph boundaries and never drop text", () => {
    const text = "Para one here.\n\nPara two here.\n\nPara three here.";
    const chapters = (0, epub_js_1.splitTextChapters)(text, 30);
    strict_1.default.ok(chapters.length >= 2);
    strict_1.default.equal(chapters.map((c) => c.text).join("\n\n"), text);
    const long = (0, epub_js_1.splitTextChapters)("word ".repeat(100), 50);
    strict_1.default.ok(long.length > 1);
    strict_1.default.equal(long.map((c) => c.text).join(" ").replace(/\s+/g, " ").trim(), "word ".repeat(100).trim());
    strict_1.default.deepEqual((0, epub_js_1.splitTextChapters)("   ", 100), []);
});
(0, node_test_1.test)("chunkTextForSpeech splits at paragraph, sentence, then word boundaries without loss", () => {
    const text = "First sentence here. Second sentence here! Third one?\n\nNew paragraph starts now and keeps going with more words to fill.";
    const chunks = (0, epub_js_1.chunkTextForSpeech)(text, 40);
    strict_1.default.ok(chunks.every((c) => c.length <= 40));
    strict_1.default.equal(chunks.join(" ").replace(/\s+/g, " ").trim(), text.replace(/\s+/g, " ").trim());
    strict_1.default.deepEqual((0, epub_js_1.chunkTextForSpeech)("", 100), []);
    strict_1.default.deepEqual((0, epub_js_1.chunkTextForSpeech)("short", 100), ["short"]);
    const oneWord = (0, epub_js_1.chunkTextForSpeech)("x".repeat(120), 50);
    strict_1.default.equal(oneWord.length, 3);
    strict_1.default.equal(oneWord.join(""), "x".repeat(120));
});
(0, node_test_1.test)("planAudiobook counts chunks and refuses PDF honestly", () => {
    const cfg = (0, config_js_1.defaultVoiceStudioConfig)();
    const plan = (0, epub_js_1.planAudiobook)("book.md", "# A\n\nHello world.\n\n# B\n\nMore text here.", null, cfg.chunkChars, cfg.audiobookChapterChars);
    strict_1.default.equal(plan.sourceKind, "md");
    strict_1.default.equal(plan.chapters.length, 2);
    strict_1.default.equal(plan.totalChunks, 2);
    strict_1.default.match(plan.limits, /PDF is not supported/);
    const epubPlan = (0, epub_js_1.planAudiobook)("test.epub", null, new Uint8Array(buildTestEpub()), cfg.chunkChars, cfg.audiobookChapterChars);
    strict_1.default.equal(epubPlan.sourceKind, "epub");
    strict_1.default.equal(epubPlan.title, "Test Book");
    strict_1.default.equal(epubPlan.chapters.length, 2);
    strict_1.default.throws(() => (0, epub_js_1.planAudiobook)("book.pdf", null, null, 1000, 8000), /PDF files are not supported/);
    strict_1.default.throws(() => (0, epub_js_1.planAudiobook)("book.docx", null, null, 1000, 8000), /Unsupported file type/);
    strict_1.default.equal((0, epub_js_1.kindForPath)("a.EPUB"), "epub");
    strict_1.default.equal((0, epub_js_1.kindForPath)("a.PDF"), "pdf");
});
/* ---------- separation ---------- */
(0, node_test_1.test)("LALAL.AI request builders follow the documented upload/split/check/delete flow", () => {
    const cfg = testConfig();
    const upload = (0, separation_js_1.lalalUploadRequest)(cfg, "songs/mix.mp3");
    strict_1.default.equal(upload.url, "https://www.lalal.ai/api/v1/upload/");
    strict_1.default.equal(upload.headers?.["X-License-Key"], "lalal-key");
    strict_1.default.equal(upload.files[0].field_name, "file");
    const split = (0, separation_js_1.lalalSplitRequest)(cfg, "src-1", { kind: "stem_separator", stem: "vocals", splitter: "orion" });
    strict_1.default.equal(split.url, "https://www.lalal.ai/api/v1/split/stem_separator/");
    const splitBody = JSON.parse(split.body ?? "{}");
    strict_1.default.equal(splitBody.id, "src-1");
    strict_1.default.equal(splitBody.stem, "vocals");
    strict_1.default.equal(splitBody.splitter, "orion");
    const clean = (0, separation_js_1.lalalSplitRequest)(cfg, "src-1", { kind: "voice_clean", noiseCancelling: 2 });
    strict_1.default.equal(clean.url, "https://www.lalal.ai/api/v1/split/voice_clean/");
    strict_1.default.equal(JSON.parse(clean.body ?? "{}").noise_cancelling, 2);
    const demuser = (0, separation_js_1.lalalSplitRequest)(cfg, "src-1", { kind: "demuser" });
    strict_1.default.equal(demuser.url, "https://www.lalal.ai/api/v1/split/demuser/");
    const check = (0, separation_js_1.lalalCheckRequest)(cfg, "task-1");
    strict_1.default.equal(check.url, "https://www.lalal.ai/api/v1/check/");
    strict_1.default.equal(JSON.parse(check.body ?? "{}").id, "task-1");
    const del = (0, separation_js_1.lalalDeleteRequest)(cfg, "src-1");
    strict_1.default.equal(del.url, "https://www.lalal.ai/api/v1/delete/");
    strict_1.default.equal((0, separation_js_1.parseLalalUpload)(JSON.stringify({ id: "src-9" })), "src-9");
    strict_1.default.equal((0, separation_js_1.parseLalalTaskId)(JSON.stringify({ id: "task-9" })), "task-9");
    const done = (0, separation_js_1.parseLalalCheck)(JSON.stringify({ state: "success", result: { vocals: "https://cdn.example/v.mp3" } }));
    strict_1.default.equal(done.state, "success");
    strict_1.default.equal(done.stems.vocals, "https://cdn.example/v.mp3");
    strict_1.default.equal((0, separation_js_1.parseLalalCheck)(JSON.stringify({ state: "error", error: "bad file" })).error, "bad file");
    strict_1.default.equal((0, separation_js_1.parseLalalCheck)("garbage").state, "unknown");
    strict_1.default.deepEqual(separation_js_1.LALAL_STEMS, ["vocals", "drum", "bass", "piano", "electric_guitar", "acoustic_guitar", "synthesizer", "strings", "wind"]);
});
(0, node_test_1.test)("local server contract and separation readiness are explicit", () => {
    const cfg = testConfig();
    const req = (0, separation_js_1.localSeparationRequest)({ ...cfg, localSeparationUrl: "http://192.168.1.10:8080/" }, "songs/mix.mp3", ["vocals", "drums"]);
    strict_1.default.equal(req.url, "http://192.168.1.10:8080/separate");
    strict_1.default.equal(req.files[0].field_name, "file");
    strict_1.default.equal(req.formData?.stems, "vocals,drums");
    const parsed = (0, separation_js_1.parseLocalSeparation)(JSON.stringify({ stems: { vocals: "aGVsbG8=", drums: "https://x/d.mp3" } }));
    strict_1.default.equal(parsed.stems.vocals, "aGVsbG8=");
    strict_1.default.deepEqual(Object.keys((0, separation_js_1.parseLocalSeparation)("not json").stems), []);
    strict_1.default.deepEqual((0, separation_js_1.parseStems)("vocals, drums,,BASS"), ["vocals", "drums", "bass"]);
    strict_1.default.equal((0, separation_js_1.separationReadiness)({ ...cfg, lalalApiKey: "" }).ready, false);
    strict_1.default.equal((0, separation_js_1.separationReadiness)(cfg).ready, true);
    strict_1.default.equal((0, separation_js_1.separationReadiness)({ ...cfg, separationMode: "local_server", localSeparationUrl: "" }).ready, false);
    strict_1.default.equal((0, separation_js_1.separationReadiness)({ ...cfg, separationMode: "local_server", localSeparationUrl: "http://x:8080" }).ready, true);
    const report = (0, separation_js_1.separationOptionsReport)({ ...cfg, lalalApiKey: "" });
    strict_1.default.match(report, /MVSEP/);
    strict_1.default.match(report, /BandLab/);
    strict_1.default.match(report, /not possible/);
    strict_1.default.match(report, /LALAL.AI cloud: no key configured/);
});
/* ---------- ElevenLabs Music (Suno alternative) ---------- */
const music_js_1 = require("../src/music.js");
(0, node_test_1.test)("music prompt request carries every documented option", () => {
    const cfg = testConfig();
    const req = (0, music_js_1.elevenlabsMusicRequest)({
        prompt: "  a synthwave song about rain  ",
        model: "music_v2_5",
        lengthMs: 90000,
        forceInstrumental: true,
        outputFormat: "mp3_44100_192",
        seed: 42,
    }, cfg);
    strict_1.default.equal(req.url, "https://api.elevenlabs.io/v1/music");
    strict_1.default.equal(req.method, "POST");
    strict_1.default.equal(req.headers?.["xi-api-key"], "el-key");
    strict_1.default.equal(req.responseType, "arraybuffer");
    strict_1.default.deepEqual(JSON.parse(req.body ?? "{}"), {
        model_id: "music_v2_5",
        prompt: "a synthwave song about rain",
        music_length_ms: 90000,
        force_instrumental: true,
        output_format: "mp3_44100_192",
        seed: 42,
    });
});
(0, node_test_1.test)("music defaults come from settings, auto format is omitted, length 0 means model decides", () => {
    const cfg = { ...testConfig(), musicModel: "music_v1", musicLengthMs: 60000, musicForceInstrumental: true };
    const req = (0, music_js_1.elevenlabsMusicRequest)({ prompt: "lofi" }, cfg);
    strict_1.default.deepEqual(JSON.parse(req.body ?? "{}"), {
        model_id: "music_v1",
        prompt: "lofi",
        music_length_ms: 60000,
        force_instrumental: true,
    });
    const decided = (0, music_js_1.elevenlabsMusicRequest)({ prompt: "lofi" }, testConfig());
    strict_1.default.deepEqual(JSON.parse(decided.body ?? "{}"), { model_id: "music_v2", prompt: "lofi" });
});
(0, node_test_1.test)("music composition plan request and mutual exclusion rules", () => {
    const cfg = testConfig();
    const plan = (0, music_js_1.parseCompositionPlan)(JSON.stringify({ chunks: [{ text: "[Intro]", duration_ms: 10000 }] }));
    const req = (0, music_js_1.elevenlabsMusicRequest)({ compositionPlan: plan }, cfg);
    strict_1.default.deepEqual(JSON.parse(req.body ?? "{}"), { model_id: "music_v2", composition_plan: plan });
    strict_1.default.throws(() => (0, music_js_1.elevenlabsMusicRequest)({ prompt: "x", compositionPlan: plan }, cfg), /mutually exclusive/);
    strict_1.default.throws(() => (0, music_js_1.elevenlabsMusicRequest)({}, cfg), /needs a prompt or a composition_plan/);
    strict_1.default.throws(() => (0, music_js_1.elevenlabsMusicRequest)({ compositionPlan: plan, lengthMs: 60000 }, cfg), /prompt calls only/);
    strict_1.default.throws(() => (0, music_js_1.elevenlabsMusicRequest)({ compositionPlan: plan, forceInstrumental: true }, cfg), /prompt calls only/);
    strict_1.default.throws(() => (0, music_js_1.parseCompositionPlan)("not json"), /not valid JSON/);
    strict_1.default.throws(() => (0, music_js_1.parseCompositionPlan)("{}"), /chunks array/);
    strict_1.default.equal((0, music_js_1.parseCompositionPlan)(""), undefined);
});
(0, node_test_1.test)("music plan request drafts at no credit cost", () => {
    const req = (0, music_js_1.elevenlabsMusicPlanRequest)("  jazz trio  ", 120000, testConfig());
    strict_1.default.equal(req.url, "https://api.elevenlabs.io/v1/music/plan");
    strict_1.default.deepEqual(JSON.parse(req.body ?? "{}"), { prompt: "jazz trio", music_length_ms: 120000 });
    strict_1.default.throws(() => (0, music_js_1.elevenlabsMusicPlanRequest)(" ", undefined, testConfig()), /prompt is required/);
});
(0, node_test_1.test)("music option validation: model, length range, output format, extension", () => {
    strict_1.default.equal((0, music_js_1.parseMusicModel)("music_v2_5", "music_v2"), "music_v2_5");
    strict_1.default.equal((0, music_js_1.parseMusicModel)("bogus", "music_v1"), "music_v1");
    strict_1.default.equal((0, music_js_1.parseMusicModel)(undefined, "bogus"), "music_v2");
    strict_1.default.equal((0, music_js_1.parseMusicLengthMs)(0), undefined);
    strict_1.default.equal((0, music_js_1.parseMusicLengthMs)(3000), 3000);
    strict_1.default.equal((0, music_js_1.parseMusicLengthMs)(600000), 600000);
    strict_1.default.throws(() => (0, music_js_1.parseMusicLengthMs)(2999), /out of range/);
    strict_1.default.throws(() => (0, music_js_1.parseMusicLengthMs)(600001), /out of range/);
    strict_1.default.equal((0, music_js_1.parseMusicOutputFormat)("opus_48000_128", "auto"), "opus_48000_128");
    strict_1.default.throws(() => (0, music_js_1.parseMusicOutputFormat)("wav", "auto"), /Invalid music output_format/);
    strict_1.default.equal((0, music_js_1.musicFileExtension)("auto"), "mp3");
    strict_1.default.equal((0, music_js_1.musicFileExtension)("pcm_44100"), "pcm");
    strict_1.default.equal((0, music_js_1.musicFileExtension)("opus_48000_64"), "opus");
});
(0, node_test_1.test)("music config normalize clamps and defaults every music option", () => {
    const cfg = (0, config_js_1.normalizeVoiceStudioConfig)({
        musicModel: "bogus", musicLengthMs: 9999999, musicForceInstrumental: "yes", musicOutputFormat: "wav",
    });
    strict_1.default.equal(cfg.musicModel, "music_v2");
    strict_1.default.equal(cfg.musicLengthMs, 600000);
    strict_1.default.equal(cfg.musicForceInstrumental, false);
    strict_1.default.equal(cfg.musicOutputFormat, "auto");
    const kept = (0, config_js_1.normalizeVoiceStudioConfig)({
        musicModel: "music_v2_5", musicLengthMs: 45000, musicForceInstrumental: true, musicOutputFormat: "mp3_44100_128",
    });
    strict_1.default.equal(kept.musicModel, "music_v2_5");
    strict_1.default.equal(kept.musicLengthMs, 45000);
    strict_1.default.equal(kept.musicForceInstrumental, true);
    strict_1.default.equal(kept.musicOutputFormat, "mp3_44100_128");
    strict_1.default.equal((0, config_js_1.normalizeVoiceStudioConfig)({ musicLengthMs: 0 }).musicLengthMs, 0);
    strict_1.default.equal((0, config_js_1.defaultVoiceStudioConfig)().musicModel, "music_v2");
});
