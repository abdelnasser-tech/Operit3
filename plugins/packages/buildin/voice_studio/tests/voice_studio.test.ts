import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";

import { base64ToBytes, bytesToBase64, utf8Decode, utf8Encode } from "../src/bytes.js";
import { inflateRaw } from "../src/inflate.js";
import {
  defaultVoiceStudioConfig, normalizeVoiceStudioConfig, publicVoiceStudioConfig,
} from "../src/config.js";
import {
  ELEVENLABS_BUILTIN_VOICES, KOKORO_BUILTIN_VOICES, builtinVoices, cartesiaSpeedName,
  cartesiaTtsRequest, cloneVoiceUpload, elevenlabsTtsRequest, fishAsrUpload, fishTtsRequest,
  ignoredControls, keyTestRequest, kokoroServerTtsRequest, listVoicesRequest,
  parseCartesiaVoices, parseCloneResult, parseElevenlabsVoices, parseFishAsr, parseFishVoices,
  parseKeyTest, PROVIDER_CAPS,
} from "../src/tts.js";
import {
  chunkTextForSpeech, kindForPath, markdownToSpeechText, parseEpub, planAudiobook,
  splitMarkdownChapters, splitTextChapters, xhtmlToText, ZipArchive,
} from "../src/epub.js";
import {
  LALAL_STEMS, lalalCheckRequest, lalalDeleteRequest, lalalSplitRequest, lalalUploadRequest,
  localSeparationRequest, parseLalalCheck, parseLalalTaskId, parseLalalUpload,
  parseLocalSeparation, parseStems, separationOptionsReport, separationReadiness,
} from "../src/separation.js";

/* ---------- bytes / inflate ---------- */

test("base64 and UTF-8 helpers round-trip against node Buffer", () => {
  const text = "Hello, world! Kokoro \u5fc3\u60c5 \uD83C\uDFB5";
  const encoded = Buffer.from(text, "utf8").toString("base64");
  assert.equal(bytesToBase64(utf8Encode(text)), encoded);
  assert.deepEqual(Array.from(base64ToBytes(encoded)), Array.from(Buffer.from(text, "utf8")));
  assert.equal(utf8Decode(utf8Encode(text)), text);
  assert.equal(utf8Decode(base64ToBytes("aGVsbG8=")), "hello");
  assert.equal(bytesToBase64(new Uint8Array([104, 101, 108, 108, 111])), "aGVsbG8=");
  assert.throws(() => base64ToBytes("!!!"), /Invalid base64/);
});

test("inflateRaw decodes stored, fixed, and dynamic Huffman streams like node zlib", () => {
  const cases = [
    "",
    "hello",
    "word ".repeat(500),
    "The quick brown fox jumps over the lazy dog. ".repeat(50),
    "aaaaaaaaaabbbbbbbbbbccccccccccddddddddddeeeeeeeeee",
  ];
  for (const text of cases) {
    for (const level of [0, 1, 6, 9]) {
      const compressed = zlib.deflateRawSync(Buffer.from(text, "utf8"), { level });
      assert.equal(utf8Decode(inflateRaw(new Uint8Array(compressed))), text);
    }
  }
  assert.throws(() => inflateRaw(new Uint8Array([0xff, 0xff, 0xff])), /DEFLATE/);
});

/* ---------- config ---------- */

