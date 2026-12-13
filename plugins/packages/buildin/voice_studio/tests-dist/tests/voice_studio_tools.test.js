"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const fake_runtime_js_1 = require("./support/fake_runtime.js");
const fake = new fake_runtime_js_1.FakeFiles();
const net = new fake_runtime_js_1.FakeNet();
const hostVoice = new fake_runtime_js_1.FakeHostVoice();
const media = new fake_runtime_js_1.FakeMedia();
const completed = [];
const routes = [];
const entries = [];
function installGlobals() {
    const g = globalThis;
    g.Tools = { Files: fake.files, Net: net.net, Media: media.media, Tts: hostVoice.tts, Stt: hostVoice.stt };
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
const tools = require("../../dist/packages/voice_studio_tools.js");
const main = require("../../dist/main.js");
async function call(name, params) {
    completed.length = 0;
    await tools[name](params);
    strict_1.default.equal(completed.length, 1, `${name} must complete exactly once`);
    return completed[0];
}
function setKeys() {
    return call("update_voice_studio_settings", {
        elevenlabs_api_key: "el-key",
        cartesia_api_key: "cart-key",
        fish_api_key: "fish-key",
        lalal_api_key: "lalal-key",
        kokoro_server_url: "http://192.168.1.10:8880",
    });
}
(0, node_test_1.test)("registerToolPkg registers the settings route and a toolbox entry", () => {
    strict_1.default.equal(main.registerToolPkg(), true);
    strict_1.default.equal(routes.length, 1);
    strict_1.default.equal(routes[0].route, "toolpkg:com.operit.voice_studio:ui:settings");
    strict_1.default.equal(entries.length, 1);
    strict_1.default.equal(entries[0].surface, "toolbox");
});
(0, node_test_1.test)("settings round-trip: keys are stored but never returned", async () => {
    const updated = await setKeys();
    strict_1.default.equal(updated.success, true);
    strict_1.default.equal(updated.elevenlabsKeyConfigured, true);
    strict_1.default.equal(updated.cartesiaKeyConfigured, true);
    strict_1.default.equal(updated.fishKeyConfigured, true);
    strict_1.default.equal(updated.lalalKeyConfigured, true);
    strict_1.default.equal(JSON.stringify(updated).includes("el-key"), false);
    strict_1.default.equal(JSON.stringify(updated).includes("lalal-key"), false);
    const shown = await call("get_voice_studio_settings");
    strict_1.default.equal(shown.success, true);
    strict_1.default.equal(shown.defaultProvider, "elevenlabs");
    strict_1.default.equal(shown.elevenlabsKeyConfigured, true);
    strict_1.default.equal(JSON.stringify(shown).includes("el-key"), false);
    // Unknown provider falls back to the default; large numbers are kept, no upper cap.
    const clamped = await call("update_voice_studio_settings", { default_provider: "nope", default_speed: 99, chunk_chars: 1 });
    strict_1.default.equal(clamped.defaultProvider, "elevenlabs");
    strict_1.default.equal(clamped.defaultSpeed, 99);
    strict_1.default.equal(clamped.chunkChars, 1);
    // Restore sane defaults: chunk_chars 1 is now kept as-is (no floor), so
    // leaving it stored would chunk every later synthesis test per character.
    await call("update_voice_studio_settings", { default_speed: 1, chunk_chars: 2000 });
});
(0, node_test_1.test)("tts_list_voices: built-in catalogs without a key, Fish Audio needs a key", async () => {
    await call("update_voice_studio_settings", { elevenlabs_api_key: "", cartesia_api_key: "", fish_api_key: "" });
    const el = await call("tts_list_voices", { provider: "elevenlabs" });
    strict_1.default.equal(el.success, true);
    strict_1.default.equal(el.voices.length, 8);
    strict_1.default.match(String(el.results), /built-in catalog/);
    const kokoro = await call("tts_list_voices", { provider: "kokoro_host" });
    strict_1.default.equal(kokoro.voices.length, 27);
    strict_1.default.match(String(kokoro.results), /no cloud API/);
    const fish = await call("tts_list_voices", { provider: "fish" });
    strict_1.default.equal(fish.success, true);
    strict_1.default.equal(fish.voices.length, 0);
    strict_1.default.match(String(fish.results), /no built-in voice list/);
    await setKeys();
});
(0, node_test_1.test)("tts_test_key reports missing keys before any network call", async () => {
    await call("update_voice_studio_settings", { elevenlabs_api_key: "", cartesia_api_key: "", fish_api_key: "" });
    const missing = await call("tts_test_key", { provider: "elevenlabs" });
    strict_1.default.equal(missing.success, false);
    strict_1.default.match(String(missing.message), /No elevenlabs key is configured/);
    const kokoro = await call("tts_test_key", { provider: "kokoro_host" });
    strict_1.default.equal(kokoro.success, true);
    strict_1.default.match(String(kokoro.results), /Kokoro host config found/);
    await setKeys();
});
(0, node_test_1.test)("tts_test_key succeeds against the fake APIs and parses the tier", async () => {
    net.on("/v1/user", 200, JSON.stringify({ subscription: { tier: "creator", character_count: 100, character_limit: 100000 } }));
    const el = await call("tts_test_key", { provider: "elevenlabs" });
    strict_1.default.equal(el.success, true);
    strict_1.default.match(String(el.results), /creator.*100\/100000/);
    net.on("/voices", 200, "[]");
    const cart = await call("tts_test_key", { provider: "cartesia" });
    strict_1.default.equal(cart.success, true);
    strict_1.default.match(String(cart.results), /Cartesia key works/);
});
(0, node_test_1.test)("tts_synthesize with ElevenLabs writes an MP3, registers media, and reports ignored speed", async () => {
    const audio = Buffer.from("EL-AUDIO").toString("base64");
    net.on("text-to-speech", 200, "", audio);
    const before = net.requests.length;
    const result = await call("tts_synthesize", { text: "Hello there.", provider: "elevenlabs", speed: 1.5, pitch: 1.2 });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.provider, "elevenlabs");
    strict_1.default.equal(result.chunks, 1);
    const outputPath = String(result.output_path);
    strict_1.default.ok(outputPath.endsWith(".mp3"));
    strict_1.default.equal(fake.readBinaryFile(outputPath).toString("utf8"), "EL-AUDIO");
    strict_1.default.match(String(result.audio_link), /media:\/\/audio\//);
    strict_1.default.match(String(result.results), /ignores: speed 1\.5, pitch 1\.2/);
    const req = net.requests[before];
    strict_1.default.match(req.url, /api\.elevenlabs\.io\/v1\/text-to-speech\//);
    strict_1.default.equal(req.headers?.["xi-api-key"], "el-key");
    const body = JSON.parse(req.body ?? "{}");
    strict_1.default.equal(body.text, "Hello there.");
    strict_1.default.equal("speed" in body, false);
});
(0, node_test_1.test)("tts_synthesize with Cartesia sends speed and emotion as experimental controls", async () => {
    const audio = Buffer.from("CART-AUDIO").toString("base64");
    net.on("tts/bytes", 200, "", audio);
    const before = net.requests.length;
    const result = await call("tts_synthesize", { text: "Hello.", provider: "cartesia", speed: 1.8, emotion: "positivity:highest" });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(fake.readBinaryFile(String(result.output_path)).toString("utf8"), "CART-AUDIO");
    const req = net.requests[before];
    const body = JSON.parse(req.body ?? "{}");
    strict_1.default.deepEqual(body.experimental_controls, { speed: "fastest", emotion: ["positivity:highest"] });
    strict_1.default.equal(req.headers?.["Cartesia-Version"], "2024-06-10");
});
(0, node_test_1.test)("tts_synthesize with Kokoro host uses the host TTS config, no key needed", async () => {
    const result = await call("tts_synthesize", { text: "Hello Kokoro.", provider: "kokoro_host", voice: "af_heart" });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(fake.readBinaryFile(String(result.output_path)).toString("utf8"), "FAKEAUDIO");
    strict_1.default.equal(hostVoice.synthesizeCalls[hostVoice.synthesizeCalls.length - 1].configId, "kokoro-1");
});
(0, node_test_1.test)("tts_synthesize without a key fails with a settings hint, not a network error", async () => {
    await call("update_voice_studio_settings", { elevenlabs_api_key: "" });
    const result = await call("tts_synthesize", { text: "Hello.", provider: "elevenlabs" });
    strict_1.default.equal(result.success, false);
    strict_1.default.match(String(result.message), /No elevenlabs key is configured/);
    await call("update_voice_studio_settings", { elevenlabs_api_key: "el-key" });
});
(0, node_test_1.test)("tts_clone_voice builds the Fish Audio model upload and parses the reference id", async () => {
    fake.writeFile("samples/me.mp3", "fake-sample");
    net.on("/model", 201, JSON.stringify({ _id: "ref-9", title: "My Voice" }));
    const before = net.requests.length;
    const result = await call("tts_clone_voice", { provider: "fish", sample_path: "samples/me.mp3", name: "My Voice" });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.voice_id, "ref-9");
    const req = net.requests[before];
    strict_1.default.equal(req.url, "https://api.fish.audio/model");
    strict_1.default.equal(req.files?.[0].field_name, "voices");
    strict_1.default.equal(req.formData?.title, "My Voice");
    const kokoro = await call("tts_clone_voice", { provider: "kokoro_host", sample_path: "samples/me.mp3", name: "X" });
    strict_1.default.equal(kokoro.success, false);
    strict_1.default.match(String(kokoro.message), /elevenlabs, cartesia, and fish only/);
});
(0, node_test_1.test)("voice_speak and voice_transcribe use the host speech configs", async () => {
    const spoken = await call("voice_speak", { text: "Hello out loud.", voice: "af_heart", speed: 1.1, pitch: 0.9 });
    strict_1.default.equal(spoken.success, true);
    strict_1.default.match(String(spoken.results), /KOKORO_TTS/);
    strict_1.default.equal(hostVoice.speakCalls[hostVoice.speakCalls.length - 1].configId, "kokoro-1");
    fake.writeFile("audio/clip.mp3", "fake-audio");
    const transcribed = await call("voice_transcribe", { path: "audio/clip.mp3", provider: "host" });
    strict_1.default.equal(transcribed.success, true);
    strict_1.default.equal(transcribed.text, "hello world");
});
(0, node_test_1.test)("audiobook_list_chapters plans Markdown and text, and refuses PDF", async () => {
    fake.writeFile("books/guide.md", "# Guide\n\nIntro here.\n\n## Install\n\nInstall steps here.\n\n## Use\n\nUsage here.\n");
    const planned = await call("audiobook_list_chapters", { path: "books/guide.md" });
    strict_1.default.equal(planned.success, true);
    strict_1.default.equal(planned.chapters.length, 3);
    strict_1.default.equal(planned.total_chunks, 3);
    fake.writeFile("books/notes.txt", "First paragraph here.\n\nSecond paragraph here.\n\nThird paragraph here.");
    const txt = await call("audiobook_list_chapters", { path: "books/notes.txt" });
    strict_1.default.equal(txt.success, true);
    strict_1.default.ok((txt.chapters.length ?? 0) >= 1);
    const pdf = await call("audiobook_list_chapters", { path: "books/guide.pdf" });
    strict_1.default.equal(pdf.success, false);
    strict_1.default.match(String(pdf.message), /PDF files are not supported/);
});
(0, node_test_1.test)("audiobook_convert writes chapter MP3s, a combined MP3, and a manifest", async () => {
    const audio = Buffer.from("CHAPTER-AUDIO").toString("base64");
    net.on("text-to-speech", 200, "", audio);
    fake.writeFile("books/short.md", "# Short Book\n\n## One\n\nFirst chapter text.\n\n## Two\n\nSecond chapter text.\n");
    const result = await call("audiobook_convert", { path: "books/short.md", provider: "elevenlabs", output_dir: "voice_studio/short-book", combine: true });
    strict_1.default.equal(result.success, true);
    const files = result.files;
    strict_1.default.equal(files.length, 2);
    strict_1.default.equal(fake.readBinaryFile(files[0].path).toString("utf8"), "CHAPTER-AUDIO");
    strict_1.default.match(String(result.combined_path), /_complete\.mp3$/);
    strict_1.default.equal(fake.readBinaryFile(String(result.combined_path)).toString("utf8"), "CHAPTER-AUDIOCHAPTER-AUDIO");
    const manifest = JSON.parse(fake.readFile(String(result.manifest_path)));
    strict_1.default.equal(manifest.title, "Short Book");
    strict_1.default.equal(manifest.provider, "elevenlabs");
    strict_1.default.equal(manifest.chapters.length, 2);
});
(0, node_test_1.test)("separate_stems runs the full LALAL.AI async flow and deletes the source", async () => {
    net.on("/upload/", 200, JSON.stringify({ id: "src-1" }));
    net.on("stem_separator", 200, JSON.stringify({ id: "task-1" }));
    net.on("/check/", 200, JSON.stringify({ state: "success", result: { vocals: "https://cdn.example/v.mp3" } }));
    net.on("cdn.example", 200, "", Buffer.from("STEM-AUDIO").toString("base64"));
    net.on("/delete/", 200, "{}");
    fake.writeFile("songs/mix.mp3", "fake-song");
    const before = net.requests.length;
    const result = await call("separate_stems", { path: "songs/mix.mp3", mode: "lalal", stems: "vocals", poll_attempts: 3, poll_interval_ms: 1000 });
    strict_1.default.equal(result.success, true);
    const files = result.files;
    strict_1.default.equal(files.length, 1);
    strict_1.default.equal(files[0].stem, "vocals");
    strict_1.default.equal(fake.readBinaryFile(files[0].path).toString("utf8"), "STEM-AUDIO");
    const urls = net.requests.slice(before).map((r) => r.url);
    strict_1.default.ok(urls.some((u) => u.includes("/upload/")));
    strict_1.default.ok(urls.some((u) => u.includes("stem_separator")));
    strict_1.default.ok(urls.some((u) => u.includes("/check/")));
    strict_1.default.ok(urls.some((u) => u.includes("/delete/")));
    const badStem = await call("separate_stems", { path: "songs/mix.mp3", mode: "lalal", stems: "cowbell" });
    strict_1.default.equal(badStem.success, false);
    strict_1.default.match(String(badStem.message), /does not know these stems/);
});
(0, node_test_1.test)("separation_options states the honest limits", async () => {
    const result = await call("separation_options");
    strict_1.default.equal(result.success, true);
    strict_1.default.match(String(result.results), /MVSEP/);
    strict_1.default.match(String(result.results), /BandLab/);
    strict_1.default.match(String(result.results), /not possible/);
    strict_1.default.match(String(result.results), /LALAL.AI cloud: key configured/);
});
