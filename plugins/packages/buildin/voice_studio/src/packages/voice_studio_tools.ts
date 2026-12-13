/* METADATA
{
    "api_version": "2.0.0",
    "name": "voice_studio_tools",
    "display_name": {
        "en": "Voice Studio Tools"
    },
    "description": {
        "en": "Voice, text-to-speech, song generation (ElevenLabs Music; Suno has no public API), audiobooks, and stem separation. Cloud TTS: ElevenLabs, Cartesia Sonic, Fish Audio, plus Kokoro through the host TTS config or a local kokoro-fastapi server. Voice cloning from a short sample where the API supports it. Audiobooks: EPUB, Markdown, and text to audio chapter by chapter. Stem separation via LALAL.AI cloud or a local Demucs/UVR server; on-phone separation is not possible and MVSEP/BandLab have no public API. Keys come only from Voice Studio settings, never from code, and no tool ever returns a key."
    },
    "category": "Voice",
    "tools": [
        {
            "name": "tts_synthesize",
            "description": { "en": "Synthesize text to an audio file with ElevenLabs, Cartesia, Fish Audio, Kokoro (host config or local server), or the system voice. Writes an .mp3 (or .wav) file and returns its path and media link. Speed, pitch, and emotion are honored only where the provider supports them; anything ignored is reported, never silently dropped. ElevenLabs always returns MP3 (it has no WAV output). Text longer than chunkChars is split into requests and the MP3 frames are joined; WAV cannot be joined, so long text with WAV fails with an explanation." },
            "parameters": [
                { "name": "text", "description": { "en": "Text to speak." }, "type": "string", "required": true },
                { "name": "provider", "description": { "en": "elevenlabs, cartesia, fish, kokoro_host, kokoro_server, or system. Default is the configured default provider." }, "type": "string", "required": false },
                { "name": "voice", "description": { "en": "Voice id. Default is the configured voice for the provider." }, "type": "string", "required": false },
                { "name": "model", "description": { "en": "Provider model, e.g. eleven_multilingual_v2, sonic-3, s3-pro. Default is the configured model." }, "type": "string", "required": false },
                { "name": "speed", "description": { "en": "Speech speed, 0.25-4. Honored by Cartesia (named steps), Kokoro server, and host/system speech. ElevenLabs and Fish Audio have no speed parameter." }, "type": "number", "required": false },
                { "name": "pitch", "description": { "en": "Voice pitch, 0.5-2. Only host/system speech honors pitch; cloud providers do not expose it." }, "type": "number", "required": false },
                { "name": "emotion", "description": { "en": "Emotion, e.g. positivity:highest. Only Cartesia Sonic-3 honors it (experimental_controls). ElevenLabs v3 and Fish S2/S3 honor bracket tags inside the text itself." }, "type": "string", "required": false },
                { "name": "language", "description": { "en": "Language code, e.g. en. Default is the configured Cartesia language." }, "type": "string", "required": false },
                { "name": "output_format", "description": { "en": "mp3 or wav. Default is the configured output format." }, "type": "string", "required": false },
                { "name": "output_path", "description": { "en": "Where to write the audio file. Default is voice_studio/tts_<timestamp>.mp3." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "tts_list_voices",
            "description": { "en": "List voices for a TTS provider. With a key configured, lists the live voices from the provider API; otherwise lists the built-in catalog (ElevenLabs 8 voices, Cartesia Skylar, Kokoro 27 voices from the host TTS catalog). Fish Audio has no built-in list: its voices come from the library API and need a key." },
            "parameters": [
                { "name": "provider", "description": { "en": "elevenlabs, cartesia, fish, kokoro_host, kokoro_server, or system. Default is the configured default provider." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "tts_test_key",
            "description": { "en": "Test a provider key without synthesizing anything. Reports whether the key works and, when the API returns it, the plan tier or usage. The key itself is never returned or logged. Kokoro host and system need no key." },
            "parameters": [
                { "name": "provider", "description": { "en": "elevenlabs, cartesia, fish, or kokoro_server. Default is the configured default provider." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "tts_clone_voice",
            "description": { "en": "Clone a voice from a short sample audio file. ElevenLabs: POST /v1/voices/add (use at least ~1 minute of clean speech). Cartesia: POST /voices/clone (paid plans only). Fish Audio: creates a voice model (POST /model) whose id is then used as reference_id. Kokoro and system voices cannot be cloned: Kokoro has no cloning API." },
            "parameters": [
                { "name": "provider", "description": { "en": "elevenlabs, cartesia, or fish." }, "type": "string", "required": true },
                { "name": "sample_path", "description": { "en": "Workspace path of the sample audio file (mp3/wav, clean speech)." }, "type": "string", "required": true },
                { "name": "name", "description": { "en": "Name for the cloned voice." }, "type": "string", "required": true },
                { "name": "description", "description": { "en": "Optional description for the cloned voice." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "voice_speak",
            "description": { "en": "Speak text out loud now through the host speech (system voice or a configured host TTS voice such as Kokoro), with speed and pitch. This is playback, not a file: for an audio file use tts_synthesize." },
            "parameters": [
                { "name": "text", "description": { "en": "Text to speak." }, "type": "string", "required": true },
                { "name": "voice", "description": { "en": "Kokoro voice id to use, e.g. af_heart. Picks the matching host Kokoro config when one exists." }, "type": "string", "required": false },
                { "name": "speed", "description": { "en": "Speech speed, 0.25-4. Default is the configured default speed." }, "type": "number", "required": false },
                { "name": "pitch", "description": { "en": "Voice pitch, 0.5-2. Default is the configured default pitch." }, "type": "number", "required": false },
                { "name": "wait_for_completion", "description": { "en": "Wait until playback finishes instead of returning when it starts." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "voice_transcribe",
            "description": { "en": "Transcribe an audio file to text. Host STT uses the configured host speech-to-text config; Fish Audio uses its ASR API (needs a Fish key)." },
            "parameters": [
                { "name": "path", "description": { "en": "Workspace path of the audio file to transcribe." }, "type": "string", "required": true },
                { "name": "provider", "description": { "en": "host or fish. Default is the configured STT provider." }, "type": "string", "required": false },
                { "name": "language", "description": { "en": "Language code, e.g. en. Optional." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "audiobook_list_chapters",
            "description": { "en": "Parse an EPUB, Markdown, or text file and list its chapters (title, characters, TTS chunks) without synthesizing anything, so the cost can be checked first. PDF is not supported: Operit 3 has no PDF text extraction, so export the PDF text first." },
            "parameters": [
                { "name": "path", "description": { "en": "Workspace path of the .epub, .md, or .txt file." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "audiobook_convert",
            "description": { "en": "Convert an EPUB, Markdown, or text file to an audiobook: one audio file per chapter with the configured TTS provider, plus a manifest JSON and (for MP3) one combined file. PDF is not supported. DRM-protected EPUBs cannot be read. WAV chapters with more than one TTS chunk cannot be joined, so long books should use MP3." },
            "parameters": [
                { "name": "path", "description": { "en": "Workspace path of the .epub, .md, or .txt file." }, "type": "string", "required": true },
                { "name": "provider", "description": { "en": "TTS provider: elevenlabs, cartesia, fish, kokoro_host, kokoro_server, or system. Default is the configured default provider." }, "type": "string", "required": false },
                { "name": "voice", "description": { "en": "Voice id. Default is the configured voice for the provider." }, "type": "string", "required": false },
                { "name": "output_dir", "description": { "en": "Workspace folder for the chapter files. Default is voice_studio/<book-title>." }, "type": "string", "required": false },
                { "name": "max_chapters", "description": { "en": "Max chapters to convert, 1-500. Default is the configured audiobook max chapters." }, "type": "number", "required": false },
                { "name": "combine", "description": { "en": "Also write one combined .mp3 (MP3 only). Default is the configured audiobookCombineMp3." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "separate_stems",
            "description": { "en": "Separate an audio file into stems (vocals, drums, bass, ...). Routes: LALAL.AI cloud (license key required, async upload/split/poll/download) or the user's own local Demucs/UVR server. On-phone separation is not possible, and MVSEP/BandLab have no public API." },
            "parameters": [
                { "name": "path", "description": { "en": "Workspace path of the audio file to separate." }, "type": "string", "required": true },
                { "name": "mode", "description": { "en": "lalal or local_server. Default is the configured separation mode." }, "type": "string", "required": false },
                { "name": "stems", "description": { "en": "Comma-separated stems, e.g. vocals,drums,bass. Default is the configured separation stems." }, "type": "string", "required": false },
                { "name": "job", "description": { "en": "LALAL.AI job: stem_separator (default), voice_clean, or demuser (remove background music from voice)." }, "type": "string", "required": false },
                { "name": "noise_cancelling", "description": { "en": "Voice-clean noise level 0-2 (0 mild, 1 normal, 2 aggressive). Only for job voice_clean." }, "type": "number", "required": false },
                { "name": "poll_attempts", "description": { "en": "How many times to poll LALAL.AI for a finished job, 1-60. Default 12." }, "type": "number", "required": false },
                { "name": "poll_interval_ms", "description": { "en": "Milliseconds between LALAL.AI polls, 1000-30000. Default 5000." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "separation_options",
            "description": { "en": "Report the honest stem-separation options: which routes are ready (LALAL.AI key, local server URL), why on-phone separation cannot work, and that MVSEP and BandLab Splitter have no public API." },
            "parameters": []
        },
        {
            "name": "music_generate",
            "description": { "en": "Generate a song with ElevenLabs Music (the public-API alternative to Suno, which has no self-serve developer API). Uses the ElevenLabs key from Voice Studio settings; paid ElevenLabs plans only, about $0.15 per minute of audio. Send a prompt (lyrics can be in the prompt) or a composition_plan from music_composition_plan, not both. Writes the audio file and returns its path and media link." },
            "parameters": [
                { "name": "prompt", "description": { "en": "Song description and/or lyrics. Mutually exclusive with composition_plan." }, "type": "string", "required": false },
                { "name": "composition_plan", "description": { "en": "Composition plan JSON object from music_composition_plan (chunks for music_v2/v2_5, sections for music_v1). Mutually exclusive with prompt." }, "type": "string", "required": false },
                { "name": "model", "description": { "en": "music_v1, music_v2, or music_v2_5. Default is the configured music model." }, "type": "string", "required": false },
                { "name": "length_ms", "description": { "en": "Exact length in milliseconds, 3000-600000, prompt calls only. 0 or omitted uses the configured default, which may let the model decide." }, "type": "number", "required": false },
                { "name": "force_instrumental", "description": { "en": "No vocals. Prompt calls only. Default is the configured setting." }, "type": "boolean", "required": false },
                { "name": "output_format", "description": { "en": "auto, or an mp3, pcm, or opus format such as mp3_44100_128. Default is the configured music output format." }, "type": "string", "required": false },
                { "name": "seed", "description": { "en": "Optional integer seed for reproducible generation (music_v2)." }, "type": "number", "required": false },
                { "name": "output_path", "description": { "en": "Where to write the audio file. Default is voice_studio/music_<timestamp>.mp3 (extension follows output_format)." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "music_composition_plan",
            "description": { "en": "Draft an ElevenLabs Music composition plan from a prompt (POST /v1/music/plan, no credit cost). Returns the plan JSON; pass it to music_generate as composition_plan to fix section lengths and styles." },
            "parameters": [
                { "name": "prompt", "description": { "en": "Song description to plan from." }, "type": "string", "required": true },
                { "name": "length_ms", "description": { "en": "Target length in milliseconds, 3000-600000. Optional." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "get_voice_studio_settings",
            "description": { "en": "Show the Voice Studio settings: providers, voices, models, speed, pitch, emotion, output format, audiobook and separation options. API keys are reported only as configured yes/no, never returned." },
            "parameters": []
        },
        {
            "name": "update_voice_studio_settings",
            "description": { "en": "Change Voice Studio settings. Only the fields given are changed; every option is exposed, none is hidden. Keys are stored in the package config dir only." },
            "parameters": [
                { "name": "default_provider", "description": { "en": "elevenlabs, cartesia, fish, kokoro_host, kokoro_server, or system." }, "type": "string", "required": false },
                { "name": "elevenlabs_api_key", "description": { "en": "ElevenLabs API key (xi-api-key)." }, "type": "string", "required": false },
                { "name": "elevenlabs_model", "description": { "en": "ElevenLabs model, e.g. eleven_multilingual_v2." }, "type": "string", "required": false },
                { "name": "elevenlabs_voice", "description": { "en": "Default ElevenLabs voice id." }, "type": "string", "required": false },
                { "name": "elevenlabs_stability", "description": { "en": "ElevenLabs stability 0-1." }, "type": "number", "required": false },
                { "name": "elevenlabs_similarity", "description": { "en": "ElevenLabs similarity boost 0-1." }, "type": "number", "required": false },
                { "name": "elevenlabs_style", "description": { "en": "ElevenLabs style 0-1." }, "type": "number", "required": false },
                { "name": "elevenlabs_speaker_boost", "description": { "en": "ElevenLabs speaker boost on/off." }, "type": "boolean", "required": false },
                { "name": "cartesia_api_key", "description": { "en": "Cartesia API key." }, "type": "string", "required": false },
                { "name": "cartesia_model", "description": { "en": "Cartesia model, e.g. sonic-3." }, "type": "string", "required": false },
                { "name": "cartesia_voice", "description": { "en": "Default Cartesia voice id." }, "type": "string", "required": false },
                { "name": "cartesia_language", "description": { "en": "Cartesia language code, e.g. en." }, "type": "string", "required": false },
                { "name": "fish_api_key", "description": { "en": "Fish Audio API key." }, "type": "string", "required": false },
                { "name": "fish_model", "description": { "en": "Fish Audio model, e.g. s3-pro." }, "type": "string", "required": false },
                { "name": "fish_voice", "description": { "en": "Default Fish Audio voice model id (reference_id). Empty means the model default voice." }, "type": "string", "required": false },
                { "name": "fish_latency", "description": { "en": "Fish Audio latency: normal or balanced." }, "type": "string", "required": false },
                { "name": "kokoro_voice", "description": { "en": "Default Kokoro voice id, e.g. af_heart." }, "type": "string", "required": false },
                { "name": "kokoro_server_url", "description": { "en": "Local kokoro-fastapi base URL, e.g. http://192.168.1.10:8880. Empty means no server." }, "type": "string", "required": false },
                { "name": "kokoro_server_model", "description": { "en": "Model name sent to the Kokoro server (kokoro-fastapi expects kokoro)." }, "type": "string", "required": false },
                { "name": "default_speed", "description": { "en": "Default speech speed, 0.25-4." }, "type": "number", "required": false },
                { "name": "default_pitch", "description": { "en": "Default host-speech pitch, 0.5-2." }, "type": "number", "required": false },
                { "name": "default_emotion", "description": { "en": "Default emotion, e.g. positivity:highest (Cartesia only). Empty means none." }, "type": "string", "required": false },
                { "name": "output_format", "description": { "en": "Default audio output format: mp3 or wav." }, "type": "string", "required": false },
                { "name": "output_dir", "description": { "en": "Workspace folder audio files are written to." }, "type": "string", "required": false },
                { "name": "chunk_chars", "description": { "en": "Max characters per TTS request, 200-5000." }, "type": "number", "required": false },
                { "name": "audiobook_chapter_chars", "description": { "en": "Max characters per plain-text chapter section, 1000-20000." }, "type": "number", "required": false },
                { "name": "audiobook_max_chapters", "description": { "en": "Max chapters per audiobook run, 1-500." }, "type": "number", "required": false },
                { "name": "audiobook_combine_mp3", "description": { "en": "Also write one combined .mp3 for audiobooks (MP3 only)." }, "type": "boolean", "required": false },
                { "name": "lalal_api_key", "description": { "en": "LALAL.AI license key." }, "type": "string", "required": false },
                { "name": "separation_mode", "description": { "en": "Stem separation route: lalal or local_server." }, "type": "string", "required": false },
                { "name": "local_separation_url", "description": { "en": "Local Demucs/UVR server base URL." }, "type": "string", "required": false },
                { "name": "separation_stems", "description": { "en": "Comma-separated stems to extract, e.g. vocals,drums,bass." }, "type": "string", "required": false },
                { "name": "stt_provider", "description": { "en": "Transcription provider: host or fish." }, "type": "string", "required": false },
                { "name": "music_model", "description": { "en": "ElevenLabs Music model: music_v1, music_v2, or music_v2_5." }, "type": "string", "required": false },
                { "name": "music_length_ms", "description": { "en": "Default music length in ms, 3000-600000, or 0 to let the model decide." }, "type": "number", "required": false },
                { "name": "music_force_instrumental", "description": { "en": "Default music to instrumental (no vocals)." }, "type": "boolean", "required": false },
                { "name": "music_output_format", "description": { "en": "Music output format: auto, or an mp3, pcm, or opus format such as mp3_44100_128." }, "type": "string", "required": false }
            ]
        }
    ]
}*/

