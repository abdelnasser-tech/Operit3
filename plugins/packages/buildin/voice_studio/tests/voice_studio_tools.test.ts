import { test } from "node:test";
import assert from "node:assert/strict";

import { FakeFiles, FakeHostVoice, FakeMedia, FakeNet } from "./support/fake_runtime.js";

const fake = new FakeFiles();
const net = new FakeNet();
const hostVoice = new FakeHostVoice();
const media = new FakeMedia();
const completed: Record<string, unknown>[] = [];
const routes: { id: string; route: string }[] = [];
const entries: { id: string; surface: string }[] = [];

function installGlobals(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  g.Tools = { Files: fake.files, Net: net.net, Media: media.media, Tts: hostVoice.tts, Stt: hostVoice.stt };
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
const tools = require("../../dist/packages/voice_studio_tools.js") as Record<string, (params: any) => Promise<void>>;
const main = require("../../dist/main.js") as { registerToolPkg: () => boolean };

async function call(name: string, params?: unknown): Promise<Record<string, unknown>> {
  completed.length = 0;
  await tools[name](params);
  assert.equal(completed.length, 1, `${name} must complete exactly once`);
  return completed[0];
}

function setKeys(): Promise<Record<string, unknown>> {
  return call("update_voice_studio_settings", {
    elevenlabs_api_key: "el-key",
    cartesia_api_key: "cart-key",
    fish_api_key: "fish-key",
    lalal_api_key: "lalal-key",
    kokoro_server_url: "http://192.168.1.10:8880",
  });
}

test("registerToolPkg registers the settings route and a toolbox entry", () => {
  assert.equal(main.registerToolPkg(), true);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].route, "toolpkg:com.operit.voice_studio:ui:settings");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].surface, "toolbox");
});

test("settings round-trip: keys are stored but never returned", async () => {
  const updated = await setKeys();
  assert.equal(updated.success, true);
  assert.equal(updated.elevenlabsKeyConfigured, true);
  assert.equal(updated.cartesiaKeyConfigured, true);
  assert.equal(updated.fishKeyConfigured, true);
  assert.equal(updated.lalalKeyConfigured, true);
  assert.equal(JSON.stringify(updated).includes("el-key"), false);
  assert.equal(JSON.stringify(updated).includes("lalal-key"), false);
  const shown = await call("get_voice_studio_settings");
  assert.equal(shown.success, true);
  assert.equal(shown.defaultProvider, "elevenlabs");
  assert.equal(shown.elevenlabsKeyConfigured, true);
  assert.equal(JSON.stringify(shown).includes("el-key"), false);
  // Unknown provider falls back to the default; large numbers are kept, no upper cap.
  const clamped = await call("update_voice_studio_settings", { default_provider: "nope", default_speed: 99, chunk_chars: 1 });
  assert.equal(clamped.defaultProvider, "elevenlabs");
  assert.equal(clamped.defaultSpeed, 99);
  assert.equal(clamped.chunkChars, 1);
  // Restore sane defaults: chunk_chars 1 is now kept as-is (no floor), so
  // leaving it stored would chunk every later synthesis test per character.
  await call("update_voice_studio_settings", { default_speed: 1, chunk_chars: 2000 });
});

test("tts_list_voices: built-in catalogs without a key, Fish Audio needs a key", async () => {
  await call("update_voice_studio_settings", { elevenlabs_api_key: "", cartesia_api_key: "", fish_api_key: "" });
  const el = await call("tts_list_voices", { provider: "elevenlabs" });
  assert.equal(el.success, true);
  assert.equal((el.voices as unknown[]).length, 8);
  assert.match(String(el.results), /built-in catalog/);
  const kokoro = await call("tts_list_voices", { provider: "kokoro_host" });
  assert.equal((kokoro.voices as unknown[]).length, 27);
  assert.match(String(kokoro.results), /no cloud API/);
  const fish = await call("tts_list_voices", { provider: "fish" });
  assert.equal(fish.success, true);
  assert.equal((fish.voices as unknown[]).length, 0);
  assert.match(String(fish.results), /no built-in voice list/);
  await setKeys();
});

test("tts_test_key reports missing keys before any network call", async () => {
  await call("update_voice_studio_settings", { elevenlabs_api_key: "", cartesia_api_key: "", fish_api_key: "" });
  const missing = await call("tts_test_key", { provider: "elevenlabs" });
  assert.equal(missing.success, false);
  assert.match(String(missing.message), /No elevenlabs key is configured/);
  const kokoro = await call("tts_test_key", { provider: "kokoro_host" });
  assert.equal(kokoro.success, true);
  assert.match(String(kokoro.results), /Kokoro host config found/);
  await setKeys();
});

