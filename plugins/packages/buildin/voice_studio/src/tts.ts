/**
 * Cloud TTS request building for Voice Studio.
 *
 * Pure functions: every function here builds the exact HTTP request (or
 * parses a provider response) and performs no I/O, so node tests can assert
 * the wire format without a key or network. The ToolPkg runtime in main.ts
 * supplies the transport; the tools wrapper in packages/voice_studio_tools.ts
 * supplies the keys from the user's settings.
 *
 * Provider notes, all verified against the providers' public docs in Dec 2026:
 * - ElevenLabs: POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id},
 *   header xi-api-key. No speed and no pitch parameter exist in the API;
 *   voice_settings is stability / similarity_boost / style /
 *   use_speaker_boost. v3 honors bracket emotion tags inside the text
 *   itself (e.g. [whispers]); speed/pitch passed by the caller are reported
 *   back as ignored, never silently dropped. Key test: GET /v1/user.
 *   Clone: POST /v1/voices/add, multipart, files field "files".
 * - Cartesia Sonic: POST https://api.cartesia.ai/tts/bytes, headers
 *   X-API-Key and Cartesia-Version: 2024-06-10. Speed and emotion live in
 *   experimental_controls: speed is slowest/slow/normal/fast/fastest and
 *   emotion is an array like ["positivity:highest"]. No pitch parameter.
 *   Key test: GET /voices. Clone: POST /voices/clone, multipart, file
 *   field "clip" (paid plans only, per Cartesia docs).
 * - Fish Audio: POST https://api.fish.audio/v1/tts, header
 *   Authorization: Bearer <key> and the model in the `model` header.
 *   No speed, pitch, or emotion parameters; S2/S3 models honor [bracket]
 *   controls inside the text. Inline zero-shot `references` need a
 *   MessagePack body with raw audio bytes, which the ToolPkg JSON HTTP
 *   bridge cannot send, so cloning goes through POST /model (multipart,
 *   file field "voices") and TTS reuses the returned reference_id.
 *   Key test: GET /wallet/self/package. ASR: POST /v1/asr (multipart).
 * - Kokoro: no official cloud API (open weights, hexgrad/Kokoro-82M). The
 *   27 voices below are copied verbatim from the host TTS catalog in
 *   core/crates/foundation/model/collects/TtsCatalog.rs, so Kokoro runs
 *   through the host TTS config (Tools.Tts) or a local kokoro-fastapi
 *   server speaking OpenAI-compatible /v1/audio/speech with a `speed`
 *   field (0.25-4). No pitch, no cloning.
 *
 * Voice catalogs: ElevenLabs ids and Kokoro ids are copied from
 * TtsCatalog.rs. Cartesia ships only Skylar in that catalog; the full
 * Cartesia library comes from GET /voices when a key is configured.
 */

import type { VoiceStudioConfig, TtsProvider } from "./config";

export interface HttpRequest {
  url: string;
  method: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  /** "arraybuffer" asks the host for the raw bytes as base64 (audio). */
  responseType?: "arraybuffer" | "text" | "json";
}

export interface HttpResponse {
  status: number;
  body: string;
  ok: boolean;
  contentBase64?: string;
}

export interface UploadRequest {
  url: string;
  method?: "POST" | "PUT";
  headers?: Record<string, string>;
  formData?: Record<string, string>;
  files: { field_name: string; file_path: string; content_type?: string; file_name?: string }[];
}

export interface VoiceRuntime {
  http(request: HttpRequest): Promise<HttpResponse>;
  upload(request: UploadRequest): Promise<HttpResponse>;
}

export interface VoiceInfo {
  id: string;
  name: string;
  description: string;
  provider: TtsProvider;
  /** Where this entry came from: the built-in catalog, or a live API list. */
  source: "builtin" | "live";
}

export interface TtsOptions {
  text: string;
  provider: TtsProvider;
  voice?: string;
  model?: string;
  speed?: number;
  pitch?: number;
  emotion?: string;
  language?: string;
  outputFormat?: "mp3" | "wav";
}

