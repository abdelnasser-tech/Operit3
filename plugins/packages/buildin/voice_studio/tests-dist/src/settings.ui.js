"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = Settings;
/**
 * Settings screen: every Voice Studio option is exposed, none is hidden.
 * Keys are shown here (the user's own on-device settings screen) and stored
 * in the package config dir only. The get_voice_studio_settings tool, by
 * contrast, reports keys only as configured yes/no and never returns them.
 */
function Settings(ctx) {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [defaultProvider, setDefaultProvider] = ctx.useState("default-provider", "elevenlabs");
    const [elevenlabsApiKey, setElevenlabsApiKey] = ctx.useState("elevenlabs-api-key", "");
    const [elevenlabsModel, setElevenlabsModel] = ctx.useState("elevenlabs-model", "eleven_multilingual_v2");
    const [elevenlabsVoice, setElevenlabsVoice] = ctx.useState("elevenlabs-voice", "21m00Tcm4TlvDq8ikWAM");
    const [elevenlabsStability, setElevenlabsStability] = ctx.useState("elevenlabs-stability", "0.5");
    const [elevenlabsSimilarity, setElevenlabsSimilarity] = ctx.useState("elevenlabs-similarity", "0.75");
    const [elevenlabsStyle, setElevenlabsStyle] = ctx.useState("elevenlabs-style", "0");
    const [elevenlabsSpeakerBoost, setElevenlabsSpeakerBoost] = ctx.useState("elevenlabs-speaker-boost", true);
    const [cartesiaApiKey, setCartesiaApiKey] = ctx.useState("cartesia-api-key", "");
    const [cartesiaModel, setCartesiaModel] = ctx.useState("cartesia-model", "sonic-3");
    const [cartesiaVoice, setCartesiaVoice] = ctx.useState("cartesia-voice", "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4");
    const [cartesiaLanguage, setCartesiaLanguage] = ctx.useState("cartesia-language", "en");
    const [fishApiKey, setFishApiKey] = ctx.useState("fish-api-key", "");
    const [fishModel, setFishModel] = ctx.useState("fish-model", "s3-pro");
    const [fishVoice, setFishVoice] = ctx.useState("fish-voice", "");
    const [fishLatency, setFishLatency] = ctx.useState("fish-latency", "normal");
    const [kokoroVoice, setKokoroVoice] = ctx.useState("kokoro-voice", "af_heart");
    const [kokoroServerUrl, setKokoroServerUrl] = ctx.useState("kokoro-server-url", "");
    const [kokoroServerModel, setKokoroServerModel] = ctx.useState("kokoro-server-model", "kokoro");
    const [defaultSpeed, setDefaultSpeed] = ctx.useState("default-speed", "1");
    const [defaultPitch, setDefaultPitch] = ctx.useState("default-pitch", "1");
    const [defaultEmotion, setDefaultEmotion] = ctx.useState("default-emotion", "");
    const [outputFormat, setOutputFormat] = ctx.useState("output-format", "mp3");
    const [outputDir, setOutputDir] = ctx.useState("output-dir", "voice_studio");
    const [chunkChars, setChunkChars] = ctx.useState("chunk-chars", "2000");
    const [audiobookChapterChars, setAudiobookChapterChars] = ctx.useState("audiobook-chapter-chars", "8000");
    const [audiobookMaxChapters, setAudiobookMaxChapters] = ctx.useState("audiobook-max-chapters", "100");
    const [audiobookCombineMp3, setAudiobookCombineMp3] = ctx.useState("audiobook-combine-mp3", true);
    const [lalalApiKey, setLalalApiKey] = ctx.useState("lalal-api-key", "");
    const [separationMode, setSeparationMode] = ctx.useState("separation-mode", "lalal");
    const [localSeparationUrl, setLocalSeparationUrl] = ctx.useState("local-separation-url", "");
    const [separationStems, setSeparationStems] = ctx.useState("separation-stems", "vocals,drum,bass");
    const [sttProvider, setSttProvider] = ctx.useState("stt-provider", "host");
    const [musicModel, setMusicModel] = ctx.useState("music-model", "music_v2");
    const [musicLengthMs, setMusicLengthMs] = ctx.useState("music-length-ms", "0");
    const [musicForceInstrumental, setMusicForceInstrumental] = ctx.useState("music-force-instrumental", false);
    const [musicOutputFormat, setMusicOutputFormat] = ctx.useState("music-output-format", "auto");
    const [snapshot, setSnapshot] = ctx.useState("snapshot", null);
    const [activeAction, setActiveAction] = ctx.useState("active-action", null);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [requestError, setRequestError] = ctx.useState("request-error", "");
    const busy = activeAction !== null;
    /** Loads or saves the settings through the plugin's main runtime. */
    async function request(action) {
        if (busy)
            return;
        setActiveAction(action);
        setNotice("");
        setRequestError("");
        try {
            const result = await ToolPkg.ipc.call("voice_studio.settings", {
                action,
                defaultProvider: defaultProvider,
                elevenlabsApiKey,
                elevenlabsModel,
                elevenlabsVoice,
                elevenlabsStability: parseFloat(elevenlabsStability),
                elevenlabsSimilarity: parseFloat(elevenlabsSimilarity),
                elevenlabsStyle: parseFloat(elevenlabsStyle),
                elevenlabsSpeakerBoost,
                cartesiaApiKey,
                cartesiaModel,
                cartesiaVoice,
                cartesiaLanguage,
                fishApiKey,
                fishModel,
                fishVoice,
                fishLatency: fishLatency,
                kokoroVoice,
                kokoroServerUrl,
                kokoroServerModel,
                defaultSpeed: parseFloat(defaultSpeed),
                defaultPitch: parseFloat(defaultPitch),
                defaultEmotion,
                outputFormat: outputFormat,
                outputDir,
                chunkChars: parseInt(chunkChars, 10),
                audiobookChapterChars: parseInt(audiobookChapterChars, 10),
                audiobookMaxChapters: parseInt(audiobookMaxChapters, 10),
                audiobookCombineMp3,
                lalalApiKey,
                separationMode: separationMode,
                localSeparationUrl,
                separationStems,
                sttProvider: sttProvider,
                musicModel,
                musicLengthMs: parseInt(musicLengthMs, 10),
                musicForceInstrumental,
                musicOutputFormat,
            }, { targetRuntime: "main" });
            if (action === "read") {
                setDefaultProvider(result.defaultProvider);
                setElevenlabsApiKey(result.elevenlabsApiKey);
                setElevenlabsModel(result.elevenlabsModel);
                setElevenlabsVoice(result.elevenlabsVoice);
                setElevenlabsStability(String(result.elevenlabsStability));
                setElevenlabsSimilarity(String(result.elevenlabsSimilarity));
                setElevenlabsStyle(String(result.elevenlabsStyle));
                setElevenlabsSpeakerBoost(result.elevenlabsSpeakerBoost);
                setCartesiaApiKey(result.cartesiaApiKey);
                setCartesiaModel(result.cartesiaModel);
                setCartesiaVoice(result.cartesiaVoice);
                setCartesiaLanguage(result.cartesiaLanguage);
                setFishApiKey(result.fishApiKey);
                setFishModel(result.fishModel);
                setFishVoice(result.fishVoice);
                setFishLatency(result.fishLatency);
                setKokoroVoice(result.kokoroVoice);
                setKokoroServerUrl(result.kokoroServerUrl);
                setKokoroServerModel(result.kokoroServerModel);
                setDefaultSpeed(String(result.defaultSpeed));
                setDefaultPitch(String(result.defaultPitch));
                setDefaultEmotion(result.defaultEmotion);
                setOutputFormat(result.outputFormat);
                setOutputDir(result.outputDir);
                setChunkChars(String(result.chunkChars));
                setAudiobookChapterChars(String(result.audiobookChapterChars));
                setAudiobookMaxChapters(String(result.audiobookMaxChapters));
                setAudiobookCombineMp3(result.audiobookCombineMp3);
                setLalalApiKey(result.lalalApiKey);
                setSeparationMode(result.separationMode);
                setLocalSeparationUrl(result.localSeparationUrl);
                setSeparationStems(result.separationStems);
                setSttProvider(result.sttProvider);
                setMusicModel(result.musicModel);
                setMusicLengthMs(String(result.musicLengthMs));
                setMusicForceInstrumental(result.musicForceInstrumental);
                setMusicOutputFormat(result.musicOutputFormat);
            }
            setSnapshot(result);
            if (action === "save")
                setNotice("Settings saved. Keys are stored in this package's config dir only and are never returned by any tool.");
        }
        catch (error) {
            setRequestError(error instanceof Error ? error.message : String(error));
        }
        finally {
            setActiveAction(null);
        }
    }
    /** Loads the current configuration when the settings route opens. */
    function load() {
        void request("read");
        return () => { };
    }
    ctx.useEffect("load", load, []);
    /** Groups related controls on a themed surface. */
    function section(children) {
        return UI.Card({
            fillMaxWidth: true,
            containerColor: colors.surfaceContainerLow,
            shape: { cornerRadius: 14 },
            border: { color: colors.outlineVariant, width: 1 },
            elevation: 0,
        }, UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, children));
    }
    /** One labeled text field. */
    function textRow(key, title, help, value, onChange) {
        return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            UI.TextField({
                key,
                fillMaxWidth: true,
                value,
                onValueChange: onChange,
                decoration: {
                    filled: true,
                    fillColor: colors.surfaceContainerLowest,
                    cornerRadius: 10,
                    borderColor: colors.outlineVariant,
                    focusedBorderColor: colors.primary,
                    contentPadding: { horizontal: 14, vertical: 12 },
                },
            }),
        ]);
    }
    function switchRow(key, title, help, checked, onChange) {
        return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
            UI.Column({ weight: 1, spacing: 4 }, [
                UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
                UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            ]),
            UI.Switch({ checked, onCheckedChange: onChange }),
        ]);
    }
    const content = [
        UI.Text({
            text: "Voice Studio: ElevenLabs, Cartesia Sonic, Fish Audio, and Kokoro text-to-speech, voice cloning, audiobooks from EPUB/Markdown/text, and stem separation via LALAL.AI or a local Demucs/UVR server. Keys live only in this package's settings. Kokoro has no cloud API: it runs through the host TTS config or a local kokoro-fastapi server. Stem separation cannot run on the phone, and MVSEP/BandLab have no public API.",
            style: "bodyMedium",
            color: colors.onSurfaceVariant,
        }),
    ];
    if (snapshot !== null) {
        content.push(section([
            textRow("default-provider", "Default TTS provider", "elevenlabs, cartesia, fish, kokoro_host, kokoro_server, or system.", defaultProvider, setDefaultProvider),
            textRow("default-speed", "Default speed (0.01-100)", "Honored by Cartesia (named steps), Kokoro server, and host speech. ElevenLabs and Fish Audio have no speed parameter.", defaultSpeed, setDefaultSpeed),
            textRow("default-pitch", "Default pitch (0.01-100)", "Only host/system speech honors pitch; cloud providers do not expose it.", defaultPitch, setDefaultPitch),
            textRow("default-emotion", "Default emotion", "e.g. positivity:highest. Only Cartesia Sonic-3 honors it. Empty means none.", defaultEmotion, setDefaultEmotion),
            textRow("output-format", "Output format", "mp3 or wav. ElevenLabs always returns MP3 (it has no WAV output).", outputFormat, setOutputFormat),
            textRow("output-dir", "Output folder", "Workspace folder audio files are written to.", outputDir, setOutputDir),
            textRow("chunk-chars", "Max characters per TTS request (1 or more)", "Longer texts are split at paragraph/sentence boundaries.", chunkChars, setChunkChars),
        ]), section([
            textRow("elevenlabs-api-key", "ElevenLabs API key", "xi-api-key. Empty means ElevenLabs is unavailable.", elevenlabsApiKey, setElevenlabsApiKey),
            textRow("elevenlabs-model", "ElevenLabs model", "e.g. eleven_multilingual_v2, eleven_flash_v2_5, eleven_v3.", elevenlabsModel, setElevenlabsModel),
            textRow("elevenlabs-voice", "ElevenLabs voice id", "Default Rachel is 21m00Tcm4TlvDq8ikWAM.", elevenlabsVoice, setElevenlabsVoice),
            textRow("elevenlabs-stability", "ElevenLabs stability (0-1)", "Higher is more consistent, lower is more expressive.", elevenlabsStability, setElevenlabsStability),
            textRow("elevenlabs-similarity", "ElevenLabs similarity boost (0-1)", "Higher stays closer to the original voice.", elevenlabsSimilarity, setElevenlabsSimilarity),
            textRow("elevenlabs-style", "ElevenLabs style (0-1)", "v2/v3 only.", elevenlabsStyle, setElevenlabsStyle),
            switchRow("elevenlabs-speaker-boost", "ElevenLabs speaker boost", "Boosts similarity to the original speaker.", elevenlabsSpeakerBoost, setElevenlabsSpeakerBoost),
        ]), section([
            textRow("cartesia-api-key", "Cartesia API key", "X-API-Key. Empty means Cartesia is unavailable.", cartesiaApiKey, setCartesiaApiKey),
            textRow("cartesia-model", "Cartesia model", "e.g. sonic-3.", cartesiaModel, setCartesiaModel),
            textRow("cartesia-voice", "Cartesia voice id", "Default Skylar is db6b0ed5-d5d3-463d-ae85-518a07d3c2b4.", cartesiaVoice, setCartesiaVoice),
            textRow("cartesia-language", "Cartesia language", "e.g. en.", cartesiaLanguage, setCartesiaLanguage),
        ]), section([
            textRow("fish-api-key", "Fish Audio API key", "Bearer key. Empty means Fish Audio is unavailable.", fishApiKey, setFishApiKey),
            textRow("fish-model", "Fish Audio model", "e.g. s3-pro, s2.1-pro, s2.1-pro-free, drama-3.", fishModel, setFishModel),
            textRow("fish-voice", "Fish Audio voice model id", "reference_id. Empty means the model default voice.", fishVoice, setFishVoice),
            textRow("fish-latency", "Fish Audio latency", "normal or balanced.", fishLatency, setFishLatency),
        ]), section([
            textRow("kokoro-voice", "Kokoro voice id", "e.g. af_heart. 27 voices: af_*, am_*, bf_*, bm_*.", kokoroVoice, setKokoroVoice),
            textRow("kokoro-server-url", "Kokoro server URL", "Local kokoro-fastapi base URL, e.g. http://192.168.1.10:8880. Empty means no server; Kokoro then runs through the host TTS config.", kokoroServerUrl, setKokoroServerUrl),
            textRow("kokoro-server-model", "Kokoro server model", "kokoro-fastapi expects kokoro.", kokoroServerModel, setKokoroServerModel),
        ]), section([
            textRow("audiobook-chapter-chars", "Audiobook chapter size (1 or more)", "Max characters per plain-text chapter section.", audiobookChapterChars, setAudiobookChapterChars),
            textRow("audiobook-max-chapters", "Audiobook max chapters (1 or more)", "Max chapters converted per run.", audiobookMaxChapters, setAudiobookMaxChapters),
            switchRow("audiobook-combine-mp3", "Write one combined MP3", "Byte-concatenated MP3 frames. WAV has no combined file.", audiobookCombineMp3, setAudiobookCombineMp3),
        ]), section([
            textRow("lalal-api-key", "LALAL.AI license key", "X-License-Key. Empty means cloud separation is unavailable.", lalalApiKey, setLalalApiKey),
            textRow("separation-mode", "Separation route", "lalal (cloud) or local_server (own Demucs/UVR server).", separationMode, setSeparationMode),
            textRow("local-separation-url", "Local separation server URL", "e.g. http://192.168.1.10:8080. Only used for local_server.", localSeparationUrl, setLocalSeparationUrl),
            textRow("separation-stems", "Stems to extract", "Comma-separated, e.g. vocals,drums,bass.", separationStems, setSeparationStems),
            textRow("stt-provider", "Transcription provider", "host (host STT config) or fish (Fish Audio ASR).", sttProvider, setSttProvider),
        ]), section([
            textRow("music-model", "ElevenLabs Music model", "music_v1, music_v2, or music_v2_5. Song generation uses the ElevenLabs key above; Suno has no public API. Paid ElevenLabs plans only, about $0.15 per minute.", musicModel, setMusicModel),
            textRow("music-length-ms", "Music length in ms (0, or 3000-600000)", "0 lets the model decide. Prompt calls only; a composition plan sets its own section durations.", musicLengthMs, setMusicLengthMs),
            switchRow("music-force-instrumental", "Music instrumental by default", "No vocals. Prompt calls only.", musicForceInstrumental, setMusicForceInstrumental),
            textRow("music-output-format", "Music output format", "auto, or an mp3_*, pcm_*, or opus_* format such as mp3_44100_128.", musicOutputFormat, setMusicOutputFormat),
        ]), UI.Button({
            modifier: M.fillMaxWidth(),
            enabled: !busy,
            onClick: () => { void request("save"); },
        }, UI.Text({ text: busy ? "Saving..." : "Save settings", color: colors.onPrimary })));
        if (notice)
            content.push(UI.Text({ text: notice, style: "bodyMedium", color: colors.primary }));
        if (requestError)
            content.push(UI.Text({ text: requestError, style: "bodyMedium", color: colors.error }));
    }
    return UI.ScrollArea({ key: "voice-studio-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true }, UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) }, UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
