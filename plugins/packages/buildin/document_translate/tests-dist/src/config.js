"use strict";
/**
 * Document Translate settings for Operit 3 (com.operit.document_translate).
 *
 * Stored in the plugin config dir, never in the Core generic preference
 * store (see notification_triggers config for why). The DeepL key is never
 * logged and never returned by any tool; translate_languages and status
 * report only whether a key is configured.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TRANSLATE_CONFIG_FILE = void 0;
exports.defaultDocumentTranslateConfig = defaultDocumentTranslateConfig;
exports.normalizeDocumentTranslateConfig = normalizeDocumentTranslateConfig;
exports.loadDocumentTranslateConfig = loadDocumentTranslateConfig;
exports.saveDocumentTranslateConfig = saveDocumentTranslateConfig;
const languages_1 = require("./languages");
exports.TRANSLATE_CONFIG_FILE = "document_translate.json";
function defaultDocumentTranslateConfig() {
    return {
        targetLanguage: "en",
        sourceLanguage: "auto",
        provider: "auto",
        deeplApiKey: "",
        chunkChars: 4000,
        preserveMarkdown: true,
    };
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
function normalizeDocumentTranslateConfig(input) {
    const base = defaultDocumentTranslateConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    const provider = c.provider;
    return {
        targetLanguage: (0, languages_1.normalizeLanguageCode)(c.targetLanguage, base.targetLanguage),
        sourceLanguage: c.sourceLanguage === "auto" || c.sourceLanguage === undefined
            ? "auto"
            : (0, languages_1.normalizeLanguageCode)(c.sourceLanguage, "auto"),
        provider: provider === "google" || provider === "deepl" ? provider : "auto",
        deeplApiKey: typeof c.deeplApiKey === "string" ? c.deeplApiKey.trim() : "",
        chunkChars: clampInt(c.chunkChars, 1, Number.MAX_SAFE_INTEGER, base.chunkChars),
        preserveMarkdown: c.preserveMarkdown === undefined ? true : c.preserveMarkdown === true,
    };
}
function configPath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.TRANSLATE_CONFIG_FILE}`;
}
async function loadDocumentTranslateConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configPath(deps));
    }
    catch {
        return defaultDocumentTranslateConfig();
    }
    if (!found.exists)
        return defaultDocumentTranslateConfig();
    const raw = await deps.files.read(configPath(deps));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "")
        return defaultDocumentTranslateConfig();
    try {
        return normalizeDocumentTranslateConfig(JSON.parse(text));
    }
    catch {
        throw new Error("Document Translate settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveDocumentTranslateConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeDocumentTranslateConfig(config), null, 2));
}