test("config normalize clamps every option and never leaks keys through the public view", () => {
  const cfg = normalizeVoiceStudioConfig({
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
  assert.equal(cfg.defaultProvider, "elevenlabs");
  assert.equal(cfg.elevenlabsApiKey, "sk-secret");
  assert.equal(cfg.elevenlabsStability, 1);
  assert.equal(cfg.elevenlabsSimilarity, 0);
  assert.equal(cfg.defaultSpeed, 4);
  assert.equal(cfg.defaultPitch, 0.5);
  assert.equal(cfg.chunkChars, 200);
  assert.equal(cfg.audiobookMaxChapters, 500);
  assert.equal(cfg.outputFormat, "mp3");
  assert.equal(cfg.fishLatency, "normal");
  assert.equal(cfg.separationMode, "lalal");
  const pub = publicVoiceStudioConfig(cfg);
  assert.equal(pub.elevenlabsKeyConfigured, true);
  assert.equal(pub.lalalKeyConfigured, true);
  assert.equal("elevenlabsApiKey" in pub, false);
  assert.equal("lalalApiKey" in pub, false);
  assert.equal(JSON.stringify(pub).includes("sk-secret"), false);
  assert.equal(JSON.stringify(pub).includes("lalal-secret"), false);
  assert.deepEqual(normalizeVoiceStudioConfig(null), defaultVoiceStudioConfig());
  assert.deepEqual(normalizeVoiceStudioConfig("garbage"), defaultVoiceStudioConfig());
});

/* ---------- TTS request building ---------- */

function testConfig() {
  return {
    ...defaultVoiceStudioConfig(),
    elevenlabsApiKey: "el-key",
    cartesiaApiKey: "cart-key",
    fishApiKey: "fish-key",
    lalalApiKey: "lalal-key",
    kokoroServerUrl: "http://192.168.1.10:8880",
  };
}

test("ElevenLabs request: URL, xi-api-key header, voice settings, MP3 output", () => {
  const cfg = testConfig();
  const req = elevenlabsTtsRequest({ text: "Hello", provider: "elevenlabs" }, cfg);
  assert.equal(req.url, "https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM?output_format=mp3_44100_128");
  assert.equal(req.method, "POST");
  assert.equal(req.headers?.["xi-api-key"], "el-key");
  assert.equal(req.responseType, "arraybuffer");
  const body = JSON.parse(req.body ?? "{}");
  assert.equal(body.text, "Hello");
  assert.equal(body.model_id, "eleven_multilingual_v2");
  assert.equal(body.voice_settings.stability, 0.5);
  assert.equal(body.voice_settings.similarity_boost, 0.75);
  assert.equal(body.voice_settings.use_speaker_boost, true);
  // No speed/pitch field exists in the ElevenLabs API: the builder must not invent one.
  assert.equal("speed" in body, false);
  assert.equal("pitch" in body, false);
});

test("Cartesia request: version header, voice id mode, speed mapping, emotion controls", () => {
  const cfg = testConfig();
  const req = cartesiaTtsRequest({ text: "Hello", provider: "cartesia", speed: 1.8, emotion: "positivity:highest" }, cfg);
  assert.equal(req.url, "https://api.cartesia.ai/tts/bytes");
  assert.equal(req.headers?.["X-API-Key"], "cart-key");
  assert.equal(req.headers?.["Cartesia-Version"], "2024-06-10");
  const body = JSON.parse(req.body ?? "{}");
  assert.equal(body.model_id, "sonic-3");
  assert.equal(body.transcript, "Hello");
  assert.deepEqual(body.voice, { mode: "id", id: "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4" });
  assert.equal(body.language, "en");
  assert.deepEqual(body.experimental_controls, { speed: "fastest", emotion: ["positivity:highest"] });
  const plain = cartesiaTtsRequest({ text: "Hi", provider: "cartesia" }, cfg);
  assert.equal("experimental_controls" in JSON.parse(plain.body ?? "{}"), false);
  assert.equal(cartesiaSpeedName(0.4), "slowest");
  assert.equal(cartesiaSpeedName(0.7), "slow");
  assert.equal(cartesiaSpeedName(1), "normal");
  assert.equal(cartesiaSpeedName(1.4), "fast");
  assert.equal(cartesiaSpeedName(2), "fastest");
});

test("Fish Audio request: Bearer auth, model header, reference id, wav format", () => {
  const cfg = { ...testConfig(), fishVoice: "ref-123" };
  const req = fishTtsRequest({ text: "Hello", provider: "fish", outputFormat: "wav" }, cfg);
  assert.equal(req.url, "https://api.fish.audio/v1/tts");
  assert.equal(req.headers?.Authorization, "Bearer fish-key");
  assert.equal(req.headers?.model, "s3-pro");
  const body = JSON.parse(req.body ?? "{}");
  assert.equal(body.reference_id, "ref-123");
  assert.equal(body.format, "wav");
  assert.equal(body.normalize, true);
  const noVoice = fishTtsRequest({ text: "Hi", provider: "fish" }, testConfig());
  assert.equal("reference_id" in JSON.parse(noVoice.body ?? "{}"), false);
});

test("Kokoro server request: OpenAI-compatible speech endpoint with speed, no key", () => {
  const cfg = testConfig();
  const req = kokoroServerTtsRequest({ text: "Hello", provider: "kokoro_server", voice: "am_adam", speed: 1.25 }, cfg);
  assert.equal(req.url, "http://192.168.1.10:8880/v1/audio/speech");
  const body = JSON.parse(req.body ?? "{}");
  assert.equal(body.model, "kokoro");
  assert.equal(body.voice, "am_adam");
  assert.equal(body.speed, 1.25);
  assert.equal(body.response_format, "mp3");
  assert.equal(req.headers?.Authorization, undefined);
});

test("ignored controls are reported per provider, never silently dropped", () => {
  assert.deepEqual(ignoredControls("elevenlabs", { text: "x", provider: "elevenlabs", speed: 1.5, pitch: 1.2, emotion: "happy:high" }), ["speed 1.5", "pitch 1.2", "emotion happy:high"]);
  assert.deepEqual(ignoredControls("cartesia", { text: "x", provider: "cartesia", speed: 1.5, pitch: 1.2 }), ["pitch 1.2"]);
  assert.deepEqual(ignoredControls("fish", { text: "x", provider: "fish", speed: 1 }), []);
  assert.deepEqual(ignoredControls("kokoro_server", { text: "x", provider: "kokoro_server", speed: 1.5, pitch: 1.2 }), ["pitch 1.2"]);
  assert.deepEqual(ignoredControls("kokoro_host", { text: "x", provider: "kokoro_host", speed: 1.5, pitch: 1.2 }), []);
  assert.equal(PROVIDER_CAPS.elevenlabs.clone, true);
  assert.equal(PROVIDER_CAPS.kokoro_host.clone, false);
});

test("voice catalogs: ElevenLabs 8, Cartesia 1 builtin, Kokoro 27, matching TtsCatalog.rs", () => {
  assert.equal(ELEVENLABS_BUILTIN_VOICES.length, 8);
  assert.equal(ELEVENLABS_BUILTIN_VOICES[0].id, "21m00Tcm4TlvDq8ikWAM");
  assert.equal(builtinVoices("cartesia").length, 1);
  assert.equal(KOKORO_BUILTIN_VOICES.length, 27);
  assert.ok(KOKORO_BUILTIN_VOICES.some((v) => v.id === "af_heart"));
  assert.ok(KOKORO_BUILTIN_VOICES.some((v) => v.id === "bm_lewis"));
  assert.deepEqual(builtinVoices("fish"), []);
  assert.deepEqual(builtinVoices("system"), []);
});

test("key-test and voice-list requests use the documented endpoints and headers", () => {
  const cfg = testConfig();
  const el = keyTestRequest("elevenlabs", cfg);
  assert.equal(el?.url, "https://api.elevenlabs.io/v1/user");
  assert.equal(el?.headers?.["xi-api-key"], "el-key");
  const cart = keyTestRequest("cartesia", cfg);
  assert.equal(cart?.url, "https://api.cartesia.ai/voices");
  assert.equal(cart?.headers?.["Cartesia-Version"], "2024-06-10");
  const fish = keyTestRequest("fish", cfg);
  assert.equal(fish?.url, "https://api.fish.audio/wallet/self/package");
  const kokoro = keyTestRequest("kokoro_server", cfg);
  assert.equal(kokoro?.url, "http://192.168.1.10:8880/v1/audio/voices");
  assert.equal(keyTestRequest("kokoro_host", cfg), null);
  assert.equal(keyTestRequest("system", cfg), null);
  assert.equal(listVoicesRequest("fish", cfg)?.url, "https://api.fish.audio/model?page_size=20&page_number=1");
  assert.equal(listVoicesRequest("kokoro_host", cfg), null);
});

test("voice list and key-test parsers handle real shapes and garbage safely", () => {
  const el = parseElevenlabsVoices(JSON.stringify({ voices: [
    { voice_id: "abc", name: "Rachel", category: "premade", labels: { gender: "female" } },
    { voice_id: 42, name: "Broken" },
  ] }));
  assert.equal(el.length, 1);
  assert.equal(el[0].source, "live");
  assert.match(el[0].description, /premade/);
  assert.deepEqual(parseElevenlabsVoices("not json"), []);
  const cart = parseCartesiaVoices(JSON.stringify([{ id: "uuid-1", name: "Skylar", language: "en", gender: "female" }]));
  assert.equal(cart.length, 1);
  assert.equal(cart[0].id, "uuid-1");
  assert.deepEqual(parseCartesiaVoices("{}"), []);
  const fish = parseFishVoices(JSON.stringify({ items: [{ _id: "ref-1", title: "Marcus", languages: ["en"] }] }));
  assert.equal(fish.length, 1);
  assert.equal(fish[0].id, "ref-1");
  assert.match(parseKeyTest("elevenlabs", { status: 200, body: JSON.stringify({ subscription: { tier: "creator", character_count: 100, character_limit: 100000 } }), ok: true }), /creator.*100\/100000/);
  assert.match(parseKeyTest("cartesia", { status: 200, body: "[]", ok: true }), /works/);
  assert.match(parseKeyTest("elevenlabs", { status: 401, body: "unauthorized", ok: false }), /failed \(HTTP 401\)/);
  assert.equal(parseFishAsr(JSON.stringify({ text: "hello" })), "hello");
  assert.equal(parseFishAsr("{}"), null);
});

test("voice-clone uploads use multipart file fields per provider; Kokoro cannot clone", () => {
  const cfg = testConfig();
  const el = cloneVoiceUpload("elevenlabs", cfg, "samples/me.mp3", "My Voice");
  assert.equal(el?.url, "https://api.elevenlabs.io/v1/voices/add");
  assert.equal(el?.files[0].field_name, "files");
  assert.equal(el?.formData?.name, "My Voice");
  const cart = cloneVoiceUpload("cartesia", cfg, "samples/me.mp3", "My Voice");
  assert.equal(cart?.url, "https://api.cartesia.ai/voices/clone");
  assert.equal(cart?.files[0].field_name, "clip");
  const fish = cloneVoiceUpload("fish", cfg, "samples/me.mp3", "My Voice", "desc");
  assert.equal(fish?.url, "https://api.fish.audio/model");
  assert.equal(fish?.files[0].field_name, "voices");
  assert.equal(fish?.formData?.train_mode, "fast");
  assert.equal(cloneVoiceUpload("kokoro_host", cfg, "samples/me.mp3", "X"), null);
  assert.equal(cloneVoiceUpload("system", cfg, "samples/me.mp3", "X"), null);
  assert.equal(parseCloneResult("elevenlabs", { status: 200, body: JSON.stringify({ voice_id: "v-1" }), ok: true }), "v-1");
  assert.equal(parseCloneResult("cartesia", { status: 200, body: JSON.stringify({ id: "uuid-9" }), ok: true }), "uuid-9");
  assert.equal(parseCloneResult("fish", { status: 200, body: JSON.stringify({ _id: "ref-9" }), ok: true }), "ref-9");
  const asr = fishAsrUpload(cfg, "audio/clip.mp3", "en");
  assert.equal(asr.url, "https://api.fish.audio/v1/asr");
  assert.equal(asr.files[0].field_name, "audio");
});

/* ---------- EPUB / audiobook ---------- */

function crc32(buf: Buffer): number {
  let table = (crc32 as unknown as { table?: number[] }).table;
  if (!table) {
    table = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    (crc32 as unknown as { table: number[] }).table = table;
  }
  let crc = 0xffffffff;
  for (const byte of buf) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Builds a minimal valid EPUB zip in memory (stored + deflated entries). */
function buildTestEpub(): Buffer {
  const files: { name: string; data: Buffer; method: number }[] = [
    { name: "mimetype", data: Buffer.from("application/epub+zip", "utf8"), method: 0 },
    { name: "META-INF/container.xml", data: Buffer.from('<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>', "utf8"), method: 8 },
    { name: "OEBPS/content.opf", data: Buffer.from('<?xml version="1.0"?><package><metadata><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">Test Book</dc:title></metadata><manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>', "utf8"), method: 8 },
    { name: "OEBPS/ch1.xhtml", data: Buffer.from('<html><head><title>First</title></head><body><h1>First</h1><p>Hello world. This is chapter one.</p><p>Second paragraph here.</p></body></html>', "utf8"), method: 8 },
    { name: "OEBPS/ch2.xhtml", data: Buffer.from('<html><head><title>Second</title></head><body><h1>Second</h1><p>Chapter two text &amp; more.</p></body></html>', "utf8"), method: 0 },
  ];
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const compressed = file.method === 8 ? zlib.deflateRawSync(file.data) : file.data;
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

test("ZipArchive + parseEpub: spine order, titles, entities, stored and deflated entries", () => {
  const epub = buildTestEpub();
  const zip = new ZipArchive(new Uint8Array(epub));
  assert.equal(zip.getText("mimetype"), "application/epub+zip");
  assert.equal(zip.getText("missing.txt"), null);
  const parsed = parseEpub(new Uint8Array(epub));
  assert.equal(parsed.title, "Test Book");
  assert.equal(parsed.chapters.length, 2);
  assert.equal(parsed.chapters[0].title, "First");
  assert.match(parsed.chapters[0].text, /Hello world/);
  assert.match(parsed.chapters[0].text, /Second paragraph/);
  assert.equal(parsed.chapters[1].title, "Second");
  assert.match(parsed.chapters[1].text, /Chapter two text & more/);
  assert.throws(() => parseEpub(new Uint8Array(Buffer.from("not a zip"))), /Not a ZIP/);
});

test("xhtmlToText strips tags, keeps paragraphs, decodes entities", () => {
  const { title, text } = xhtmlToText('<html><head><title>My Ch</title></head><body><p>One &amp; two.</p><script>var x = 1;</script><p>Three.</p></body></html>');
  assert.equal(title, "My Ch");
  assert.match(text, /One & two\./);
  assert.match(text, /Three\./);
  assert.equal(text.includes("var x"), false);
});

test("Markdown chapters split on headings and clean markup for speech", () => {
  const md = "# Book\n\nIntro text.\n\n## Chapter One\n\nBody with [a link](https://example.com) and `code`.\n\n```ts\nconst x = 1;\n```\n\nMore body.\n";
  const chapters = splitMarkdownChapters("book.md", md);
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].title, "Book");
  assert.equal(chapters[1].title, "Chapter One");
  assert.match(chapters[1].text, /a link/);
  assert.equal(chapters[1].text.includes("https://example.com"), false);
  assert.equal(chapters[1].text.includes("const x"), false);
  assert.equal(markdownToSpeechText("Hello **bold** and *em*."), "Hello bold and em.");
  assert.deepEqual(splitMarkdownChapters("one.md", "just text"), [{ index: 1, title: "one.md", text: "just text", chars: 9 }]);
});

test("plain-text chapters split at paragraph boundaries and never drop text", () => {
  const text = "Para one here.\n\nPara two here.\n\nPara three here.";
  const chapters = splitTextChapters(text, 30);
  assert.ok(chapters.length >= 2);
  assert.equal(chapters.map((c) => c.text).join("\n\n"), text);
  const long = splitTextChapters("word ".repeat(100), 50);
  assert.ok(long.length > 1);
  assert.equal(long.map((c) => c.text).join(" ").replace(/\s+/g, " ").trim(), "word ".repeat(100).trim());
  assert.deepEqual(splitTextChapters("   ", 100), []);
});

test("chunkTextForSpeech splits at paragraph, sentence, then word boundaries without loss", () => {
  const text = "First sentence here. Second sentence here! Third one?\n\nNew paragraph starts now and keeps going with more words to fill.";
  const chunks = chunkTextForSpeech(text, 40);
  assert.ok(chunks.every((c) => c.length <= 40));
  assert.equal(chunks.join(" ").replace(/\s+/g, " ").trim(), text.replace(/\s+/g, " ").trim());
  assert.deepEqual(chunkTextForSpeech("", 100), []);
  assert.deepEqual(chunkTextForSpeech("short", 100), ["short"]);
  const oneWord = chunkTextForSpeech("x".repeat(120), 50);
  assert.equal(oneWord.length, 3);
  assert.equal(oneWord.join(""), "x".repeat(120));
});

test("planAudiobook counts chunks and refuses PDF honestly", () => {
  const cfg = defaultVoiceStudioConfig();
  const plan = planAudiobook("book.md", "# A\n\nHello world.\n\n# B\n\nMore text here.", null, cfg.chunkChars, cfg.audiobookChapterChars);
  assert.equal(plan.sourceKind, "md");
  assert.equal(plan.chapters.length, 2);
  assert.equal(plan.totalChunks, 2);
  assert.match(plan.limits, /PDF is not supported/);
  const epubPlan = planAudiobook("test.epub", null, new Uint8Array(buildTestEpub()), cfg.chunkChars, cfg.audiobookChapterChars);
  assert.equal(epubPlan.sourceKind, "epub");
  assert.equal(epubPlan.title, "Test Book");
  assert.equal(epubPlan.chapters.length, 2);
  assert.throws(() => planAudiobook("book.pdf", null, null, 1000, 8000), /PDF files are not supported/);
  assert.throws(() => planAudiobook("book.docx", null, null, 1000, 8000), /Unsupported file type/);
  assert.equal(kindForPath("a.EPUB"), "epub");
  assert.equal(kindForPath("a.PDF"), "pdf");
});

/* ---------- separation ---------- */

test("LALAL.AI request builders follow the documented upload/split/check/delete flow", () => {
  const cfg = testConfig();
  const upload = lalalUploadRequest(cfg, "songs/mix.mp3");
  assert.equal(upload.url, "https://www.lalal.ai/api/v1/upload/");
  assert.equal(upload.headers?.["X-License-Key"], "lalal-key");
  assert.equal(upload.files[0].field_name, "file");
  const split = lalalSplitRequest(cfg, "src-1", { kind: "stem_separator", stem: "vocals", splitter: "orion" });
  assert.equal(split.url, "https://www.lalal.ai/api/v1/split/stem_separator/");
  const splitBody = JSON.parse(split.body ?? "{}");
  assert.equal(splitBody.id, "src-1");
  assert.equal(splitBody.stem, "vocals");
  assert.equal(splitBody.splitter, "orion");
  const clean = lalalSplitRequest(cfg, "src-1", { kind: "voice_clean", noiseCancelling: 2 });
  assert.equal(clean.url, "https://www.lalal.ai/api/v1/split/voice_clean/");
  assert.equal(JSON.parse(clean.body ?? "{}").noise_cancelling, 2);
  const demuser = lalalSplitRequest(cfg, "src-1", { kind: "demuser" });
  assert.equal(demuser.url, "https://www.lalal.ai/api/v1/split/demuser/");
  const check = lalalCheckRequest(cfg, "task-1");
  assert.equal(check.url, "https://www.lalal.ai/api/v1/check/");
  assert.equal(JSON.parse(check.body ?? "{}").id, "task-1");
  const del = lalalDeleteRequest(cfg, "src-1");
  assert.equal(del.url, "https://www.lalal.ai/api/v1/delete/");
  assert.equal(parseLalalUpload(JSON.stringify({ id: "src-9" })), "src-9");
  assert.equal(parseLalalTaskId(JSON.stringify({ id: "task-9" })), "task-9");
  const done = parseLalalCheck(JSON.stringify({ state: "success", result: { vocals: "https://cdn.example/v.mp3" } }));
  assert.equal(done.state, "success");
  assert.equal(done.stems.vocals, "https://cdn.example/v.mp3");
  assert.equal(parseLalalCheck(JSON.stringify({ state: "error", error: "bad file" })).error, "bad file");
  assert.equal(parseLalalCheck("garbage").state, "unknown");
  assert.deepEqual(LALAL_STEMS, ["vocals", "drum", "bass", "piano", "electric_guitar", "acoustic_guitar", "synthesizer", "strings", "wind"]);
});

test("local server contract and separation readiness are explicit", () => {
  const cfg = testConfig();
  const req = localSeparationRequest({ ...cfg, localSeparationUrl: "http://192.168.1.10:8080/" }, "songs/mix.mp3", ["vocals", "drums"]);
  assert.equal(req.url, "http://192.168.1.10:8080/separate");
  assert.equal(req.files[0].field_name, "file");
  assert.equal(req.formData?.stems, "vocals,drums");
  const parsed = parseLocalSeparation(JSON.stringify({ stems: { vocals: "aGVsbG8=", drums: "https://x/d.mp3" } }));
  assert.equal(parsed.stems.vocals, "aGVsbG8=");
  assert.deepEqual(Object.keys(parseLocalSeparation("not json").stems), []);
  assert.deepEqual(parseStems("vocals, drums,,BASS"), ["vocals", "drums", "bass"]);
  assert.equal(separationReadiness({ ...cfg, lalalApiKey: "" }).ready, false);
  assert.equal(separationReadiness(cfg).ready, true);
  assert.equal(separationReadiness({ ...cfg, separationMode: "local_server", localSeparationUrl: "" }).ready, false);
  assert.equal(separationReadiness({ ...cfg, separationMode: "local_server", localSeparationUrl: "http://x:8080" }).ready, true);
  const report = separationOptionsReport({ ...cfg, lalalApiKey: "" });
  assert.match(report, /MVSEP/);
  assert.match(report, /BandLab/);
  assert.match(report, /not possible/);
  assert.match(report, /LALAL.AI cloud: no key configured/);
});

/* ---------- ElevenLabs Music (Suno alternative) ---------- */

import {
  elevenlabsMusicPlanRequest, elevenlabsMusicRequest, musicFileExtension,
  parseCompositionPlan, parseMusicLengthMs, parseMusicModel, parseMusicOutputFormat,
} from "../src/music.js";

test("music prompt request carries every documented option", () => {
  const cfg = testConfig();
  const req = elevenlabsMusicRequest({
    prompt: "  a synthwave song about rain  ",
    model: "music_v2_5",
    lengthMs: 90000,
    forceInstrumental: true,
    outputFormat: "mp3_44100_192",
    seed: 42,
  }, cfg);
  assert.equal(req.url, "https://api.elevenlabs.io/v1/music");
  assert.equal(req.method, "POST");
  assert.equal(req.headers?.["xi-api-key"], "el-key");
  assert.equal(req.responseType, "arraybuffer");
  assert.deepEqual(JSON.parse(req.body ?? "{}"), {
    model_id: "music_v2_5",
    prompt: "a synthwave song about rain",
    music_length_ms: 90000,
    force_instrumental: true,
    output_format: "mp3_44100_192",
    seed: 42,
  });
});

test("music defaults come from settings, auto format is omitted, length 0 means model decides", () => {
  const cfg = { ...testConfig(), musicModel: "music_v1", musicLengthMs: 60000, musicForceInstrumental: true };
  const req = elevenlabsMusicRequest({ prompt: "lofi" }, cfg);
  assert.deepEqual(JSON.parse(req.body ?? "{}"), {
    model_id: "music_v1",
    prompt: "lofi",
    music_length_ms: 60000,
    force_instrumental: true,
  });
  const decided = elevenlabsMusicRequest({ prompt: "lofi" }, testConfig());
  assert.deepEqual(JSON.parse(decided.body ?? "{}"), { model_id: "music_v2", prompt: "lofi" });
});

test("music composition plan request and mutual exclusion rules", () => {
  const cfg = testConfig();
  const plan = parseCompositionPlan(JSON.stringify({ chunks: [{ text: "[Intro]", duration_ms: 10000 }] }));
  const req = elevenlabsMusicRequest({ compositionPlan: plan }, cfg);
  assert.deepEqual(JSON.parse(req.body ?? "{}"), { model_id: "music_v2", composition_plan: plan });
  assert.throws(() => elevenlabsMusicRequest({ prompt: "x", compositionPlan: plan }, cfg), /mutually exclusive/);
  assert.throws(() => elevenlabsMusicRequest({}, cfg), /needs a prompt or a composition_plan/);
  assert.throws(() => elevenlabsMusicRequest({ compositionPlan: plan, lengthMs: 60000 }, cfg), /prompt calls only/);
  assert.throws(() => elevenlabsMusicRequest({ compositionPlan: plan, forceInstrumental: true }, cfg), /prompt calls only/);
  assert.throws(() => parseCompositionPlan("not json"), /not valid JSON/);
  assert.throws(() => parseCompositionPlan("{}"), /chunks array/);
  assert.equal(parseCompositionPlan(""), undefined);
});

test("music plan request drafts at no credit cost", () => {
  const req = elevenlabsMusicPlanRequest("  jazz trio  ", 120000, testConfig());
  assert.equal(req.url, "https://api.elevenlabs.io/v1/music/plan");
  assert.deepEqual(JSON.parse(req.body ?? "{}"), { prompt: "jazz trio", music_length_ms: 120000 });
  assert.throws(() => elevenlabsMusicPlanRequest(" ", undefined, testConfig()), /prompt is required/);
});

test("music option validation: model, length range, output format, extension", () => {
  assert.equal(parseMusicModel("music_v2_5", "music_v2"), "music_v2_5");
  assert.equal(parseMusicModel("bogus", "music_v1"), "music_v1");
  assert.equal(parseMusicModel(undefined, "bogus"), "music_v2");
  assert.equal(parseMusicLengthMs(0), undefined);
  assert.equal(parseMusicLengthMs(3000), 3000);
  assert.equal(parseMusicLengthMs(600000), 600000);
  assert.throws(() => parseMusicLengthMs(2999), /out of range/);
  assert.throws(() => parseMusicLengthMs(600001), /out of range/);
  assert.equal(parseMusicOutputFormat("opus_48000_128", "auto"), "opus_48000_128");
  assert.throws(() => parseMusicOutputFormat("wav", "auto"), /Invalid music output_format/);
  assert.equal(musicFileExtension("auto"), "mp3");
  assert.equal(musicFileExtension("pcm_44100"), "pcm");
  assert.equal(musicFileExtension("opus_48000_64"), "opus");
});

test("music config normalize clamps and defaults every music option", () => {
  const cfg = normalizeVoiceStudioConfig({
    musicModel: "bogus", musicLengthMs: 9999999, musicForceInstrumental: "yes", musicOutputFormat: "wav",
  });
  assert.equal(cfg.musicModel, "music_v2");
  assert.equal(cfg.musicLengthMs, 600000);
  assert.equal(cfg.musicForceInstrumental, false);
  assert.equal(cfg.musicOutputFormat, "auto");
  const kept = normalizeVoiceStudioConfig({
    musicModel: "music_v2_5", musicLengthMs: 45000, musicForceInstrumental: true, musicOutputFormat: "mp3_44100_128",
  });
  assert.equal(kept.musicModel, "music_v2_5");
  assert.equal(kept.musicLengthMs, 45000);
  assert.equal(kept.musicForceInstrumental, true);
  assert.equal(kept.musicOutputFormat, "mp3_44100_128");
  assert.equal(normalizeVoiceStudioConfig({ musicLengthMs: 0 }).musicLengthMs, 0);
  assert.equal(defaultVoiceStudioConfig().musicModel, "music_v2");
});
