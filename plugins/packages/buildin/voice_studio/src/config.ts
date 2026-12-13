/**
 * Voice Studio settings (com.operit.voice_studio).
 *
 * Every option the tools accept has a stored default here, and the settings
 * screen exposes all of them: no hidden defaults. API keys live only in
 * this package's own config dir (the user's settings), never in code, never
 * in the Core generic preference store, and never in env vars. No tool ever
 * returns a key: get_voice_studio_settings reports only whether each key
 * is configured (yes/no). Keys are sent only to the provider they belong
 * to, as that provider's documented auth header.
 *
 * Sources copied from (FMHY research, Dec 2026):
 * - ElevenLabs API (elevenlabs.io/docs): api.elevenlabs.io/v1, xi-api-key.
 * - Cartesia Sonic API (docs.cartesia.ai): api.cartesia.ai, X-API-Key plus
 *   Cartesia-Version, POST /tts/bytes, GET /voices, POST /voices/clone.
 * - Fish Audio API (docs.fish.audio): api.fish.audio, Bearer key, model in
 *   the `model` header, POST /v1/tts, GET /model, POST /model, /v1/asr.
 * - Kokoro TTS (hexgrad/Kokoro-82M): open weights, no official cloud API.
 *   Operit 3 already ships its 27 voices in the host TTS catalog
 *   (core/crates/foundation/model/collects/TtsCatalog.rs), so Kokoro runs
 *   through the host TTS config, or through a local kokoro-fastapi server
 *   (OpenAI-compatible /v1/audio/speech) the user points at.
 * - ebook2audiobook / Audiblez (ebook to audiobook chapter by chapter).
 * - LALAL.AI API v1 (github.com/OmniSaleGmbH/lalalai): upload, split,
 *   check, download, delete; license key in the X-License-Key header.
 * - Ultimate Vocal Remover / MVSEP / BandLab Splitter: no public API, so
 *   they are documented as limits, not implemented as calls.
 * - Suno: no public self-serve API (partner beta only, Dec 2026), so song
 *   generation uses ElevenLabs Music (POST /v1/music) with the same key.
 *   See music.ts for the exact shape and its sources.
 */

export type TtsProvider =
  | "elevenlabs"
  | "cartesia"
  | "fish"
  | "kokoro_host"
  | "kokoro_server"
  | "system";

export type FishLatency = "normal" | "balanced";
export type SeparationMode = "lalal" | "local_server";
export type SttProvider = "host" | "fish";
export type AudioFormat = "mp3" | "wav";

export interface VoiceStudioConfig {
  /** Default TTS provider when a tool call does not name one. */
  defaultProvider: TtsProvider;
  /** ElevenLabs API key. Empty means ElevenLabs is unavailable. */
  elevenlabsApiKey: string;
  /** ElevenLabs model, e.g. eleven_multilingual_v2, eleven_flash_v2_5, eleven_v3. */
  elevenlabsModel: string;
  /** Default ElevenLabs voice id (Rachel 21m00Tcm4TlvDq8ikWAM when unset). */
  elevenlabsVoice: string;
  /** ElevenLabs stability 0-1. */
  elevenlabsStability: number;
  /** ElevenLabs similarity boost 0-1. */
  elevenlabsSimilarity: number;
  /** ElevenLabs style 0-1 (v2/v3 only; ignored by other models). */
  elevenlabsStyle: number;
  /** ElevenLabs speaker boost on/off. */
  elevenlabsSpeakerBoost: boolean;
  /** Cartesia API key. Empty means Cartesia is unavailable. */
  cartesiaApiKey: string;
  /** Cartesia model, e.g. sonic-3. */
  cartesiaModel: string;
  /** Default Cartesia voice id (Skylar when unset). */
  cartesiaVoice: string;
  /** Cartesia language code, e.g. en. */
  cartesiaLanguage: string;
  /** Fish Audio API key. Empty means Fish Audio is unavailable. */
  fishApiKey: string;
  /** Fish Audio model, e.g. s3-pro, s2.1-pro, s2.1-pro-free. */
  fishModel: string;
  /** Default Fish Audio voice model id (reference_id). Empty means the model default voice. */
  fishVoice: string;
  /** Fish Audio latency mode. */
  fishLatency: FishLatency;
  /** Default Kokoro voice id, e.g. af_heart. */
  kokoroVoice: string;
  /** Local kokoro-fastapi base URL, e.g. http://192.168.1.10:8880. Empty means no server. */
  kokoroServerUrl: string;
  /** Model name sent to the Kokoro server (kokoro-fastapi expects "kokoro"). */
  kokoroServerModel: string;
  /** Default speech speed, 0.01-100. Providers apply their own ranges on top. Honored by Kokoro server and host speech; ElevenLabs, Cartesia (via experimental speed) and Fish handle it per provider, see tts.ts. */
  defaultSpeed: number;
  /** Default host-speech pitch, 0.01-100. Cloud providers do not expose pitch; see tts.ts. */
  defaultPitch: number;
  /** Default emotion, e.g. "positivity:highest" for Cartesia Sonic-3. Empty means none. */
  defaultEmotion: string;
  /** Default audio output format. */
  outputFormat: AudioFormat;
  /** Workspace folder audio files are written to. Empty means the workspace root. */
  outputDir: string;
  /** Max characters per TTS request, 1 or more, no upper limit. Providers apply their own per-request limits. */
  chunkChars: number;
  /** Max characters per audiobook chapter section for plain .txt without headings, 1 or more, no upper limit. */
  audiobookChapterChars: number;
  /** Max chapters converted per audiobook run, 1 or more, no upper limit. */
  audiobookMaxChapters: number;
  /** Also write one combined .mp3 for audiobooks (byte-concatenated MP3 frames; WAV has no combined file). */
  audiobookCombineMp3: boolean;
  /** LALAL.AI license key. Empty means cloud separation is unavailable. */
  lalalApiKey: string;
  /** Stem separation route: LALAL.AI cloud, or the user's own local server. */
  separationMode: SeparationMode;
  /** Local separation server base URL, e.g. http://192.168.1.10:8080. Only used when separationMode is local_server. */
  localSeparationUrl: string;
  /** Comma-separated stems to extract, e.g. vocals,drums,bass. */
  separationStems: string;
  /** Transcription provider: host STT config, or Fish Audio ASR. */
  sttProvider: SttProvider;
  /** ElevenLabs Music model: music_v1, music_v2, or music_v2_5. Uses the ElevenLabs key above. */
  musicModel: string;
  /** Default music length in ms, 3000-600000, or 0 to let the model decide. Prompt calls only. */
  musicLengthMs: number;
  /** Default music to instrumental (no vocals). Prompt calls only. */
  musicForceInstrumental: boolean;
  /** Music output format: auto, or an mp3, pcm, or opus format such as mp3_44100_128. */
  musicOutputFormat: string;
}

