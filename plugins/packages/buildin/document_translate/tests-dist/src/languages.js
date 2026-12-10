"use strict";
/**
 * Supported target languages for Document Translate.
 *
 * Codes are ISO 639-1 where the provider has one; DeepL uses uppercase
 * region variants for a few (EN-GB, EN-US, PT-BR, PT-PT, ZH-HANS, ZH-HANT),
 * which normalizeLanguageCode maps to. Google Translate accepts the plain
 * two-letter code for all of these. Keep this list in sync with what both
 * providers actually accept; a code outside this list is rejected at the
 * tool boundary instead of failing inside a provider call.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.LANGUAGES = void 0;
exports.isSupportedLanguage = isSupportedLanguage;
exports.normalizeLanguageCode = normalizeLanguageCode;
exports.deeplTargetCode = deeplTargetCode;
exports.LANGUAGES = [
    { code: "af", name: "Afrikaans" },
    { code: "ar", name: "Arabic" },
    { code: "bg", name: "Bulgarian" },
    { code: "bn", name: "Bengali" },
    { code: "cs", name: "Czech" },
    { code: "da", name: "Danish" },
    { code: "de", name: "German" },
    { code: "el", name: "Greek" },
    { code: "en", name: "English" },
    { code: "es", name: "Spanish" },
    { code: "et", name: "Estonian" },
    { code: "fa", name: "Persian" },
    { code: "fi", name: "Finnish" },
    { code: "fr", name: "French" },
    { code: "he", name: "Hebrew" },
    { code: "hi", name: "Hindi" },
    { code: "hr", name: "Croatian" },
    { code: "hu", name: "Hungarian" },
    { code: "id", name: "Indonesian" },
    { code: "it", name: "Italian" },
    { code: "ja", name: "Japanese" },
    { code: "ko", name: "Korean" },
    { code: "lt", name: "Lithuanian" },
    { code: "lv", name: "Latvian" },
    { code: "ms", name: "Malay" },
    { code: "nl", name: "Dutch" },
    { code: "no", name: "Norwegian" },
    { code: "pl", name: "Polish" },
    { code: "pt", name: "Portuguese" },
    { code: "ro", name: "Romanian" },
    { code: "ru", name: "Russian" },
    { code: "sk", name: "Slovak" },
    { code: "sl", name: "Slovenian" },
    { code: "sv", name: "Swedish" },
    { code: "sw", name: "Swahili" },
    { code: "th", name: "Thai" },
    { code: "tr", name: "Turkish" },
    { code: "uk", name: "Ukrainian" },
    { code: "ur", name: "Urdu" },
    { code: "vi", name: "Vietnamese" },
    { code: "zh", name: "Chinese" },
];
function isSupportedLanguage(code) {
    if (typeof code !== "string")
        return false;
    const clean = code.trim().toLowerCase();
    return exports.LANGUAGES.some((l) => l.code === clean);
}
/**
 * Normalizes a user-supplied language code: trim, lowercase, map DeepL
 * region variants (en-gb, pt-br, zh-hans, ...) to the plain code, and
 * reject anything unsupported instead of passing it to a provider.
 */
function normalizeLanguageCode(code, fallback = "en") {
    if (typeof code !== "string")
        return fallback;
    const clean = code.trim().toLowerCase();
    if (clean === "")
        return fallback;
    const base = clean.split("-")[0].split("_")[0];
    return isSupportedLanguage(base) ? base : fallback;
}
/** DeepL target code: EN must be EN-US or EN-GB; plain "en" is rejected by DeepL. */
function deeplTargetCode(code) {
    if (code === "en")
        return "EN-US";
    if (code === "pt")
        return "PT-BR";
    if (code === "zh")
        return "ZH-HANS";
    return code.toUpperCase();
}
