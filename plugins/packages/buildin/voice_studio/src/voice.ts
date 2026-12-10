/**
 * Host voice: speech playback and transcription through the Operit 3 host
 * (Tools.Tts / Tools.Stt), plus Fish Audio ASR as the cloud alternative.
 *
 * The host already owns the speech configs: system voice, Kokoro (27 voices
 * in TtsCatalog.rs), ElevenLabs/Cartesia host configs, and the STT config.
 * This module only resolves which host config to use and converts between
 * the host's number[] audio segments and base64. No keys are involved here:
 * host configs hold their own credentials.
 */

import { bytesToBase64, base64ToBytes } from "./bytes";

export interface HostTtsConfig {
  id: string;
  name: string;
  providerType: string;
  voice: string;
}

export interface HostVoiceRuntime {
  listTtsConfigs(): Promise<HostTtsConfig[]>;
  getCurrentTtsConfigId(): Promise<string>;
  speak(request: {
    text: string;
    configId?: string;
    interrupt?: boolean;
    speed?: number;
    pitch?: number;
    waitForCompletion?: boolean;
    playbackId?: string;
  }): Promise<{ providerType: string; started: boolean; speed: number; pitch: number }>;
  synthesize(request: { text: string; configId?: string }): Promise<{ segments: { audio: number[]; contentType: string }[] }>;
  transcribe(request: {
    audio: number[];
    fileName: string;
    contentType: string;
    language?: string;
    configId?: string;
  }): Promise<{ text: string }>;
}

export function findHostConfig(configs: HostTtsConfig[], providerType: string): HostTtsConfig | null {
  return configs.find((c) => c.providerType === providerType) ?? null;
}

/** Picks the host TTS config for a Kokoro voice, preferring one whose voice matches. */
export function findKokoroConfig(configs: HostTtsConfig[], voice: string): HostTtsConfig | null {
  const kokoro = configs.filter((c) => c.providerType === "KOKORO_TTS");
  if (kokoro.length === 0) return null;
  return kokoro.find((c) => c.voice === voice) ?? kokoro[0];
}

/** Synthesizes via the host and returns base64 audio (MP3/WAV per the host config) plus its content type. */
export async function synthesizeViaHost(
  runtime: HostVoiceRuntime,
  text: string,
  configId?: string,
): Promise<{ base64: string; contentType: string }> {
  const result = await runtime.synthesize({ text, ...(configId ? { configId } : {}) });
  if (result.segments.length === 0) throw new Error("Host TTS returned no audio.");
  const bytes = new Uint8Array(result.segments[0].audio);
  return { base64: bytesToBase64(bytes), contentType: result.segments[0].contentType || "audio/mpeg" };
}

/** Transcribes audio bytes via the host STT config. */
export async function transcribeViaHost(
  runtime: HostVoiceRuntime,
  audioBase64: string,
  fileName: string,
  contentType: string,
  language?: string,
): Promise<string> {
  const bytes = base64ToBytes(audioBase64);
  const result = await runtime.transcribe({
    audio: Array.from(bytes),
    fileName,
    contentType,
    ...(language ? { language } : {}),
  });
  return result.text;
}

export function contentTypeForPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".flac")) return "audio/flac";
  return "audio/mpeg";
}