test("tts_test_key succeeds against the fake APIs and parses the tier", async () => {
  net.on("/v1/user", 200, JSON.stringify({ subscription: { tier: "creator", character_count: 100, character_limit: 100000 } }));
  const el = await call("tts_test_key", { provider: "elevenlabs" });
  assert.equal(el.success, true);
  assert.match(String(el.results), /creator.*100\/100000/);
  net.on("/voices", 200, "[]");
  const cart = await call("tts_test_key", { provider: "cartesia" });
  assert.equal(cart.success, true);
  assert.match(String(cart.results), /Cartesia key works/);
});

test("tts_synthesize with ElevenLabs writes an MP3, registers media, and reports ignored speed", async () => {
  const audio = Buffer.from("EL-AUDIO").toString("base64");
  net.on("text-to-speech", 200, "", audio);
  const before = net.requests.length;
  const result = await call("tts_synthesize", { text: "Hello there.", provider: "elevenlabs", speed: 1.5, pitch: 1.2 });
  assert.equal(result.success, true);
  assert.equal(result.provider, "elevenlabs");
  assert.equal(result.chunks, 1);
  const outputPath = String(result.output_path);
  assert.ok(outputPath.endsWith(".mp3"));
  assert.equal(fake.readBinaryFile(outputPath).toString("utf8"), "EL-AUDIO");
  assert.match(String(result.audio_link), /media:\/\/audio\//);
  assert.match(String(result.results), /ignores: speed 1\.5, pitch 1\.2/);
  const req = net.requests[before];
  assert.match(req.url, /api\.elevenlabs\.io\/v1\/text-to-speech\//);
  assert.equal(req.headers?.["xi-api-key"], "el-key");
  const body = JSON.parse(req.body ?? "{}");
  assert.equal(body.text, "Hello there.");
  assert.equal("speed" in body, false);
});

test("tts_synthesize with Cartesia sends speed and emotion as experimental controls", async () => {
  const audio = Buffer.from("CART-AUDIO").toString("base64");
  net.on("tts/bytes", 200, "", audio);
  const before = net.requests.length;
  const result = await call("tts_synthesize", { text: "Hello.", provider: "cartesia", speed: 1.8, emotion: "positivity:highest" });
  assert.equal(result.success, true);
  assert.equal(fake.readBinaryFile(String(result.output_path)).toString("utf8"), "CART-AUDIO");
  const req = net.requests[before];
  const body = JSON.parse(req.body ?? "{}");
  assert.deepEqual(body.experimental_controls, { speed: "fastest", emotion: ["positivity:highest"] });
  assert.equal(req.headers?.["Cartesia-Version"], "2024-06-10");
});

test("tts_synthesize with Kokoro host uses the host TTS config, no key needed", async () => {
  const result = await call("tts_synthesize", { text: "Hello Kokoro.", provider: "kokoro_host", voice: "af_heart" });
  assert.equal(result.success, true);
  assert.equal(fake.readBinaryFile(String(result.output_path)).toString("utf8"), "FAKEAUDIO");
  assert.equal(hostVoice.synthesizeCalls[hostVoice.synthesizeCalls.length - 1].configId, "kokoro-1");
});

test("tts_synthesize without a key fails with a settings hint, not a network error", async () => {
  await call("update_voice_studio_settings", { elevenlabs_api_key: "" });
  const result = await call("tts_synthesize", { text: "Hello.", provider: "elevenlabs" });
  assert.equal(result.success, false);
  assert.match(String(result.message), /No elevenlabs key is configured/);
  await call("update_voice_studio_settings", { elevenlabs_api_key: "el-key" });
});

test("tts_clone_voice builds the Fish Audio model upload and parses the reference id", async () => {
  fake.writeFile("samples/me.mp3", "fake-sample");
  net.on("/model", 201, JSON.stringify({ _id: "ref-9", title: "My Voice" }));
  const before = net.requests.length;
  const result = await call("tts_clone_voice", { provider: "fish", sample_path: "samples/me.mp3", name: "My Voice" });
  assert.equal(result.success, true);
  assert.equal(result.voice_id, "ref-9");
  const req = net.requests[before];
  assert.equal(req.url, "https://api.fish.audio/model");
  assert.equal(req.files?.[0].field_name, "voices");
  assert.equal(req.formData?.title, "My Voice");
  const kokoro = await call("tts_clone_voice", { provider: "kokoro_host", sample_path: "samples/me.mp3", name: "X" });
  assert.equal(kokoro.success, false);
  assert.match(String(kokoro.message), /elevenlabs, cartesia, and fish only/);
});

test("voice_speak and voice_transcribe use the host speech configs", async () => {
  const spoken = await call("voice_speak", { text: "Hello out loud.", voice: "af_heart", speed: 1.1, pitch: 0.9 });
  assert.equal(spoken.success, true);
  assert.match(String(spoken.results), /KOKORO_TTS/);
  assert.equal(hostVoice.speakCalls[hostVoice.speakCalls.length - 1].configId, "kokoro-1");
  fake.writeFile("audio/clip.mp3", "fake-audio");
  const transcribed = await call("voice_transcribe", { path: "audio/clip.mp3", provider: "host" });
  assert.equal(transcribed.success, true);
  assert.equal(transcribed.text, "hello world");
});

test("audiobook_list_chapters plans Markdown and text, and refuses PDF", async () => {
  fake.writeFile("books/guide.md", "# Guide\n\nIntro here.\n\n## Install\n\nInstall steps here.\n\n## Use\n\nUsage here.\n");
  const planned = await call("audiobook_list_chapters", { path: "books/guide.md" });
  assert.equal(planned.success, true);
  assert.equal((planned.chapters as unknown[]).length, 3);
  assert.equal(planned.total_chunks, 3);
  fake.writeFile("books/notes.txt", "First paragraph here.\n\nSecond paragraph here.\n\nThird paragraph here.");
  const txt = await call("audiobook_list_chapters", { path: "books/notes.txt" });
  assert.equal(txt.success, true);
  assert.ok(((txt.chapters as unknown[]).length ?? 0) >= 1);
  const pdf = await call("audiobook_list_chapters", { path: "books/guide.pdf" });
  assert.equal(pdf.success, false);
  assert.match(String(pdf.message), /PDF files are not supported/);
});

test("audiobook_convert writes chapter MP3s, a combined MP3, and a manifest", async () => {
  const audio = Buffer.from("CHAPTER-AUDIO").toString("base64");
  net.on("text-to-speech", 200, "", audio);
  fake.writeFile("books/short.md", "# Short Book\n\n## One\n\nFirst chapter text.\n\n## Two\n\nSecond chapter text.\n");
  const result = await call("audiobook_convert", { path: "books/short.md", provider: "elevenlabs", output_dir: "voice_studio/short-book", combine: true });
  assert.equal(result.success, true);
  const files = result.files as { chapter: number; path: string }[];
  assert.equal(files.length, 2);
  assert.equal(fake.readBinaryFile(files[0].path).toString("utf8"), "CHAPTER-AUDIO");
  assert.match(String(result.combined_path), /_complete\.mp3$/);
  assert.equal(fake.readBinaryFile(String(result.combined_path)).toString("utf8"), "CHAPTER-AUDIOCHAPTER-AUDIO");
  const manifest = JSON.parse(fake.readFile(String(result.manifest_path)));
  assert.equal(manifest.title, "Short Book");
  assert.equal(manifest.provider, "elevenlabs");
  assert.equal(manifest.chapters.length, 2);
});

test("separate_stems runs the full LALAL.AI async flow and deletes the source", async () => {
  net.on("/upload/", 200, JSON.stringify({ id: "src-1" }));
  net.on("stem_separator", 200, JSON.stringify({ id: "task-1" }));
  net.on("/check/", 200, JSON.stringify({ state: "success", result: { vocals: "https://cdn.example/v.mp3" } }));
  net.on("cdn.example", 200, "", Buffer.from("STEM-AUDIO").toString("base64"));
  net.on("/delete/", 200, "{}");
  fake.writeFile("songs/mix.mp3", "fake-song");
  const before = net.requests.length;
  const result = await call("separate_stems", { path: "songs/mix.mp3", mode: "lalal", stems: "vocals", poll_attempts: 3, poll_interval_ms: 1000 });
  assert.equal(result.success, true);
  const files = result.files as { stem: string; path: string }[];
  assert.equal(files.length, 1);
  assert.equal(files[0].stem, "vocals");
  assert.equal(fake.readBinaryFile(files[0].path).toString("utf8"), "STEM-AUDIO");
  const urls = net.requests.slice(before).map((r) => r.url);
  assert.ok(urls.some((u) => u.includes("/upload/")));
  assert.ok(urls.some((u) => u.includes("stem_separator")));
  assert.ok(urls.some((u) => u.includes("/check/")));
  assert.ok(urls.some((u) => u.includes("/delete/")));
  const badStem = await call("separate_stems", { path: "songs/mix.mp3", mode: "lalal", stems: "cowbell" });
  assert.equal(badStem.success, false);
  assert.match(String(badStem.message), /does not know these stems/);
});

test("separation_options states the honest limits", async () => {
  const result = await call("separation_options");
  assert.equal(result.success, true);
  assert.match(String(result.results), /MVSEP/);
  assert.match(String(result.results), /BandLab/);
  assert.match(String(result.results), /not possible/);
  assert.match(String(result.results), /LALAL.AI cloud: key configured/);
});