/** Which expressive controls each provider actually honors. Anything else is reported as ignored. */
export const PROVIDER_CAPS: Record<TtsProvider, { speed: boolean; pitch: boolean; emotion: boolean; clone: boolean; note: string }> = {
  elevenlabs: {
    speed: false, pitch: false, emotion: false, clone: true,
    note: "ElevenLabs has no speed or pitch parameter. v3 honors bracket tags in the text itself, e.g. [whispers], [laughs].",
  },
  cartesia: {
    speed: true, pitch: false, emotion: true, clone: true,
    note: "Cartesia Sonic-3 honors speed (slowest/slow/normal/fast/fastest) and emotion (e.g. positivity:highest) via experimental_controls. No pitch. Cloning needs a paid plan.",
  },
  fish: {
    speed: false, pitch: false, emotion: false, clone: true,
    note: "Fish Audio has no speed, pitch, or emotion parameter. S2/S3 models honor [bracket] controls in the text itself. Inline zero-shot references need MessagePack and are not supported; clone a voice model first, then reuse its reference_id.",
  },
  kokoro_host: {
    speed: true, pitch: true, emotion: false, clone: false,
    note: "Kokoro through the host TTS config: speed and pitch are host speech settings. Kokoro has no voice cloning and no cloud API.",
  },
  kokoro_server: {
    speed: true, pitch: false, emotion: false, clone: false,
    note: "Local kokoro-fastapi server: speed 0.25-4 via the OpenAI-compatible /v1/audio/speech call. No pitch, no cloning.",
  },
  system: {
    speed: true, pitch: true, emotion: false, clone: false,
    note: "System voice through the host TTS config: speed and pitch are host speech settings.",
  },
};

export const ELEVENLABS_BASE_URL = "https://api.elevenlabs.io/v1";
export const CARTESIA_BASE_URL = "https://api.cartesia.ai";
export const CARTESIA_VERSION = "2024-06-10";
export const FISH_BASE_URL = "https://api.fish.audio";
export const KOKORO_SERVER_HEALTH_PATH = "/v1/audio/voices";

export const ELEVENLABS_MODELS = ["eleven_multilingual_v2", "eleven_flash_v2_5", "eleven_v3"];
export const CARTESIA_MODELS = ["sonic-3", "sonic-3.6", "sonic-2", "sonic-english", "sonic-multilingual"];
export const FISH_MODELS = ["s3-pro", "s3-pro-free", "s2.1-pro", "s2.1-pro-free", "drama-3", "s2-pro"];

export const ELEVENLABS_BUILTIN_VOICES: VoiceInfo[] = [
  { id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel", description: "ElevenLabs English female voice", provider: "elevenlabs", source: "builtin" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Bella", description: "ElevenLabs English female voice", provider: "elevenlabs", source: "builtin" },
  { id: "ErXwobaYiN019PkySvjV", name: "Antoni", description: "ElevenLabs English male voice", provider: "elevenlabs", source: "builtin" },
  { id: "MF3mGyEYCl7XYWbV9V6O", name: "Elli", description: "ElevenLabs English female voice", provider: "elevenlabs", source: "builtin" },
  { id: "TxGEqnHWrfWFTfGW9XjX", name: "Josh", description: "ElevenLabs English male voice", provider: "elevenlabs", source: "builtin" },
  { id: "VR6AewLTigWG4xSOukaG", name: "Arnold", description: "ElevenLabs English male voice", provider: "elevenlabs", source: "builtin" },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam", description: "ElevenLabs English male voice", provider: "elevenlabs", source: "builtin" },
  { id: "yoZ06aMxZJJ28mfd3POQ", name: "Sam", description: "ElevenLabs English male voice", provider: "elevenlabs", source: "builtin" },
];

export const CARTESIA_BUILTIN_VOICES: VoiceInfo[] = [
  { id: "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4", name: "Skylar", description: "Cartesia American English female voice", provider: "cartesia", source: "builtin" },
];

