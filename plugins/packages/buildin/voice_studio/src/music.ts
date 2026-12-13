/**
 * ElevenLabs Music request building for Voice Studio.
 *
 * Why this exists: FMHY lists Suno for song generation, but Suno has no
 * public self-serve developer API (partner beta only, checked Dec 2026),
 * and unofficial wrappers need account cookies with real terms risk. The
 * public alternative with vocals, exact length control, and a self-serve
 * key is ElevenLabs Music, and Voice Studio already stores the user's
 * ElevenLabs key for TTS, so music reuses that key and settings screen.
 *
 * API shape, from ElevenLabs Music documentation summaries checked
 * Dec 12, 2026 (the elevenlabs.io domain itself is fetch-blocked here, so
 * endpoint details come from secondary documentation, not a live call):
 * - POST https://api.elevenlabs.io/v1/music, header xi-api-key, paid plans.
 *   Body: prompt OR composition_plan (mutually exclusive), optional
 *   music_length_ms 3000-600000 (prompt only), model_id music_v1 /
 *   music_v2 / music_v2_5, force_instrumental (prompt only),
 *   output_format (default auto; mp3_*, pcm_*, opus_* families), and an
 *   optional seed (music_v2). The response body is the audio file itself.
 * - POST https://api.elevenlabs.io/v1/music/plan drafts a composition plan
 *   from a prompt and costs no credits: body prompt, optional
 *   music_length_ms. Send the returned plan back as composition_plan.
 * Pricing reported Dec 2026: about $0.15 per minute of generated audio.
 * music_v1 is reported removed on Jan 31, 2027, so the default is music_v2.
 *
 * Pure functions only: tests assert the wire format without a key.
 */

import type { VoiceStudioConfig } from "./config";
import { ELEVENLABS_BASE_URL, type HttpRequest } from "./tts";

export const MUSIC_MODELS = ["music_v1", "music_v2", "music_v2_5"] as const;
export type MusicModel = (typeof MUSIC_MODELS)[number];

export const MUSIC_LENGTH_MIN_MS = 3000;
export const MUSIC_LENGTH_MAX_MS = 600000;

export interface MusicOptions {
  prompt?: string;
  /** Composition plan object (chunks for music_v2/v2_5, sections for v1). Mutually exclusive with prompt. */
  compositionPlan?: Record<string, unknown>;
  model?: string;
  /** 3000-600000, prompt only. Undefined or 0 lets the model decide. */
  lengthMs?: number;
  /** Prompt only. */
  forceInstrumental?: boolean;
  outputFormat?: string;
  /** music_v2 only, per documentation summaries. Sent only when given. */
  seed?: number;
}

/** Validates a music model id against the documented list. */
export function parseMusicModel(value: unknown, fallback: string): MusicModel {
  if (value === "music_v1" || value === "music_v2" || value === "music_v2_5") return value;
  if (fallback === "music_v1" || fallback === "music_v2_5") return fallback;
  return "music_v2";
}

/**
 * Validates an output format name. The documented families are auto,
 * mp3_<rate>_<bitrate>, pcm_<rate>, and opus_<rate>_<bitrate>; exact
 * combinations are the provider's to accept or reject, so only the shape
 * is checked here and a provider rejection is reported verbatim.
 */
export function parseMusicOutputFormat(value: unknown, fallback: string): string {
  const candidate = typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
  if (candidate === "auto" || /^(mp3|pcm|opus)_\d+(_\d+)?$/.test(candidate)) return candidate;
  throw new Error(`Invalid music output_format "${candidate}". Use auto, or an mp3_*, pcm_*, or opus_* format such as mp3_44100_128.`);
}

/** File extension matching an output format. auto returns MP3. */
export function musicFileExtension(outputFormat: string): string {
  if (outputFormat.startsWith("pcm_")) return "pcm";
  if (outputFormat.startsWith("opus_")) return "opus";
  return "mp3";
}