import { loadVoiceStudioConfig, normalizeVoiceStudioConfig, publicVoiceStudioConfig, saveVoiceStudioConfig, type VoiceStudioConfig, type TtsProvider, type AudioFormat } from "../config";
import { defaultRuntime, defaultHostVoiceRuntime } from "../main";
import {
  audioBase64FromResponse, builtinVoices, cartesiaTtsRequest, cloneVoiceUpload,
  defaultVoiceFor, elevenlabsTtsRequest, fishAsrUpload, fishTtsRequest, ignoredControls, keyFor, keyTestRequest,
  kokoroServerTtsRequest, listVoicesRequest, parseCartesiaVoices, parseCloneResult, parseElevenlabsVoices,
  parseFishAsr, parseFishVoices, parseKeyTest, PROVIDER_CAPS, type HttpResponse, type TtsOptions, type VoiceRuntime,
} from "../tts";
import { base64ToBytes, bytesToBase64, concatBytes } from "../bytes";
import { chunkTextForSpeech, kindForPath, planAudiobook, PDF_LIMIT, AUDIOBOOK_LIMITS } from "../epub";
import {
  LALAL_STEMS, lalalCheckRequest, lalalDeleteRequest, lalalSplitRequest, lalalUploadRequest,
  localSeparationRequest, parseLalalCheck, parseLalalTaskId, parseLalalUpload, parseLocalSeparation,
  parseStems, separationOptionsReport, separationReadiness, sleep, SEPARATION_LIMITS, type LalalJob, type LalalStem,
} from "../separation";
import { contentTypeForPath, findKokoroConfig, synthesizeViaHost, transcribeViaHost, type HostVoiceRuntime } from "../voice";
import { elevenlabsMusicPlanRequest, elevenlabsMusicRequest, musicFileExtension, parseCompositionPlan, parseMusicModel, parseMusicOutputFormat } from "../music";

