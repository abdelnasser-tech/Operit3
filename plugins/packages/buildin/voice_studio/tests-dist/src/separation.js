"use strict";
/**
 * Stem separation / vocal removal routing for Voice Studio.
 *
 * Honest limits first (FMHY research, Dec 2026):
 * - On-phone separation is NOT possible. Demucs and Ultimate Vocal Remover
 *   (UVR) are PyTorch models: gigabytes of weights, a GPU or a strong CPU,
 *   and minutes per song. No phone runs them inside a ToolPkg.
 * - MVSEP (mvsep.com) and BandLab Splitter are web apps with no public API,
 *   so they cannot be called from here at all. They are listed in the
 *   options report so the user knows what was checked, not hidden.
 * - What CAN run from here:
 *   1. LALAL.AI cloud API v1 (github.com/OmniSaleGmbH/lalalai): upload,
 *      split, poll, download, delete. License key in the X-License-Key
 *      header. Async: every split returns a task id to poll.
 *   2. The user's own local server running Demucs/UVR (e.g. the UVR web
 *      UI or a Demucs API on a PC): the tool POSTs the audio file to
 *      {serverUrl}/separate and expects JSON {"stems": {name: base64 or
 *      https URL}}. A server that answers differently gets its raw reply
 *      reported back instead of a fake success.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.SEPARATION_LIMITS = exports.LALAL_STEMS = exports.LALAL_BASE_URL = void 0;
exports.parseStems = parseStems;
exports.lalalUploadRequest = lalalUploadRequest;
exports.lalalJobEndpoint = lalalJobEndpoint;
exports.lalalSplitRequest = lalalSplitRequest;
exports.lalalCheckRequest = lalalCheckRequest;
exports.lalalDeleteRequest = lalalDeleteRequest;
exports.parseLalalUpload = parseLalalUpload;
exports.parseLalalTaskId = parseLalalTaskId;
exports.parseLalalCheck = parseLalalCheck;
exports.localSeparationRequest = localSeparationRequest;
exports.parseLocalSeparation = parseLocalSeparation;
exports.separationReadiness = separationReadiness;
exports.separationOptionsReport = separationOptionsReport;
exports.sleep = sleep;
exports.LALAL_BASE_URL = "https://www.lalal.ai/api/v1";
exports.LALAL_STEMS = [
    "vocals", "drum", "bass", "piano", "electric_guitar", "acoustic_guitar", "synthesizer", "strings", "wind",
];
exports.SEPARATION_LIMITS = "Stem separation cannot run on the phone: Demucs/UVR need a server or GPU. MVSEP and BandLab Splitter have no public API and are web-only. LALAL.AI cloud (key required) and a local Demucs/UVR server (URL required) are the two working routes.";
function parseStems(input) {
    return input.split(",").map((s) => s.trim().toLowerCase()).filter((s) => s !== "");
}
function lalalUploadRequest(config, audioPath) {
    return {
        url: `${exports.LALAL_BASE_URL}/upload/`,
        method: "POST",
        headers: { "X-License-Key": config.lalalApiKey },
        files: [{ field_name: "file", file_path: audioPath }],
    };
}
function lalalJobEndpoint(job) {
    if (job.kind === "stem_separator")
        return `${exports.LALAL_BASE_URL}/split/stem_separator/`;
    if (job.kind === "voice_clean")
        return `${exports.LALAL_BASE_URL}/split/voice_clean/`;
    return `${exports.LALAL_BASE_URL}/split/demuser/`;
}
/** Builds the split request for one LALAL.AI job. One stem per request. */
function lalalSplitRequest(config, sourceId, job) {
    const body = { id: sourceId };
    if (job.kind === "stem_separator") {
        body.stem = job.stem;
        body.splitter = job.splitter ?? "orion";
        if (job.extractionLevel)
            body.extraction_level = job.extractionLevel;
        if (job.dereverb !== undefined)
            body.dereverb_enabled = job.dereverb;
    }
    else if (job.kind === "voice_clean") {
        body.noise_cancelling = job.noiseCancelling ?? 1;
        if (job.dereverb !== undefined)
            body.dereverb_enabled = job.dereverb;
    }
    else if (job.dereverb !== undefined) {
        body.dereverb_enabled = job.dereverb;
    }
    return {
        url: lalalJobEndpoint(job),
        method: "POST",
        headers: { "X-License-Key": config.lalalApiKey, "Content-Type": "application/json" },
        body: JSON.stringify(body),
    };
}
function lalalCheckRequest(config, taskId) {
    return {
        url: `${exports.LALAL_BASE_URL}/check/`,
        method: "POST",
        headers: { "X-License-Key": config.lalalApiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ id: taskId }),
    };
}
function lalalDeleteRequest(config, sourceId) {
    return {
        url: `${exports.LALAL_BASE_URL}/delete/`,
        method: "POST",
        headers: { "X-License-Key": config.lalalApiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ id: sourceId }),
    };
}
function safeJson(text) {
    try {
        const parsed = JSON.parse(text);
        if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed))
            return parsed;
    }
    catch {
        return null;
    }
    return null;
}
/** Upload response carries the source file id. */
function parseLalalUpload(body) {
    const parsed = safeJson(body);
    if (parsed !== null && typeof parsed.id === "string")
        return parsed.id;
    if (parsed !== null && typeof parsed.source_id === "string")
        return parsed.source_id;
    return null;
}
/** Split response carries the task id to poll. */
function parseLalalTaskId(body) {
    const parsed = safeJson(body);
    if (parsed !== null && typeof parsed.id === "string")
        return parsed.id;
    if (parsed !== null && typeof parsed.task_id === "string")
        return parsed.task_id;
    return null;
}
function parseLalalCheck(body) {
    const parsed = safeJson(body);
    if (parsed === null)
        return { state: "unknown", stems: {}, error: "Unparseable check response from LALAL.AI." };
    const rawState = typeof parsed.state === "string" ? parsed.state.toLowerCase() : "";
    const state = rawState === "success" ? "success" : rawState === "error" ? "error" : rawState === "progress" ? "progress" : "unknown";
    const stems = {};
    const result = parsed.result;
    if (result !== null && typeof result === "object" && !Array.isArray(result)) {
        for (const [key, value] of Object.entries(result)) {
            if (typeof value === "string")
                stems[key] = value;
        }
    }
    const error = typeof parsed.error === "string" ? parsed.error : null;
    return { state, stems, error };
}
/** Local-server contract: POST {base}/separate, multipart file field "file". */
function localSeparationRequest(config, audioPath, stems) {
    return {
        url: `${config.localSeparationUrl.replace(/\/+$/, "")}/separate`,
        method: "POST",
        formData: { stems: stems.join(",") },
        files: [{ field_name: "file", file_path: audioPath }],
    };
}
/**
 * Parses a local-server reply. Stems map names to base64 audio or https URLs.
 * Anything else is returned as rawBody so the tool can report the mismatch.
 */
