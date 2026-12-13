"use strict";
/**
 * APK Editor settings (com.operit.apk_editor), inspect slice.
 *
 * Every option the tools accept has a stored default here and the settings
 * screen exposes all of them: no hidden defaults, no dead toggles. Stored
 * in the package config dir via the injected FileDeps, same pattern as
 * Toolbox and Dev Toolkit.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.APK_EDITOR_CONFIG_FILE = void 0;
exports.defaultApkEditorConfig = defaultApkEditorConfig;
exports.normalizeApkEditorConfig = normalizeApkEditorConfig;
exports.loadApkEditorConfig = loadApkEditorConfig;
exports.saveApkEditorConfig = saveApkEditorConfig;
exports.APK_EDITOR_CONFIG_FILE = "apk_editor.json";
function defaultApkEditorConfig() {
    return {
        maxApkBytes: 536870912,
        maxEntryBytes: 134217728,
        maxExtractTotalBytes: 536870912,
        maxResults: 200,
        entryFilter: "",
        filterCaseInsensitive: false,
        entrySort: "name",
        includeEntryDetail: true,
        manifestFormat: "both",
        resolveResourceRefs: true,
        includeIntentFilters: true,
        includeMetaData: true,
        stringPreviewChars: 200,
        fingerprintFormat: "both",
        includeCertificateDetail: true,
        verifyCrc: true,
        alignmentBytes: 4,
        extractOverwrite: "fail",
        extractFlatten: false,
        extractDryRun: false,
        decodeBinaryXmlOnExtract: true,
    };
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
function oneOf(value, allowed, fallback) {
    return typeof value === "string" && allowed.includes(value)
        ? value
        : fallback;
}
function normalizeApkEditorConfig(input) {
    const base = defaultApkEditorConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    const alignment = clampInt(c.alignmentBytes, 1, 16777216, base.alignmentBytes);
    return {
        maxApkBytes: clampInt(c.maxApkBytes, 1, Number.MAX_SAFE_INTEGER, base.maxApkBytes),
        maxEntryBytes: clampInt(c.maxEntryBytes, 1, Number.MAX_SAFE_INTEGER, base.maxEntryBytes),
        maxExtractTotalBytes: clampInt(c.maxExtractTotalBytes, 1, Number.MAX_SAFE_INTEGER, base.maxExtractTotalBytes),
        maxResults: clampInt(c.maxResults, 1, Number.MAX_SAFE_INTEGER, base.maxResults),
        entryFilter: typeof c.entryFilter === "string" ? c.entryFilter : base.entryFilter,
        filterCaseInsensitive: c.filterCaseInsensitive === true,
        entrySort: oneOf(c.entrySort, ["name", "size", "compressed", "offset"], base.entrySort),
        includeEntryDetail: c.includeEntryDetail !== false,
        manifestFormat: oneOf(c.manifestFormat, ["xml", "json", "both"], base.manifestFormat),
        resolveResourceRefs: c.resolveResourceRefs !== false,
        includeIntentFilters: c.includeIntentFilters !== false,
        includeMetaData: c.includeMetaData !== false,
        stringPreviewChars: clampInt(c.stringPreviewChars, 0, Number.MAX_SAFE_INTEGER, base.stringPreviewChars),
        fingerprintFormat: oneOf(c.fingerprintFormat, ["sha256", "sha1", "both"], base.fingerprintFormat),
        includeCertificateDetail: c.includeCertificateDetail !== false,
        verifyCrc: c.verifyCrc !== false,
        // Alignment must be a power of two; anything else falls back to 4.
        alignmentBytes: (alignment & (alignment - 1)) === 0 ? alignment : base.alignmentBytes,
        extractOverwrite: oneOf(c.extractOverwrite, ["fail", "overwrite", "skip"], base.extractOverwrite),
        extractFlatten: c.extractFlatten === true,
        extractDryRun: c.extractDryRun === true,
        decodeBinaryXmlOnExtract: c.decodeBinaryXmlOnExtract !== false,
    };
}
function configPath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.APK_EDITOR_CONFIG_FILE}`;
}
async function loadApkEditorConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configPath(deps));
    }
    catch {
        return defaultApkEditorConfig();
    }
    if (!found.exists)
        return defaultApkEditorConfig();
    const raw = await deps.files.read(configPath(deps));
    const textValue = typeof raw === "string" ? raw : raw.content;
    if (textValue.trim() === "")
        return defaultApkEditorConfig();
    try {
        return normalizeApkEditorConfig(JSON.parse(textValue));
    }
    catch {
        throw new Error("APK Editor settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveApkEditorConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeApkEditorConfig(config), null, 2));
}