function deps() {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

async function config(): Promise<VoiceStudioConfig> {
  return loadVoiceStudioConfig(deps());
}

async function wrap<TParams>(handler: (params: TParams) => Promise<unknown>, params: TParams): Promise<void> {
  try {
    complete(await handler(params));
  } catch (error) {
    complete({ success: false, message: error instanceof Error ? error.message : String(error) });
  }
}

function joinPath(dir: string, name: string): string {
  if (dir === "") return name;
  return dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`;
}

function slugify(text: string): string {
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return slug === "" ? "chapter" : slug;
}

function parseProvider(value: unknown, fallback: TtsProvider): TtsProvider {
  if (
    value === "elevenlabs" || value === "cartesia" || value === "fish" ||
    value === "kokoro_host" || value === "kokoro_server" || value === "system"
  ) return value;
  return fallback;
}

function errorMessage(response: HttpResponse): string {
  const excerpt = response.body.length > 300 ? `${response.body.slice(0, 300)}...` : response.body;
  return `HTTP ${response.status}${excerpt !== "" ? `: ${excerpt}` : ""}`;
}

async function ensureFileExists(path: string): Promise<void> {
  const found: any = await Tools.Files.exists(path);
  if (!found?.exists) throw new Error(`File not found: ${path}`);
}

async function registerAudio(path: string): Promise<string> {
  try {
    const result: any = await Tools.Media.registerFromPath({ type: "audio", path });
    return typeof result?.link === "string" ? result.link : "";
  } catch {
    return "";
  }
}

interface SynthesizedAudio {
  base64: string;
  format: AudioFormat;
  contentType: string;
  notes: string[];
}

/**
 * Synthesizes every chunk and joins the audio. MP3 frames join cleanly;
 * WAV cannot be joined, so multi-chunk WAV fails with an explanation.
 * Host providers (kokoro_host/system) go through Tools.Tts; cloud providers
 * go through their HTTP API. Returns base64 audio plus notes about any
 * control the provider ignored.
 */
async function synthesizeChunks(
  options: TtsOptions,
  chunks: string[],
  cfg: VoiceStudioConfig,
  runtime: VoiceRuntime,
  hostRuntime: HostVoiceRuntime,
): Promise<SynthesizedAudio> {
  const notes: string[] = [];
  const requestedFormat = options.outputFormat ?? cfg.outputFormat;
  let format: AudioFormat = requestedFormat;
  if (options.provider === "elevenlabs" && requestedFormat === "wav") {
    format = "mp3";
    notes.push("ElevenLabs has no WAV output, so MP3 was used instead.");
  }
  const ignored = ignoredControls(options.provider, options);
  if (ignored.length > 0) {
    notes.push(`${options.provider} ignores: ${ignored.join(", ")}. ${PROVIDER_CAPS[options.provider].note}`);
  }
  if (format === "wav" && chunks.length > 1) {
    throw new Error("WAV audio cannot be joined across TTS requests, and this text needs more than one request. Use MP3, or shorten the text to one request.");
  }
  const parts: Uint8Array[] = [];
  let contentType = format === "wav" ? "audio/wav" : "audio/mpeg";
  if (options.provider === "kokoro_host" || options.provider === "system") {
    let configId: string | undefined;
    if (options.provider === "kokoro_host") {
      const configs = await hostRuntime.listTtsConfigs();
      const match = findKokoroConfig(configs, options.voice ?? cfg.kokoroVoice);
      if (!match) throw new Error("No Kokoro host TTS config is set up. Add a Kokoro config in the host speech settings, or use kokoro_server with a local kokoro-fastapi URL.");
      configId = match.id;
    } else {
      configId = await hostRuntime.getCurrentTtsConfigId().catch(() => "");
      if (configId === "") configId = undefined;
    }
    for (const chunk of chunks) {
      const result = await synthesizeViaHost(hostRuntime, chunk, configId);
      parts.push(base64ToBytes(result.base64));
      contentType = result.contentType;
    }
    if (contentType.includes("wav") && chunks.length > 1) {
      throw new Error("The host TTS config returned WAV audio, which cannot be joined across requests. Use MP3 output or shorten the text to one request.");
    }
  } else {
    const key = keyFor(cfg, options.provider);
    if ((options.provider === "elevenlabs" || options.provider === "cartesia" || options.provider === "fish") && key === "") {
      throw new Error(`No ${options.provider} key is configured. Add one in Voice Studio settings first.`);
    }
    if (options.provider === "kokoro_server" && cfg.kokoroServerUrl === "") {
      throw new Error("No Kokoro server URL is configured. Add the local kokoro-fastapi base URL in Voice Studio settings first.");
    }
    for (const chunk of chunks) {
      const built = buildChunkRequest(options.provider, { ...options, text: chunk, outputFormat: format }, cfg);
      const response = await runtime.http(built);
      if (!response.ok) throw new Error(`${options.provider} synthesis failed: ${errorMessage(response)}`);
      const audio = audioBase64FromResponse(response);
      if (!audio) throw new Error(`${options.provider} returned no audio.`);
      parts.push(base64ToBytes(audio));
    }
  }
  return { base64: bytesToBase64(concatBytes(parts)), format, contentType, notes };
}

function buildChunkRequest(provider: TtsProvider, options: TtsOptions, cfg: VoiceStudioConfig): { url: string; method: "GET" | "POST"; headers?: Record<string, string>; body?: string; responseType?: "arraybuffer" | "text" | "json" } {
  if (provider === "elevenlabs") return elevenlabsTtsRequest(options, cfg);
  if (provider === "cartesia") return cartesiaTtsRequest(options, cfg);
  if (provider === "fish") return fishTtsRequest(options, cfg);
  if (provider === "kokoro_server") return kokoroServerTtsRequest(options, cfg);
  throw new Error(`Provider ${provider} is not a cloud provider.`);
}

async function synthesizeTool(params: {
  text: string; provider?: string; voice?: string; model?: string; speed?: number; pitch?: number;
  emotion?: string; language?: string; output_format?: string; output_path?: string;
}): Promise<unknown> {
  if (typeof params.text !== "string" || params.text.trim() === "") throw new Error("text is required");
  const cfg = await config();
  const provider = parseProvider(params.provider, cfg.defaultProvider);
  const format: AudioFormat = params.output_format === "wav" ? "wav" : params.output_format === "mp3" ? "mp3" : cfg.outputFormat;
  const options: TtsOptions = {
    text: params.text,
    provider,
    voice: params.voice,
    model: params.model,
    speed: params.speed,
    pitch: params.pitch,
    emotion: params.emotion,
    language: params.language,
    outputFormat: format,
  };
  const chunks = chunkTextForSpeech(params.text, cfg.chunkChars);
  const runtime = defaultRuntime();
  const hostRuntime = defaultHostVoiceRuntime();
  const result = await synthesizeChunks(options, chunks, cfg, runtime, hostRuntime);
  const ext = result.format;
  const outputPath = params.output_path && params.output_path.trim() !== ""
    ? params.output_path.trim()
    : joinPath(cfg.outputDir, `tts_${Date.now()}.${ext}`);
  await Tools.Files.writeBinary(outputPath, result.base64);
  const link = await registerAudio(outputPath);
  const voiceLabel = options.voice ?? defaultVoiceFor(cfg, provider);
  const lines = [
    `Synthesized ${params.text.length} characters (${chunks.length} request(s)) with ${provider}${voiceLabel !== "" ? `, voice ${voiceLabel}` : ""} and wrote ${outputPath}.`,
  ];
  if (link !== "") lines.push(`Audio link: ${link}`);
  for (const note of result.notes) lines.push(`Note: ${note}`);
  return { success: true, results: lines.join("\n"), output_path: outputPath, audio_link: link, provider, chunks: chunks.length, format: result.format, notes: result.notes };
}

async function listVoicesTool(params: { provider?: string }): Promise<unknown> {
  const cfg = await config();
  const provider = parseProvider(params.provider, cfg.defaultProvider);
  if (provider === "kokoro_host" || provider === "kokoro_server") {
    const voices = builtinVoices(provider);
    return {
      success: true,
      results: `Kokoro voices (${voices.length}, built-in catalog from the host TTS catalog):\n${voices.map((v) => `${v.id} - ${v.name} (${v.description})`).join("\n")}\nKokoro has no cloud API: these run through the host TTS config or a local kokoro-fastapi server.`,
      voices,
    };
  }
  if (provider === "system") {
    const hostRuntime = defaultHostVoiceRuntime();
    const configs = await hostRuntime.listTtsConfigs();
    const lines = configs.map((c) => `${c.id} - ${c.name} (${c.providerType}, voice ${c.voice})`);
    return {
      success: true,
      results: configs.length === 0 ? "No host speech configs are set up." : `Host speech configs:\n${lines.join("\n")}`,
      voices: configs,
    };
  }
  const key = keyFor(cfg, provider);
  const request = listVoicesRequest(provider, cfg);
  if (key !== "" && request) {
    const response = await defaultRuntime().http(request);
    if (response.ok) {
      const voices =
        provider === "elevenlabs" ? parseElevenlabsVoices(response.body)
        : provider === "cartesia" ? parseCartesiaVoices(response.body)
        : parseFishVoices(response.body);
      return {
        success: true,
        results: `${provider} voices (${voices.length}, live):\n${voices.map((v) => `${v.id} - ${v.name} (${v.description})`).join("\n")}`,
        voices,
      };
    }
    const builtin = builtinVoices(provider);
    return {
      success: true,
      results: `Live ${provider} voice list failed (${errorMessage(response)}). Built-in catalog (${builtin.length}):\n${builtin.map((v) => `${v.id} - ${v.name}`).join("\n")}${provider === "fish" ? "\nFish Audio has no built-in voice list: its voices live in the library API and need a working key." : ""}`,
      voices: builtin,
      live_error: errorMessage(response),
    };
  }
  const builtin = builtinVoices(provider);
  if (provider === "fish") {
    return {
      success: true,
      results: "Fish Audio has no built-in voice list: its voices live in the library API (GET /model) and need a key. Configure a Fish Audio key in Voice Studio settings, then list again.",
      voices: [],
    };
  }
  return {
    success: true,
    results: `${provider} voices (${builtin.length}, built-in catalog; no key configured, so the live list was not fetched):\n${builtin.map((v) => `${v.id} - ${v.name} (${v.description})`).join("\n")}`,
    voices: builtin,
  };
}

async function testKeyTool(params: { provider?: string }): Promise<unknown> {
  const cfg = await config();
  const provider = parseProvider(params.provider, cfg.defaultProvider);
  if (provider === "kokoro_host" || provider === "system") {
    const hostRuntime = defaultHostVoiceRuntime();
    const configs = await hostRuntime.listTtsConfigs();
    if (provider === "kokoro_host") {
      const match = configs.find((c) => c.providerType === "KOKORO_TTS");
      return { success: true, results: match ? `Kokoro host config found (${match.name}, voice ${match.voice}). No key needed.` : "No Kokoro host TTS config is set up. Add one in the host speech settings." };
    }
    return { success: true, results: `System/host speech needs no key (${configs.length} host config(s) set up).` };
  }
  if (provider === "kokoro_server") {
    if (cfg.kokoroServerUrl === "") throw new Error("No Kokoro server URL is configured. Add the local kokoro-fastapi base URL in Voice Studio settings first.");
    const request = keyTestRequest(provider, cfg);
    if (!request) throw new Error("Kokoro server key test could not be built.");
    const response = await defaultRuntime().http(request);
    return { success: response.ok, results: parseKeyTest(provider, response) };
  }
  const key = keyFor(cfg, provider);
  if (key === "") throw new Error(`No ${provider} key is configured. Add one in Voice Studio settings first.`);
  const request = keyTestRequest(provider, cfg);
  if (!request) throw new Error(`No key test exists for ${provider}.`);
  const response = await defaultRuntime().http(request);
  return { success: response.ok, results: parseKeyTest(provider, response) };
}

async function cloneVoiceTool(params: { provider: string; sample_path: string; name: string; description?: string }): Promise<unknown> {
  const cfg = await config();
  const provider = params.provider;
  if (provider !== "elevenlabs" && provider !== "cartesia" && provider !== "fish") {
    throw new Error(`Voice cloning is supported for elevenlabs, cartesia, and fish only. ${provider} cannot be cloned (Kokoro has no cloning API; system voices are host configs).`);
  }
  if (typeof params.sample_path !== "string" || params.sample_path.trim() === "") throw new Error("sample_path is required");
  if (typeof params.name !== "string" || params.name.trim() === "") throw new Error("name is required");
  await ensureFileExists(params.sample_path.trim());
  const key = keyFor(cfg, provider);
  if (key === "") throw new Error(`No ${provider} key is configured. Add one in Voice Studio settings first.`);
  const upload = cloneVoiceUpload(provider, cfg, params.sample_path.trim(), params.name.trim(), params.description);
  if (!upload) throw new Error(`Cloning is not supported for ${provider}.`);
  const response = await defaultRuntime().upload(upload);
  if (!response.ok) throw new Error(`${provider} voice cloning failed: ${errorMessage(response)}`);
  const voiceId = parseCloneResult(provider, response);
  const extra = provider === "cartesia" ? " Note: Cartesia cloning needs a paid plan." : provider === "elevenlabs" ? " Note: use at least ~1 minute of clean speech for a good clone." : "";
  return {
    success: true,
    results: `Cloned voice "${params.name.trim()}" with ${provider}${voiceId ? ` (new voice id: ${voiceId})` : " (the provider did not return a voice id; check the provider dashboard)"}.${extra}`,
    voice_id: voiceId,
  };
}

async function speakTool(params: { text: string; voice?: string; speed?: number; pitch?: number; wait_for_completion?: boolean }): Promise<unknown> {
  if (typeof params.text !== "string" || params.text.trim() === "") throw new Error("text is required");
  const cfg = await config();
  const hostRuntime = defaultHostVoiceRuntime();
  let configId: string | undefined;
  if (params.voice) {
    const configs = await hostRuntime.listTtsConfigs();
    const match = findKokoroConfig(configs, params.voice);
    if (!match) throw new Error(`No host Kokoro config for voice ${params.voice}. Add a Kokoro host config first, or use tts_synthesize with provider kokoro_server.`);
    configId = match.id;
  }
  const result = await hostRuntime.speak({
    text: params.text,
    ...(configId ? { configId } : {}),
    speed: params.speed ?? cfg.defaultSpeed,
    pitch: params.pitch ?? cfg.defaultPitch,
    waitForCompletion: params.wait_for_completion === true,
  });
  return {
    success: true,
    results: `Speaking via host TTS (${result.providerType || "host voice"}), speed ${result.speed}, pitch ${result.pitch}, started: ${result.started}.`,
    ...result,
  };
}

async function transcribeTool(params: { path: string; provider?: string; language?: string }): Promise<unknown> {
  if (typeof params.path !== "string" || params.path.trim() === "") throw new Error("path is required");
  const cfg = await config();
  const provider = params.provider === "fish" ? "fish" : params.provider === "host" ? "host" : cfg.sttProvider;
  await ensureFileExists(params.path.trim());
  if (provider === "fish") {
    if (cfg.fishApiKey === "") throw new Error("No Fish Audio key is configured. Add one in Voice Studio settings first, or use provider host.");
    const upload = fishAsrUpload(cfg, params.path.trim(), params.language);
    const response = await defaultRuntime().upload(upload);
    if (!response.ok) throw new Error(`Fish Audio transcription failed: ${errorMessage(response)}`);
    const text = parseFishAsr(response.body);
    if (text === null) throw new Error("Fish Audio returned a response without transcript text.");
    return { success: true, results: text, text, provider: "fish" };
  }
  const binary: any = await Tools.Files.readBinary(params.path.trim());
  const base64 = typeof binary?.contentBase64 === "string" ? binary.contentBase64 : "";
  if (base64 === "") throw new Error(`Could not read audio bytes from ${params.path.trim()}.`);
  const text = await transcribeViaHost(defaultHostVoiceRuntime(), base64, params.path.trim().split("/").pop() || "audio.mp3", contentTypeForPath(params.path.trim()), params.language);
  return { success: true, results: text, text, provider: "host" };
}

async function readBookFile(path: string): Promise<{ text: string | null; bytes: Uint8Array | null }> {
  const kind = kindForPath(path);
  if (kind === "pdf") throw new Error(PDF_LIMIT);
  if (kind === "epub") {
    const binary: any = await Tools.Files.readBinary(path);
    const base64 = typeof binary?.contentBase64 === "string" ? binary.contentBase64 : "";
    if (base64 === "") throw new Error(`Could not read EPUB bytes from ${path}.`);
    return { text: null, bytes: base64ToBytes(base64) };
  }
  const read: any = await Tools.Files.read(path);
  const text = typeof read === "string" ? read : String(read?.content ?? "");
  return { text, bytes: null };
}

async function listChaptersTool(params: { path: string }): Promise<unknown> {
  if (typeof params.path !== "string" || params.path.trim() === "") throw new Error("path is required");
  const cfg = await config();
  const file = await readBookFile(params.path.trim());
  const plan = planAudiobook(params.path.trim(), file.text, file.bytes, cfg.chunkChars, cfg.audiobookChapterChars);
  const lines = plan.chapters.map((c) => `${c.index}. ${c.title} (${c.chars.toLocaleString()} chars, ${chunkTextForSpeech(c.text, cfg.chunkChars).length} TTS chunk(s))`);
  return {
    success: true,
    results: `"${plan.title}" (${plan.sourceKind}): ${plan.chapters.length} chapter(s), ${plan.totalChars.toLocaleString()} characters, ${plan.totalChunks} TTS chunk(s) at ${cfg.chunkChars} chars per request.\n${lines.join("\n")}\n${plan.limits}`,
    title: plan.title,
    chapters: plan.chapters.map((c) => ({ index: c.index, title: c.title, chars: c.chars, chunks: chunkTextForSpeech(c.text, cfg.chunkChars).length })),
    total_chars: plan.totalChars,
    total_chunks: plan.totalChunks,
  };
}

async function convertAudiobookTool(params: {
  path: string; provider?: string; voice?: string; output_dir?: string; max_chapters?: number; combine?: boolean;
}): Promise<unknown> {
  if (typeof params.path !== "string" || params.path.trim() === "") throw new Error("path is required");
  const cfg = await config();
  const provider = parseProvider(params.provider, cfg.defaultProvider);
  const file = await readBookFile(params.path.trim());
  const plan = planAudiobook(params.path.trim(), file.text, file.bytes, cfg.chunkChars, cfg.audiobookChapterChars);
  const maxChapters = params.max_chapters !== undefined
    ? Math.min(500, Math.max(1, Math.floor(params.max_chapters)))
    : cfg.audiobookMaxChapters;
  const chapters = plan.chapters.slice(0, maxChapters);
  const outputDir = params.output_dir && params.output_dir.trim() !== ""
    ? params.output_dir.trim()
    : joinPath(cfg.outputDir, slugify(plan.title));
  const combine = params.combine !== undefined ? params.combine === true : cfg.audiobookCombineMp3;
  const runtime = defaultRuntime();
  const hostRuntime = defaultHostVoiceRuntime();
  const options: TtsOptions = { text: "", provider, voice: params.voice, outputFormat: cfg.outputFormat };
  const format: AudioFormat = provider === "elevenlabs" && cfg.outputFormat === "wav" ? "mp3" : cfg.outputFormat;
  if (format === "wav") {
    const multi = chapters.some((c) => chunkTextForSpeech(c.text, cfg.chunkChars).length > 1);
    if (multi) throw new Error("WAV audio cannot be joined across TTS requests, and at least one chapter needs more than one request. Use MP3 output (the default) for this audiobook.");
  }
  const files: { chapter: number; title: string; path: string; link: string; chunks: number }[] = [];
  const chapterBytes: Uint8Array[] = [];
  const notes = new Set<string>();
  let totalChunks = 0;
  for (const chapter of chapters) {
    const chunks = chunkTextForSpeech(chapter.text, cfg.chunkChars);
    totalChunks += chunks.length;
    const result = await synthesizeChunks({ ...options, text: chapter.text }, chunks, cfg, runtime, hostRuntime);
    for (const note of result.notes) notes.add(note);
    const fileName = `ch${String(chapter.index).padStart(2, "0")}_${slugify(chapter.title)}.${result.format}`;
    const chapterPath = joinPath(outputDir, fileName);
    await Tools.Files.writeBinary(chapterPath, result.base64);
    chapterBytes.push(base64ToBytes(result.base64));
    const link = await registerAudio(chapterPath);
    files.push({ chapter: chapter.index, title: chapter.title, path: chapterPath, link, chunks: chunks.length });
  }
  let combinedPath = "";
  let combinedLink = "";
  if (combine && format === "mp3" && chapterBytes.length > 0) {
    combinedPath = joinPath(outputDir, `${slugify(plan.title)}_complete.mp3`);
    await Tools.Files.writeBinary(combinedPath, bytesToBase64(concatBytes(chapterBytes)));
    combinedLink = await registerAudio(combinedPath);
  }
  const manifest = {
    title: plan.title,
    source: params.path.trim(),
    source_kind: plan.sourceKind,
    provider,
    voice: options.voice ?? defaultVoiceFor(cfg, provider),
    format,
    chapters: files,
    combined_path: combinedPath,
    total_chars: plan.totalChars,
    total_chunks: totalChunks,
    created_at: new Date().toISOString(),
    limits: AUDIOBOOK_LIMITS,
  };
  const manifestPath = joinPath(outputDir, "audiobook.json");
  await Tools.Files.write(manifestPath, JSON.stringify(manifest, null, 2));
  const lines = [
    `Audiobook "${plan.title}": ${files.length} chapter(s), ${totalChunks} TTS chunk(s), ${plan.totalChars.toLocaleString()} characters, via ${provider}, written to ${outputDir}.`,
    `Manifest: ${manifestPath}`,
  ];
  if (combinedPath !== "") lines.push(`Combined MP3: ${combinedPath}${combinedLink !== "" ? ` (${combinedLink})` : ""}`);
  if (plan.chapters.length > chapters.length) lines.push(`Note: only the first ${chapters.length} of ${plan.chapters.length} chapters were converted (max_chapters ${maxChapters}).`);
  for (const note of notes) lines.push(`Note: ${note}`);
  return { success: true, results: lines.join("\n"), manifest_path: manifestPath, combined_path: combinedPath, combined_link: combinedLink, files, total_chunks: totalChunks };
}

async function separateStemsTool(params: {
  path: string; mode?: string; stems?: string; job?: string; noise_cancelling?: number;
  poll_attempts?: number; poll_interval_ms?: number;
}): Promise<unknown> {
  if (typeof params.path !== "string" || params.path.trim() === "") throw new Error("path is required");
  const cfg = await config();
  await ensureFileExists(params.path.trim());
  const mode = params.mode === "local_server" ? "local_server" : params.mode === "lalal" ? "lalal" : cfg.separationMode;
  const stems = parseStems(params.stems ?? cfg.separationStems);
  if (stems.length === 0) throw new Error("No stems requested. Give stems like vocals,drums,bass.");
  const readiness = separationReadiness({ ...cfg, separationMode: mode });
  if (!readiness.ready) throw new Error(readiness.reason);
  const runtime = defaultRuntime();
  const baseName = (params.path.trim().split("/").pop() || "audio").replace(/\.[^.]+$/, "");
  const outputDir = joinPath(cfg.outputDir, `separation_${slugify(baseName)}_${Date.now()}`);
  const files: { stem: string; path: string; link: string }[] = [];
  if (mode === "local_server") {
    const response = await runtime.upload(localSeparationRequest(cfg, params.path.trim(), stems));
    if (!response.ok) throw new Error(`Local separation server failed: ${errorMessage(response)}`);
    const parsed = parseLocalSeparation(response.body);
    if (Object.keys(parsed.stems).length === 0) {
      throw new Error(`The local server did not answer with the documented contract {"stems": {"<name>": "<base64 or https URL>"}}. Raw reply (first 500 chars): ${parsed.rawBody.slice(0, 500)}`);
    }
    for (const stem of stems) {
      const value = parsed.stems[stem];
      if (!value) continue;
      let base64: string;
      if (value.startsWith("http")) {
        const download = await runtime.http({ url: value, method: "GET", responseType: "arraybuffer" });
        if (!download.ok) throw new Error(`Downloading the ${stem} stem failed: ${errorMessage(download)}`);
        const audio = audioBase64FromResponse(download);
        if (!audio) throw new Error(`No audio bytes for the ${stem} stem.`);
        base64 = audio;
      } else {
        base64 = value;
      }
      const stemPath = joinPath(outputDir, `${slugify(baseName)}_${stem}.mp3`);
      await Tools.Files.writeBinary(stemPath, base64);
      files.push({ stem, path: stemPath, link: await registerAudio(stemPath) });
    }
    if (files.length === 0) throw new Error(`The local server returned stems, but none matched the requested stems (${stems.join(", ")}). It returned: ${Object.keys(parsed.stems).join(", ")}.`);
    return { success: true, results: `Separated ${params.path.trim()} on the local server (${cfg.localSeparationUrl}) into ${files.length} stem(s): ${files.map((f) => `${f.stem} -> ${f.path}`).join(", ")}.`, files };
  }
  // LALAL.AI cloud flow: upload once, one split task per stem, poll, download, delete.
  const uploadResponse = await runtime.upload(lalalUploadRequest(cfg, params.path.trim()));
  if (!uploadResponse.ok) throw new Error(`LALAL.AI upload failed: ${errorMessage(uploadResponse)}`);
  const sourceId = parseLalalUpload(uploadResponse.body);
  if (!sourceId) throw new Error(`LALAL.AI upload did not return a source id. Reply: ${uploadResponse.body.slice(0, 300)}`);
  const jobName = params.job === "voice_clean" ? "voice_clean" : params.job === "demuser" ? "demuser" : "stem_separator";
  const pollAttempts = params.poll_attempts !== undefined ? Math.min(60, Math.max(1, Math.floor(params.poll_attempts))) : 12;
  const pollInterval = params.poll_interval_ms !== undefined ? Math.min(30000, Math.max(1000, Math.floor(params.poll_interval_ms))) : 5000;
  try {
    const wanted = jobName === "stem_separator" ? stems : [jobName === "voice_clean" ? "voice" : "music"];
    if (jobName === "stem_separator") {
      const bad = stems.filter((s) => (LALAL_STEMS as readonly string[]).indexOf(s) === -1);
      if (bad.length > 0) throw new Error(`LALAL.AI stem separator does not know these stems: ${bad.join(", ")}. Known stems: ${LALAL_STEMS.join(", ")}.`);
    }
    for (const stem of wanted) {
      const job: LalalJob = jobName === "stem_separator"
        ? { kind: "stem_separator", stem: stem as LalalStem }
        : jobName === "voice_clean"
          ? { kind: "voice_clean", noiseCancelling: params.noise_cancelling === 0 || params.noise_cancelling === 1 || params.noise_cancelling === 2 ? params.noise_cancelling : 1 }
          : { kind: "demuser" };
      const splitResponse = await runtime.http(lalalSplitRequest(cfg, sourceId, job));
      if (!splitResponse.ok) throw new Error(`LALAL.AI split failed for ${stem}: ${errorMessage(splitResponse)}`);
      const taskId = parseLalalTaskId(splitResponse.body);
      if (!taskId) throw new Error(`LALAL.AI split did not return a task id for ${stem}. Reply: ${splitResponse.body.slice(0, 300)}`);
      let done: { stems: Record<string, string> } | null = null;
      let lastError: string | null = null;
      for (let attempt = 0; attempt < pollAttempts; attempt++) {
        if (attempt > 0) await sleep(pollInterval);
        const check = await runtime.http(lalalCheckRequest(cfg, taskId));
        if (!check.ok) throw new Error(`LALAL.AI status check failed: ${errorMessage(check)}`);
        const parsed = parseLalalCheck(check.body);
        if (parsed.state === "success") { done = parsed; break; }
        if (parsed.state === "error") { lastError = parsed.error ?? "LALAL.AI reported an error."; break; }
      }
      if (!done) throw new Error(lastError ?? `LALAL.AI did not finish the ${stem} stem within ${pollAttempts} poll(s). The source file stays on LALAL.AI; check its dashboard or run separate_stems again.`);
      const url = done.stems[stem] ?? done.stems.vocals ?? Object.values(done.stems)[0];
      if (!url) throw new Error(`LALAL.AI finished the ${stem} job but returned no download URL.`);
      const download = await runtime.http({ url, method: "GET", responseType: "arraybuffer" });
      if (!download.ok) throw new Error(`Downloading the ${stem} stem failed: ${errorMessage(download)}`);
      const audio = audioBase64FromResponse(download);
      if (!audio) throw new Error(`No audio bytes for the ${stem} stem.`);
      const ext = /\.wav(\?|$)/i.test(url) ? "wav" : /\.flac(\?|$)/i.test(url) ? "flac" : "mp3";
      const stemPath = joinPath(outputDir, `${slugify(baseName)}_${stem}.${ext}`);
      await Tools.Files.writeBinary(stemPath, audio);
      files.push({ stem, path: stemPath, link: await registerAudio(stemPath) });
    }
  } finally {
    await runtime.http(lalalDeleteRequest(cfg, sourceId)).catch(() => undefined);
  }
  return {
    success: true,
    results: `Separated ${params.path.trim()} with LALAL.AI (${jobName}) into ${files.length} stem(s): ${files.map((f) => `${f.stem} -> ${f.path}`).join(", ")}. The source file was deleted from LALAL.AI. ${SEPARATION_LIMITS}`,
    files,
  };
}

async function separationOptionsTool(): Promise<unknown> {
  const cfg = await config();
  return { success: true, results: separationOptionsReport(cfg), ...separationReadiness(cfg) };
}

async function musicGenerateTool(params: {
  prompt?: string; composition_plan?: string; model?: string; length_ms?: number;
  force_instrumental?: boolean; output_format?: string; seed?: number; output_path?: string;
}): Promise<unknown> {
  const cfg = await config();
  if (cfg.elevenlabsApiKey === "") throw new Error("No ElevenLabs key is configured. Add one in Voice Studio settings first; music generation uses the same key as ElevenLabs TTS and needs a paid ElevenLabs plan.");
  const plan = parseCompositionPlan(params.composition_plan);
  const request = elevenlabsMusicRequest({
    prompt: params.prompt,
    compositionPlan: plan,
    model: params.model,
    lengthMs: params.length_ms,
    forceInstrumental: params.force_instrumental,
    outputFormat: params.output_format,
    seed: params.seed,
  }, cfg);
  const response = await defaultRuntime().http(request);
  if (!response.ok) {
    throw new Error(`ElevenLabs Music failed (${errorMessage(response)}). Music needs a paid ElevenLabs plan; check the key in Voice Studio settings.`);
  }
  const base64 = audioBase64FromResponse(response);
  if (base64 === null || base64 === "") throw new Error("ElevenLabs Music returned no audio.");
  const model = parseMusicModel(params.model, cfg.musicModel);
  const outputFormat = parseMusicOutputFormat(params.output_format, cfg.musicOutputFormat);
  const ext = musicFileExtension(outputFormat);
  const outputPath = params.output_path && params.output_path.trim() !== ""
    ? params.output_path.trim()
    : joinPath(cfg.outputDir, `music_${Date.now()}.${ext}`);
  await Tools.Files.writeBinary(outputPath, base64);
  const link = await registerAudio(outputPath);
  const lines = [
    `Generated music with ElevenLabs ${model} (${outputFormat}) and wrote ${outputPath}. Suno has no public API, so this is the callable song route.`,
  ];
  if (link !== "") lines.push(`Audio link: ${link}`);
  return { success: true, results: lines.join("\n"), output_path: outputPath, audio_link: link, provider: "elevenlabs_music", model, output_format: outputFormat };
}

async function musicPlanTool(params: { prompt: string; length_ms?: number }): Promise<unknown> {
  const cfg = await config();
  if (cfg.elevenlabsApiKey === "") throw new Error("No ElevenLabs key is configured. Add one in Voice Studio settings first.");
  const response = await defaultRuntime().http(elevenlabsMusicPlanRequest(params.prompt, params.length_ms, cfg));
  if (!response.ok) throw new Error(`ElevenLabs Music plan failed (${errorMessage(response)}).`);
  let plan: unknown;
  try {
    plan = JSON.parse(response.body);
  } catch {
    throw new Error("ElevenLabs Music plan returned non-JSON: " + response.body.slice(0, 200));
  }
  return {
    success: true,
    results: "Composition plan drafted at no credit cost. Pass it to music_generate as composition_plan.\n" + JSON.stringify(plan, null, 2),
    composition_plan: plan,
  };
}

async function getSettingsTool(): Promise<unknown> {
  const cfg = await config();
  const pub = publicVoiceStudioConfig(cfg);
  return { success: true, results: JSON.stringify(pub, null, 2), ...pub };
}

async function updateSettingsTool(params: Record<string, unknown>): Promise<unknown> {
  const d = deps();
  const cfg = await config();
  const overrides: Record<string, unknown> = {};
  const map: [string, string][] = [
    ["default_provider", "defaultProvider"],
    ["elevenlabs_api_key", "elevenlabsApiKey"],
    ["elevenlabs_model", "elevenlabsModel"],
    ["elevenlabs_voice", "elevenlabsVoice"],
    ["elevenlabs_stability", "elevenlabsStability"],
    ["elevenlabs_similarity", "elevenlabsSimilarity"],
    ["elevenlabs_style", "elevenlabsStyle"],
    ["elevenlabs_speaker_boost", "elevenlabsSpeakerBoost"],
    ["cartesia_api_key", "cartesiaApiKey"],
    ["cartesia_model", "cartesiaModel"],
    ["cartesia_voice", "cartesiaVoice"],
    ["cartesia_language", "cartesiaLanguage"],
    ["fish_api_key", "fishApiKey"],
    ["fish_model", "fishModel"],
    ["fish_voice", "fishVoice"],
    ["fish_latency", "fishLatency"],
    ["kokoro_voice", "kokoroVoice"],
    ["kokoro_server_url", "kokoroServerUrl"],
    ["kokoro_server_model", "kokoroServerModel"],
    ["default_speed", "defaultSpeed"],
    ["default_pitch", "defaultPitch"],
    ["default_emotion", "defaultEmotion"],
    ["output_format", "outputFormat"],
    ["output_dir", "outputDir"],
    ["chunk_chars", "chunkChars"],
    ["audiobook_chapter_chars", "audiobookChapterChars"],
    ["audiobook_max_chapters", "audiobookMaxChapters"],
    ["audiobook_combine_mp3", "audiobookCombineMp3"],
    ["lalal_api_key", "lalalApiKey"],
    ["separation_mode", "separationMode"],
    ["local_separation_url", "localSeparationUrl"],
    ["separation_stems", "separationStems"],
    ["stt_provider", "sttProvider"],
    ["music_model", "musicModel"],
    ["music_length_ms", "musicLengthMs"],
    ["music_force_instrumental", "musicForceInstrumental"],
    ["music_output_format", "musicOutputFormat"],
  ];
  for (const [param, key] of map) {
    if (params[param] !== undefined) overrides[key] = params[param];
  }
  const next = normalizeVoiceStudioConfig({ ...cfg, ...overrides });
  await saveVoiceStudioConfig(d, next);
  const pub = publicVoiceStudioConfig(next);
  return { success: true, results: "Voice Studio settings saved. Keys are reported only as configured yes/no.", ...pub };
}

exports.tts_synthesize = (params: { text: string; provider?: string; voice?: string; model?: string; speed?: number; pitch?: number; emotion?: string; language?: string; output_format?: string; output_path?: string }) => wrap(synthesizeTool, params);
exports.tts_list_voices = (params: { provider?: string }) => wrap(listVoicesTool, params);
exports.tts_test_key = (params: { provider?: string }) => wrap(testKeyTool, params);
exports.tts_clone_voice = (params: { provider: string; sample_path: string; name: string; description?: string }) => wrap(cloneVoiceTool, params);
exports.voice_speak = (params: { text: string; voice?: string; speed?: number; pitch?: number; wait_for_completion?: boolean }) => wrap(speakTool, params);
exports.voice_transcribe = (params: { path: string; provider?: string; language?: string }) => wrap(transcribeTool, params);
exports.audiobook_list_chapters = (params: { path: string }) => wrap(listChaptersTool, params);
exports.audiobook_convert = (params: { path: string; provider?: string; voice?: string; output_dir?: string; max_chapters?: number; combine?: boolean }) => wrap(convertAudiobookTool, params);
exports.separate_stems = (params: { path: string; mode?: string; stems?: string; job?: string; noise_cancelling?: number; poll_attempts?: number; poll_interval_ms?: number }) => wrap(separateStemsTool, params);
exports.separation_options = () => wrap(separationOptionsTool, undefined as never);
exports.music_generate = (params: { prompt?: string; composition_plan?: string; model?: string; length_ms?: number; force_instrumental?: boolean; output_format?: string; seed?: number; output_path?: string }) => wrap(musicGenerateTool, params);
exports.music_composition_plan = (params: { prompt: string; length_ms?: number }) => wrap(musicPlanTool, params);
exports.get_voice_studio_settings = () => wrap(getSettingsTool, undefined as never);
exports.update_voice_studio_settings = (params: Record<string, unknown>) => wrap(updateSettingsTool, params);