export const VOICE_STUDIO_CONFIG_FILE = "voice_studio.json";

export function defaultVoiceStudioConfig(): VoiceStudioConfig {
  return {
    defaultProvider: "elevenlabs",
    elevenlabsApiKey: "",
    elevenlabsModel: "eleven_multilingual_v2",
    elevenlabsVoice: "21m00Tcm4TlvDq8ikWAM",
    elevenlabsStability: 0.5,
    elevenlabsSimilarity: 0.75,
    elevenlabsStyle: 0.0,
    elevenlabsSpeakerBoost: true,
    cartesiaApiKey: "",
    cartesiaModel: "sonic-3",
    cartesiaVoice: "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4",
    cartesiaLanguage: "en",
    fishApiKey: "",
    fishModel: "s3-pro",
    fishVoice: "",
    fishLatency: "normal",
    kokoroVoice: "af_heart",
    kokoroServerUrl: "",
    kokoroServerModel: "kokoro",
    defaultSpeed: 1.0,
    defaultPitch: 1.0,
    defaultEmotion: "",
    outputFormat: "mp3",
    outputDir: "voice_studio",
    chunkChars: 2000,
    audiobookChapterChars: 8000,
    audiobookMaxChapters: 100,
    audiobookCombineMp3: true,
    lalalApiKey: "",
    separationMode: "lalal",
    localSeparationUrl: "",
    separationStems: "vocals,drum,bass",
    sttProvider: "host",
    musicModel: "music_v2",
    musicLengthMs: 0,
    musicForceInstrumental: false,
    musicOutputFormat: "auto",
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  return Math.floor(clampNumber(value, min, max, fallback));
}

function cleanString(value: unknown, fallback: string): string {
  return typeof value === "string" ? value.trim() : fallback;
}

export function normalizeVoiceStudioConfig(input: unknown): VoiceStudioConfig {
  const base = defaultVoiceStudioConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const provider = c.defaultProvider;
  const fishLatency = c.fishLatency;
  const separationMode = c.separationMode;
  const outputFormat = c.outputFormat;
  const sttProvider = c.sttProvider;
  return {
    defaultProvider:
      provider === "cartesia" || provider === "fish" || provider === "kokoro_host" ||
      provider === "kokoro_server" || provider === "system"
        ? provider
        : "elevenlabs",
    elevenlabsApiKey: cleanString(c.elevenlabsApiKey, ""),
    elevenlabsModel: cleanString(c.elevenlabsModel, base.elevenlabsModel) || base.elevenlabsModel,
    elevenlabsVoice: cleanString(c.elevenlabsVoice, base.elevenlabsVoice) || base.elevenlabsVoice,
    elevenlabsStability: clampNumber(c.elevenlabsStability, 0, 1, base.elevenlabsStability),
    elevenlabsSimilarity: clampNumber(c.elevenlabsSimilarity, 0, 1, base.elevenlabsSimilarity),
    elevenlabsStyle: clampNumber(c.elevenlabsStyle, 0, 1, base.elevenlabsStyle),
    elevenlabsSpeakerBoost: c.elevenlabsSpeakerBoost === undefined ? true : c.elevenlabsSpeakerBoost === true,
    cartesiaApiKey: cleanString(c.cartesiaApiKey, ""),
    cartesiaModel: cleanString(c.cartesiaModel, base.cartesiaModel) || base.cartesiaModel,
    cartesiaVoice: cleanString(c.cartesiaVoice, base.cartesiaVoice) || base.cartesiaVoice,
    cartesiaLanguage: cleanString(c.cartesiaLanguage, base.cartesiaLanguage) || base.cartesiaLanguage,
    fishApiKey: cleanString(c.fishApiKey, ""),
    fishModel: cleanString(c.fishModel, base.fishModel) || base.fishModel,
    fishVoice: cleanString(c.fishVoice, ""),
    fishLatency: fishLatency === "balanced" ? "balanced" : "normal",
    kokoroVoice: cleanString(c.kokoroVoice, base.kokoroVoice) || base.kokoroVoice,
    kokoroServerUrl: cleanString(c.kokoroServerUrl, "").replace(/\/+$/, ""),
    kokoroServerModel: cleanString(c.kokoroServerModel, base.kokoroServerModel) || base.kokoroServerModel,
    defaultSpeed: clampNumber(c.defaultSpeed, 0.01, 100, base.defaultSpeed),
    defaultPitch: clampNumber(c.defaultPitch, 0.01, 100, base.defaultPitch),
    defaultEmotion: cleanString(c.defaultEmotion, ""),
    outputFormat: outputFormat === "wav" ? "wav" : "mp3",
    outputDir: cleanString(c.outputDir, base.outputDir),
    chunkChars: clampInt(c.chunkChars, 1, Number.MAX_SAFE_INTEGER, base.chunkChars),
    audiobookChapterChars: clampInt(c.audiobookChapterChars, 1, Number.MAX_SAFE_INTEGER, base.audiobookChapterChars),
    audiobookMaxChapters: clampInt(c.audiobookMaxChapters, 1, Number.MAX_SAFE_INTEGER, base.audiobookMaxChapters),
    audiobookCombineMp3: c.audiobookCombineMp3 === undefined ? true : c.audiobookCombineMp3 === true,
    lalalApiKey: cleanString(c.lalalApiKey, ""),
    separationMode: separationMode === "local_server" ? "local_server" : "lalal",
    localSeparationUrl: cleanString(c.localSeparationUrl, "").replace(/\/+$/, ""),
    separationStems: cleanString(c.separationStems, base.separationStems) || base.separationStems,
    sttProvider: sttProvider === "fish" ? "fish" : "host",
    musicModel:
      c.musicModel === "music_v1" || c.musicModel === "music_v2_5" ? c.musicModel : "music_v2",
    musicLengthMs:
      typeof c.musicLengthMs === "number" && Number.isFinite(c.musicLengthMs) && c.musicLengthMs > 0
        ? clampInt(c.musicLengthMs, 3000, 600000, 0)
        : 0,
    musicForceInstrumental: c.musicForceInstrumental === true,
    musicOutputFormat:
      typeof c.musicOutputFormat === "string" &&
      (c.musicOutputFormat.trim() === "auto" || /^(mp3|pcm|opus)_\d+(_\d+)?$/.test(c.musicOutputFormat.trim()))
        ? c.musicOutputFormat.trim()
        : "auto",
  };
}

/** The same config with every key replaced by a yes/no flag. Tools return this, never keys. */
export type VoiceStudioConfigPublic = Omit<
  VoiceStudioConfig,
  "elevenlabsApiKey" | "cartesiaApiKey" | "fishApiKey" | "lalalApiKey"
> & {
  elevenlabsKeyConfigured: boolean;
  cartesiaKeyConfigured: boolean;
  fishKeyConfigured: boolean;
  lalalKeyConfigured: boolean;
};

export function publicVoiceStudioConfig(config: VoiceStudioConfig): VoiceStudioConfigPublic {
  const { elevenlabsApiKey, cartesiaApiKey, fishApiKey, lalalApiKey, ...rest } = config;
  void elevenlabsApiKey;
  void cartesiaApiKey;
  void fishApiKey;
  void lalalApiKey;
  return {
    ...rest,
    elevenlabsKeyConfigured: config.elevenlabsApiKey !== "",
    cartesiaKeyConfigured: config.cartesiaApiKey !== "",
    fishKeyConfigured: config.fishApiKey !== "",
    lalalKeyConfigured: config.lalalApiKey !== "",
  };
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

function configPath(deps: FileDeps): string {
  const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
  return `${dir}${VOICE_STUDIO_CONFIG_FILE}`;
}

export async function loadVoiceStudioConfig(deps: FileDeps): Promise<VoiceStudioConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultVoiceStudioConfig();
  }
  if (!found.exists) return defaultVoiceStudioConfig();
  const raw = await deps.files.read(configPath(deps));
  const text = typeof raw === "string" ? raw : raw.content;
  if (text.trim() === "") return defaultVoiceStudioConfig();
  try {
    return normalizeVoiceStudioConfig(JSON.parse(text));
  } catch {
    throw new Error("Voice Studio settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveVoiceStudioConfig(deps: FileDeps, config: VoiceStudioConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeVoiceStudioConfig(config), null, 2));
}