function parseLocalSeparation(body) {
    const parsed = safeJson(body);
    const stems = {};
    if (parsed !== null) {
        const raw = parsed.stems;
        if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) {
            for (const [key, value] of Object.entries(raw)) {
                if (typeof value === "string")
                    stems[key] = value;
            }
        }
        if (typeof parsed.download_url === "string")
            stems.download = parsed.download_url;
    }
    return { stems, rawBody: body };
}
/** Decides whether the configured separation route can run right now. */
function separationReadiness(config) {
    if (config.separationMode === "lalal") {
        if (config.lalalApiKey === "") {
            return { mode: "lalal", ready: false, reason: "LALAL.AI is selected but no license key is configured. Add one in Voice Studio settings, or switch separationMode to local_server." };
        }
        return { mode: "lalal", ready: true, reason: "LALAL.AI cloud separation is ready (license key configured)." };
    }
    if (config.localSeparationUrl === "") {
        return { mode: "local_server", ready: false, reason: "Local server separation is selected but no server URL is configured. Add the Demucs/UVR server URL in Voice Studio settings." };
    }
    return { mode: "local_server", ready: true, reason: `Local server separation is ready (${config.localSeparationUrl}). The server must answer POST /separate with {"stems": {"<name>": "<base64 or https URL>"}}.` };
}
function separationOptionsReport(config) {
    const readiness = separationReadiness(config);
    const lines = [
        "Stem separation options (checked Dec 2026):",
        `- LALAL.AI cloud: ${config.lalalApiKey !== "" ? "key configured, ready" : "no key configured"}. Up to 10 stems (vocals, drum, bass, piano, electric/acoustic guitar, synthesizer, strings, wind), plus voice cleaning and background-music removal. Async: upload, split, poll, download.`,
        `- Local Demucs/UVR server: ${config.localSeparationUrl !== "" ? `configured (${config.localSeparationUrl})` : "no URL configured"}. Runs on the user's own PC/server; the phone only uploads and downloads.`,
        "- On-phone separation: not possible. Demucs/UVR need PyTorch, gigabytes of weights, and a GPU or strong CPU.",
        "- MVSEP (mvsep.com): no public API, web app only.",
        "- BandLab Splitter: no public API, web app only.",
        "- Ultimate Vocal Remover: desktop app, no public API; usable only as the engine behind a local server.",
        `Selected route: ${readiness.mode} (${readiness.ready ? "ready" : "not ready"}). ${readiness.reason}`,
        `Configured stems: ${config.separationStems}.`,
    ];
    return lines.join("\n");
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
