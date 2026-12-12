"use strict";
/**
 * Floating Modes core (com.operit.floating_modes).
 *
 * Operit 1 gaps S7, S10, S12, S13 from the thorough audit: floating chat
 * ball, floating screen-OCR mode, home screen widget. Operit 2 host already
 * exposes Chat.startService initial modes WINDOW, BALL, VOICE_BALL,
 * FULLSCREEN, RESULT_DISPLAY, SCREEN_OCR, plus ToolPkg floating windows and
 * desktop widgets, but no built-in package surfaces them. This package does.
 * Voice ball is deliberately not exposed here: voice work is owned by a
 * parallel change, and duplicating it would conflict.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.CONFIG_FILE = exports.MODE_DESCRIPTIONS = exports.MODE_TO_INITIAL_MODE = void 0;
exports.parseFloatingMode = parseFloatingMode;
exports.defaultFloatingModesConfig = defaultFloatingModesConfig;
exports.normalizeFloatingModesConfig = normalizeFloatingModesConfig;
exports.loadConfig = loadConfig;
exports.saveConfig = saveConfig;
exports.buildStartOptions = buildStartOptions;
exports.MODE_TO_INITIAL_MODE = {
    ball: "BALL",
    screen_ocr: "SCREEN_OCR",
    window: "WINDOW",
    fullscreen: "FULLSCREEN",
    result_display: "RESULT_DISPLAY",
};
exports.MODE_DESCRIPTIONS = {
    ball: "Floating chat ball over other apps (Operit 1 FloatingChatBallMode).",
    screen_ocr: "Floating screen OCR: capture a screen region and ask about its text (Operit 1 FloatingScreenOcrMode).",
    window: "Floating chat window.",
    fullscreen: "Floating fullscreen chat.",
    result_display: "Floating result display panel.",
};
function parseFloatingMode(value, fallback) {
    return value === "ball" || value === "screen_ocr" || value === "window" ||
        value === "fullscreen" || value === "result_display" ? value : fallback;
}
function defaultFloatingModesConfig() {
    return {
        defaultMode: "ball",
        timeoutMs: 30000,
        keepIfExists: true,
        widgetTitle: "Operit 3",
        widgetSubtitle: "Floating chat and screen OCR",
        widgetMode: "ball",
    };
}
function normalizeFloatingModesConfig(input) {
    const base = defaultFloatingModesConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    const timeout = typeof c.timeoutMs === "number" && Number.isFinite(c.timeoutMs) ? Math.floor(c.timeoutMs) : base.timeoutMs;
    return {
        defaultMode: parseFloatingMode(c.defaultMode, base.defaultMode),
        timeoutMs: Math.min(120000, Math.max(1000, timeout)),
        keepIfExists: c.keepIfExists !== false,
        widgetTitle: typeof c.widgetTitle === "string" && c.widgetTitle.trim() !== "" ? c.widgetTitle.trim() : base.widgetTitle,
        widgetSubtitle: typeof c.widgetSubtitle === "string" ? c.widgetSubtitle.trim() : base.widgetSubtitle,
        widgetMode: parseFloatingMode(c.widgetMode, base.widgetMode),
    };
}
exports.CONFIG_FILE = "floating_modes.json";
function configPath(deps) {
    return (deps.configDir.endsWith("/") ? deps.configDir : deps.configDir + "/") + exports.CONFIG_FILE;
}
async function loadConfig(deps) {
    try {
        const found = await deps.files.exists(configPath(deps));
        if (!found.exists)
            return defaultFloatingModesConfig();
        const raw = await deps.files.read(configPath(deps));
        const text = typeof raw === "string" ? raw : raw.content;
        if (text.trim() === "")
            return defaultFloatingModesConfig();
        return normalizeFloatingModesConfig(JSON.parse(text));
    }
    catch (error) {
        if (error instanceof SyntaxError)
            throw new Error(exports.CONFIG_FILE + " is not valid JSON; nothing was overwritten.");
        return defaultFloatingModesConfig();
    }
}
async function saveConfig(deps, cfg) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeFloatingModesConfig(cfg), null, 2));
}
function buildStartOptions(cfg, mode, overrides) {
    const timeout = overrides?.timeoutMs ?? cfg.timeoutMs;
    return {
        initial_mode: exports.MODE_TO_INITIAL_MODE[mode],
        timeout_ms: Math.min(120000, Math.max(1000, Math.floor(timeout))),
        keep_if_exists: overrides?.keepIfExists ?? cfg.keepIfExists,
    };
}