export const KOKORO_BUILTIN_VOICES: VoiceInfo[] = [
  { id: "af_heart", name: "AF Heart", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_alloy", name: "AF Alloy", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_aoede", name: "AF Aoede", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_bella", name: "AF Bella", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_jessica", name: "AF Jessica", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_kore", name: "AF Kore", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_nicole", name: "AF Nicole", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_nova", name: "AF Nova", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_river", name: "AF River", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_sarah", name: "AF Sarah", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "af_sky", name: "AF Sky", description: "Kokoro American English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "am_adam", name: "AM Adam", description: "Kokoro American English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "am_echo", name: "AM Echo", description: "Kokoro American English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "am_eric", name: "AM Eric", description: "Kokoro American English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "am_fenrir", name: "AM Fenrir", description: "Kokoro American English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "am_liam", name: "AM Liam", description: "Kokoro American English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "am_michael", name: "AM Michael", description: "Kokoro American English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "am_onyx", name: "AM Onyx", description: "Kokoro American English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "am_puck", name: "AM Puck", description: "Kokoro American English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "bf_alice", name: "BF Alice", description: "Kokoro British English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "bf_emma", name: "BF Emma", description: "Kokoro British English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "bf_isabella", name: "BF Isabella", description: "Kokoro British English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "bf_lily", name: "BF Lily", description: "Kokoro British English female voice", provider: "kokoro_host", source: "builtin" },
  { id: "bm_daniel", name: "BM Daniel", description: "Kokoro British English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "bm_fable", name: "BM Fable", description: "Kokoro British English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "bm_george", name: "BM George", description: "Kokoro British English male voice", provider: "kokoro_host", source: "builtin" },
  { id: "bm_lewis", name: "BM Lewis", description: "Kokoro British English male voice", provider: "kokoro_host", source: "builtin" },
];

export function builtinVoices(provider: TtsProvider): VoiceInfo[] {
  if (provider === "elevenlabs") return ELEVENLABS_BUILTIN_VOICES;
  if (provider === "cartesia") return CARTESIA_BUILTIN_VOICES;
  if (provider === "kokoro_host" || provider === "kokoro_server") return KOKORO_BUILTIN_VOICES;
  return [];
}

export function defaultVoiceFor(config: VoiceStudioConfig, provider: TtsProvider): string {
  if (provider === "elevenlabs") return config.elevenlabsVoice;
  if (provider === "cartesia") return config.cartesiaVoice;
  if (provider === "fish") return config.fishVoice;
  if (provider === "kokoro_host" || provider === "kokoro_server") return config.kokoroVoice;
  return "";
}

export function keyFor(config: VoiceStudioConfig, provider: TtsProvider): string {
  if (provider === "elevenlabs") return config.elevenlabsApiKey;
  if (provider === "cartesia") return config.cartesiaApiKey;
  if (provider === "fish") return config.fishApiKey;
  return "";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Cartesia speed names. A numeric speed is mapped to the nearest named step. */
export const CARTESIA_SPEEDS = ["slowest", "slow", "normal", "fast", "fastest"] as const;
export type CartesiaSpeed = (typeof CARTESIA_SPEEDS)[number];

export function cartesiaSpeedName(speed: number): CartesiaSpeed {
  if (speed <= 0.5) return "slowest";
  if (speed <= 0.8) return "slow";
  if (speed <= 1.25) return "normal";
  if (speed <= 1.6) return "fast";
  return "fastest";
}

const EMOTION_LEVELS = ["lowest", "low", "medium", "high", "highest"];

/** Validates a Cartesia emotion string like "positivity:highest". Returns null when invalid. */
export function parseCartesiaEmotion(emotion: string): string | null {
  const trimmed = emotion.trim();
  if (trimmed === "") return null;
  const parts = trimmed.split(":");
  if (parts.length !== 2) return null;
  const name = parts[0].trim();
  const level = parts[1].trim().toLowerCase();
  if (!/^[a-z][a-z_]*$/.test(name)) return null;
  if (EMOTION_LEVELS.indexOf(level) === -1) return null;
  return `${name}:${level}`;
}

/**
 * Lists the controls the caller asked for that this provider ignores, so the
 * tool result can say so instead of silently dropping them.
 */
export function ignoredControls(provider: TtsProvider, options: TtsOptions): string[] {
  const caps = PROVIDER_CAPS[provider];
  const ignored: string[] = [];
  if (options.speed !== undefined && options.speed !== 1 && !caps.speed) ignored.push(`speed ${options.speed}`);
  if (options.pitch !== undefined && options.pitch !== 1 && !caps.pitch) ignored.push(`pitch ${options.pitch}`);
  if (options.emotion !== undefined && options.emotion.trim() !== "" && !caps.emotion) ignored.push(`emotion ${options.emotion.trim()}`);
  return ignored;
}

export function elevenlabsTtsRequest(options: TtsOptions, config: VoiceStudioConfig): HttpRequest {
  const voice = options.voice ?? config.elevenlabsVoice;
  const model = options.model ?? config.elevenlabsModel;
  // ElevenLabs has no WAV container output: MP3 or raw PCM only. The wrapper
  // forces mp3 and says so; a raw-PCM .wav file would be a lie.
  const outputFormat = "mp3_44100_128";
  const body: Record<string, unknown> = {
    text: options.text,
    model_id: model,
    voice_settings: {
      stability: config.elevenlabsStability,
      similarity_boost: config.elevenlabsSimilarity,
      style: config.elevenlabsStyle,
      use_speaker_boost: config.elevenlabsSpeakerBoost,
    },
  };
  if (options.language) body.language_code = options.language;
  return {
    url: `${ELEVENLABS_BASE_URL}/text-to-speech/${encodeURIComponent(voice)}?output_format=${outputFormat}`,
    method: "POST",
    headers: {
      "xi-api-key": config.elevenlabsApiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify(body),
    responseType: "arraybuffer",
  };
}

export function cartesiaTtsRequest(options: TtsOptions, config: VoiceStudioConfig): HttpRequest {
  const voice = options.voice ?? config.cartesiaVoice;
  const model = options.model ?? config.cartesiaModel;
  const format = options.outputFormat ?? config.outputFormat;
  const body: Record<string, unknown> = {
    model_id: model,
    transcript: options.text,
    voice: { mode: "id", id: voice },
    output_format: {
      container: format === "wav" ? "wav" : "mp3",
      encoding: format === "wav" ? "pcm_s16le" : "mp3",
      sample_rate: 44100,
    },
    language: options.language ?? config.cartesiaLanguage,
  };
  const speed = options.speed ?? config.defaultSpeed;
  const emotion = parseCartesiaEmotion(options.emotion ?? config.defaultEmotion);
  const controls: Record<string, unknown> = {};
  if (speed !== 1) controls.speed = cartesiaSpeedName(speed);
  if (emotion !== null) controls.emotion = [emotion];
  if (Object.keys(controls).length > 0) body.experimental_controls = controls;
  return {
    url: `${CARTESIA_BASE_URL}/tts/bytes`,
    method: "POST",
    headers: {
      "X-API-Key": config.cartesiaApiKey,
      "Cartesia-Version": CARTESIA_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    responseType: "arraybuffer",
  };
}

export function fishTtsRequest(options: TtsOptions, config: VoiceStudioConfig): HttpRequest {
  const model = options.model ?? config.fishModel;
  const format = options.outputFormat ?? config.outputFormat;
  const body: Record<string, unknown> = {
    text: options.text,
    format,
    mp3_bitrate: 128,
    normalize: true,
    latency: config.fishLatency,
  };
  const voice = options.voice ?? config.fishVoice;
  if (voice !== "") body.reference_id = voice;
  return {
    url: `${FISH_BASE_URL}/v1/tts`,
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.fishApiKey}`,
      model,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    responseType: "arraybuffer",
  };
}

export function kokoroServerTtsRequest(options: TtsOptions, config: VoiceStudioConfig): HttpRequest {
  const base = config.kokoroServerUrl.replace(/\/+$/, "");
  const voice = options.voice ?? config.kokoroVoice;
  const speed = clamp(options.speed ?? config.defaultSpeed, 0.25, 4);
  const format = options.outputFormat ?? config.outputFormat;
  return {
    url: `${base}/v1/audio/speech`,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.kokoroServerModel,
      input: options.text,
      voice,
      response_format: format,
      speed,
    }),
    responseType: "arraybuffer",
  };
}

/** Builds the cloud TTS request for one chunk. Host providers return null: they go through Tools.Tts. */
export function cloudTtsRequest(options: TtsOptions, config: VoiceStudioConfig): HttpRequest | null {
  if (options.provider === "elevenlabs") return elevenlabsTtsRequest(options, config);
  if (options.provider === "cartesia") return cartesiaTtsRequest(options, config);
  if (options.provider === "fish") return fishTtsRequest(options, config);
  if (options.provider === "kokoro_server") return kokoroServerTtsRequest(options, config);
  return null;
}

/** Key-test request per provider. Kokoro host / system need no key and return null. */
export function keyTestRequest(provider: TtsProvider, config: VoiceStudioConfig): HttpRequest | null {
  if (provider === "elevenlabs") {
    return { url: `${ELEVENLABS_BASE_URL}/user`, method: "GET", headers: { "xi-api-key": config.elevenlabsApiKey } };
  }
  if (provider === "cartesia") {
    return {
      url: `${CARTESIA_BASE_URL}/voices`,
      method: "GET",
      headers: { "X-API-Key": config.cartesiaApiKey, "Cartesia-Version": CARTESIA_VERSION },
    };
  }
  if (provider === "fish") {
    return {
      url: `${FISH_BASE_URL}/wallet/self/package`,
      method: "GET",
      headers: { Authorization: `Bearer ${config.fishApiKey}` },
    };
  }
  if (provider === "kokoro_server") {
    return { url: `${config.kokoroServerUrl.replace(/\/+$/, "")}${KOKORO_SERVER_HEALTH_PATH}`, method: "GET" };
  }
  return null;
}

export function listVoicesRequest(provider: TtsProvider, config: VoiceStudioConfig): HttpRequest | null {
  if (provider === "elevenlabs") {
    return { url: `${ELEVENLABS_BASE_URL}/voices`, method: "GET", headers: { "xi-api-key": config.elevenlabsApiKey } };
  }
  if (provider === "cartesia") {
    return {
      url: `${CARTESIA_BASE_URL}/voices`,
      method: "GET",
      headers: { "X-API-Key": config.cartesiaApiKey, "Cartesia-Version": CARTESIA_VERSION },
    };
  }
  if (provider === "fish") {
    return {
      url: `${FISH_BASE_URL}/model?page_size=20&page_number=1`,
      method: "GET",
      headers: { Authorization: `Bearer ${config.fishApiKey}` },
    };
  }
  return null;
}

function safeJson(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  return null;
}

/** Parses GET /v1/voices. Unknown shapes return an empty list, never a crash. */
export function parseElevenlabsVoices(body: string): VoiceInfo[] {
  const parsed = safeJson(body);
  const list = parsed !== null && Array.isArray(parsed.voices) ? parsed.voices : [];
  const out: VoiceInfo[] = [];
  for (const item of list) {
    if (item === null || typeof item !== "object") continue;
    const v = item as Record<string, unknown>;
    if (typeof v.voice_id !== "string" || typeof v.name !== "string") continue;
    const labels = v.labels !== null && typeof v.labels === "object"
      ? Object.entries(v.labels as Record<string, unknown>).map(([k, val]) => `${k}: ${String(val)}`).join(", ")
      : "";
    out.push({
      id: v.voice_id,
      name: v.name,
      description: `ElevenLabs ${typeof v.category === "string" ? v.category : "voice"}${labels !== "" ? ` (${labels})` : ""}`,
      provider: "elevenlabs",
      source: "live",
    });
  }
  return out;
}

/** Parses GET /voices (Cartesia returns a bare array). */
export function parseCartesiaVoices(body: string): VoiceInfo[] {
  let list: unknown[] = [];
  try {
    const parsed: unknown = JSON.parse(body);
    if (Array.isArray(parsed)) list = parsed;
  } catch {
    return [];
  }
  const out: VoiceInfo[] = [];
  for (const item of list) {
    if (item === null || typeof item !== "object") continue;
    const v = item as Record<string, unknown>;
    if (typeof v.id !== "string" || typeof v.name !== "string") continue;
    out.push({
      id: v.id,
      name: v.name,
      description: `Cartesia ${typeof v.language === "string" ? v.language : ""} ${typeof v.gender === "string" ? v.gender : ""}`.trim(),
      provider: "cartesia",
      source: "live",
    });
  }
  return out;
}

/** Parses GET /model (Fish Audio returns { items: [...] }). */
export function parseFishVoices(body: string): VoiceInfo[] {
  const parsed = safeJson(body);
  const list = parsed !== null && Array.isArray(parsed.items) ? parsed.items : [];
  const out: VoiceInfo[] = [];
  for (const item of list) {
    if (item === null || typeof item !== "object") continue;
    const v = item as Record<string, unknown>;
    if (typeof v._id !== "string" || typeof v.title !== "string") continue;
    const languages = Array.isArray(v.languages) ? (v.languages as unknown[]).join(", ") : "";
    out.push({
      id: v._id,
      name: v.title,
      description: `Fish Audio voice model${languages !== "" ? ` (${languages})` : ""}`,
      provider: "fish",
      source: "live",
    });
  }
  return out;
}

/** Parses a key-test response into a short human-readable summary (no key material). */
export function parseKeyTest(provider: TtsProvider, response: HttpResponse): string {
  if (!response.ok) {
    return `${provider} key test failed (HTTP ${response.status}). Check the key in Voice Studio settings.`;
  }
  if (provider === "elevenlabs") {
    const parsed = safeJson(response.body);
    const sub = parsed !== null && parsed.subscription !== null && typeof parsed.subscription === "object"
      ? (parsed.subscription as Record<string, unknown>)
      : null;
    const tier = sub !== null && typeof sub.tier === "string" ? sub.tier : "unknown tier";
    const used = sub !== null && typeof sub.character_count === "number" ? sub.character_count : null;
    const limit = sub !== null && typeof sub.character_limit === "number" ? sub.character_limit : null;
    return `ElevenLabs key works (${tier}${used !== null && limit !== null ? `, ${used}/${limit} characters used` : ""}).`;
  }
  if (provider === "cartesia") {
    const voices = parseCartesiaVoices(response.body);
    return `Cartesia key works (${voices.length} voice(s) listed).`;
  }
  if (provider === "fish") {
    return "Fish Audio key works (wallet package reachable).";
  }
  if (provider === "kokoro_server") {
    return "Kokoro server reachable (voice list endpoint answered).";
  }
  return `${provider}: no key needed.`;
}

/** Voice-clone upload spec per provider. Kokoro and host/system return null: cloning is not supported. */
export function cloneVoiceUpload(
  provider: TtsProvider,
  config: VoiceStudioConfig,
  samplePath: string,
  name: string,
  description?: string,
): UploadRequest | null {
  const cleanName = name.trim();
  if (provider === "elevenlabs") {
    return {
      url: `${ELEVENLABS_BASE_URL}/voices/add`,
      method: "POST",
      headers: { "xi-api-key": config.elevenlabsApiKey },
      formData: { name: cleanName, ...(description ? { description } : {}) },
      files: [{ field_name: "files", file_path: samplePath }],
    };
  }
  if (provider === "cartesia") {
    return {
      url: `${CARTESIA_BASE_URL}/voices/clone`,
      method: "POST",
      headers: { "X-API-Key": config.cartesiaApiKey, "Cartesia-Version": CARTESIA_VERSION },
      formData: { name: cleanName, ...(description ? { description } : {}) },
      files: [{ field_name: "clip", file_path: samplePath }],
    };
  }
  if (provider === "fish") {
    return {
      url: `${FISH_BASE_URL}/model`,
      method: "POST",
      headers: { Authorization: `Bearer ${config.fishApiKey}` },
      formData: { title: cleanName, type: "tts", train_mode: "fast", ...(description ? { description } : {}) },
      files: [{ field_name: "voices", file_path: samplePath }],
    };
  }
  return null;
}

/** Parses a clone response into the new voice id, or null when the shape is unknown. */
export function parseCloneResult(provider: TtsProvider, response: HttpResponse): string | null {
  const parsed = safeJson(response.body);
  if (parsed === null) return null;
  if (provider === "elevenlabs" && typeof parsed.voice_id === "string") return parsed.voice_id;
  if (provider === "cartesia" && typeof parsed.id === "string") return parsed.id;
  if (provider === "fish" && typeof parsed._id === "string") return parsed._id;
  if (typeof parsed.id === "string") return parsed.id;
  return null;
}

/** Fish Audio ASR upload spec: POST /v1/asr, multipart, file field "audio". */
export function fishAsrUpload(config: VoiceStudioConfig, audioPath: string, language?: string): UploadRequest {
  return {
    url: `${FISH_BASE_URL}/v1/asr`,
    method: "POST",
    headers: { Authorization: `Bearer ${config.fishApiKey}` },
    formData: language ? { language } : {},
    files: [{ field_name: "audio", file_path: audioPath }],
  };
}

export function parseFishAsr(body: string): string | null {
  const parsed = safeJson(body);
  if (parsed !== null && typeof parsed.text === "string") return parsed.text;
  return null;
}

/** Extracts audio bytes from a TTS HTTP response. Prefers contentBase64; falls back to the text body. */
export function audioBase64FromResponse(response: HttpResponse): string | null {
  if (response.contentBase64 && response.contentBase64 !== "") return response.contentBase64;
  if (response.body !== "") return response.body;
  return null;
}