/** Validates a length in ms. 0 or undefined means omit; anything else must be in range. */
export function parseMusicLengthMs(value: unknown): number | undefined {
  if (value === undefined || value === null || value === 0) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("music length must be a number of milliseconds");
  const ms = Math.floor(value);
  if (ms < MUSIC_LENGTH_MIN_MS || ms > MUSIC_LENGTH_MAX_MS) {
    throw new Error(`music length ${ms} ms is out of range: ${MUSIC_LENGTH_MIN_MS}-${MUSIC_LENGTH_MAX_MS} ms (3 seconds to 10 minutes), or 0 to let the model decide`);
  }
  return ms;
}

/** Parses a composition plan given as a JSON string or object. */
export function parseCompositionPlan(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  let plan: unknown = value;
  if (typeof value === "string") {
    try {
      plan = JSON.parse(value);
    } catch {
      throw new Error("composition_plan is not valid JSON. Pass the plan object returned by music_composition_plan, as JSON.");
    }
  }
  if (plan === null || typeof plan !== "object" || Array.isArray(plan)) {
    throw new Error("composition_plan must be a JSON object with a chunks array (music_v2/v2_5) or sections (music_v1).");
  }
  const record = plan as Record<string, unknown>;
  if (!Array.isArray(record.chunks) && !Array.isArray(record.sections)) {
    throw new Error("composition_plan must contain a chunks array (music_v2/v2_5) or sections (music_v1).");
  }
  return record;
}

/**
 * Builds POST /v1/music. Prompt and composition_plan are mutually
 * exclusive, and length/instrumental apply to prompt calls only; breaking
 * those rules fails here with the reason instead of a provider 422.
 */
export function elevenlabsMusicRequest(options: MusicOptions, config: VoiceStudioConfig): HttpRequest {
  const prompt = typeof options.prompt === "string" ? options.prompt.trim() : "";
  const plan = options.compositionPlan;
  if (prompt !== "" && plan !== undefined) throw new Error("prompt and composition_plan are mutually exclusive: send one or the other");
  if (prompt === "" && plan === undefined) throw new Error("music generation needs a prompt or a composition_plan");
  const lengthMs = parseMusicLengthMs(options.lengthMs ?? (config.musicLengthMs > 0 ? config.musicLengthMs : undefined));
  const forceInstrumental = options.forceInstrumental ?? config.musicForceInstrumental;
  if (plan !== undefined && lengthMs !== undefined && options.lengthMs !== undefined) {
    throw new Error("music_length_ms applies to prompt calls only; a composition plan sets its own section durations");
  }
  if (plan !== undefined && options.forceInstrumental === true) {
    throw new Error("force_instrumental applies to prompt calls only; control vocals in the plan's negative_styles instead");
  }
  const model = parseMusicModel(options.model, config.musicModel);
  const outputFormat = parseMusicOutputFormat(options.outputFormat, config.musicOutputFormat);
  const body: Record<string, unknown> = { model_id: model };
  if (plan !== undefined) body.composition_plan = plan;
  else {
    body.prompt = prompt;
    if (lengthMs !== undefined) body.music_length_ms = lengthMs;
    if (forceInstrumental) body.force_instrumental = true;
  }
  if (outputFormat !== "auto") body.output_format = outputFormat;
  if (options.seed !== undefined) {
    if (typeof options.seed !== "number" || !Number.isInteger(options.seed)) throw new Error("seed must be an integer");
    body.seed = options.seed;
  }
  return {
    url: `${ELEVENLABS_BASE_URL}/music`,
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

/** Builds POST /v1/music/plan, which drafts a composition plan at no credit cost. */
export function elevenlabsMusicPlanRequest(prompt: string, lengthMs: number | undefined, config: VoiceStudioConfig): HttpRequest {
  const trimmed = typeof prompt === "string" ? prompt.trim() : "";
  if (trimmed === "") throw new Error("prompt is required to draft a composition plan");
  const body: Record<string, unknown> = { prompt: trimmed };
  const length = parseMusicLengthMs(lengthMs);
  if (length !== undefined) body.music_length_ms = length;
  return {
    url: `${ELEVENLABS_BASE_URL}/music/plan`,
    method: "POST",
    headers: {
      "xi-api-key": config.elevenlabsApiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  };
}
