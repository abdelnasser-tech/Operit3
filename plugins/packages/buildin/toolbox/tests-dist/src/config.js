"use strict";
/**
 * Toolbox settings (com.operit.toolbox).
 *
 * Closes the Operit 1 Toolbox gaps that had no Operit 2 equivalent at all:
 * the native calculator tool, the hex_editor and file_converter scripts,
 * the reader script, and the ffmpeg script, plus unit conversion.
 * Every option the tools accept has a stored default here and the settings
 * screen exposes all of them: no hidden defaults. Stored in the package
 * config dir via the injected FileDeps, same pattern as Dev Toolkit.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TOOLBOX_CONFIG_FILE = void 0;
exports.defaultToolboxConfig = defaultToolboxConfig;
exports.normalizeToolboxConfig = normalizeToolboxConfig;
exports.loadToolboxConfig = loadToolboxConfig;
exports.saveToolboxConfig = saveToolboxConfig;
exports.TOOLBOX_CONFIG_FILE = "toolbox.json";
function defaultToolboxConfig() {
    return {
        angleUnit: "deg",
        notation: "auto",
        decimalPlaces: 10,
        significantDigits: 12,
        unitDecimalPlaces: 6,
        hexBytesPerLine: 16,
        hexUppercase: false,
        hexShowAscii: true,
        hexMaxBytes: 1048576,
        convertFromFormat: "csv",
        convertToFormat: "json",
        convertDelimiter: ",",
        convertHeaderRow: true,
        convertInferTypes: true,
        convertJsonIndent: 2,
        readerMode: "raw",
        readerMaxChars: 30000,
        readerIncludeLinks: false,
        readerIncludeImageLinks: false,
        readerUserAgent: "",
        readerUserAgentPreset: "",
        ffmpegBinary: "ffmpeg",
        ffprobeBinary: "ffprobe",
        ffmpegTimeoutMs: 300000,
        ffmpegOverwrite: false,
        ffmpegExtraArgs: "",
        sqliteBinary: "sqlite3",
        sqliteReadonly: true,
        sqliteMaxRows: 200,
        sqliteOutputFormat: "json",
        sqliteTimeoutMs: 60000,
        htmlInlineCss: true,
        htmlInlineJs: true,
        htmlInlineImages: true,
        htmlMinify: false,
        htmlStripComments: false,
        htmlCharset: "utf-8",
        htmlEnsureViewport: true,
        intentDryRun: false,
        intentUser: "current",
        intentTimeoutMs: 60000,
        perfSections: "cpu,memory,battery,thermal,storage,uptime,load",
        perfTimeoutMs: 60000,
        uiDumpPath: "/sdcard/window_dump.xml",
        uiOnlyClickable: false,
        uiOnlyWithText: false,
        uiMaxNodes: 500,
        uiTimeoutMs: 60000,
        toolTestRepeat: 1,
        avatarMaxBytes: 67108864,
        avatarEmotionFallback: "neutral,idle,default",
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
function text(value, fallback) {
    return typeof value === "string" ? value : fallback;
}
function normalizeToolboxConfig(input) {
    const base = defaultToolboxConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    const bytesPerLine = clampInt(c.hexBytesPerLine, 1, 1024, base.hexBytesPerLine);
    return {
        angleUnit: oneOf(c.angleUnit, ["deg", "rad", "grad"], base.angleUnit),
        notation: oneOf(c.notation, ["auto", "fixed", "scientific", "engineering"], base.notation),
        decimalPlaces: clampInt(c.decimalPlaces, 0, 15, base.decimalPlaces),
        significantDigits: clampInt(c.significantDigits, 1, 17, base.significantDigits),
        unitDecimalPlaces: clampInt(c.unitDecimalPlaces, 0, 15, base.unitDecimalPlaces),
        hexBytesPerLine: bytesPerLine === 8 || bytesPerLine === 32 ? bytesPerLine : 16,
        hexUppercase: c.hexUppercase === true,
        hexShowAscii: c.hexShowAscii !== false,
        hexMaxBytes: clampInt(c.hexMaxBytes, 1, Number.MAX_SAFE_INTEGER, base.hexMaxBytes),
        convertFromFormat: oneOf(c.convertFromFormat, ["csv", "tsv", "json", "markdown"], base.convertFromFormat),
        convertToFormat: oneOf(c.convertToFormat, ["csv", "tsv", "json", "markdown"], base.convertToFormat),
        convertDelimiter: oneOf(c.convertDelimiter, [",", ";", "|", "\t"], base.convertDelimiter),
        convertHeaderRow: c.convertHeaderRow !== false,
        convertInferTypes: c.convertInferTypes !== false,
        convertJsonIndent: clampInt(c.convertJsonIndent, 0, 10, base.convertJsonIndent),
        readerMode: oneOf(c.readerMode, ["raw", "visit"], base.readerMode),
        readerMaxChars: clampInt(c.readerMaxChars, 1, Number.MAX_SAFE_INTEGER, base.readerMaxChars),
        readerIncludeLinks: c.readerIncludeLinks === true,
        readerIncludeImageLinks: c.readerIncludeImageLinks === true,
        readerUserAgent: text(c.readerUserAgent, base.readerUserAgent),
        readerUserAgentPreset: text(c.readerUserAgentPreset, base.readerUserAgentPreset),
        ffmpegBinary: text(c.ffmpegBinary, base.ffmpegBinary).trim() || base.ffmpegBinary,
        ffprobeBinary: text(c.ffprobeBinary, base.ffprobeBinary).trim() || base.ffprobeBinary,
        ffmpegTimeoutMs: clampInt(c.ffmpegTimeoutMs, 1, 2147483647, base.ffmpegTimeoutMs),
        ffmpegOverwrite: c.ffmpegOverwrite === true,
        ffmpegExtraArgs: text(c.ffmpegExtraArgs, base.ffmpegExtraArgs),
        sqliteBinary: text(c.sqliteBinary, base.sqliteBinary).trim() || base.sqliteBinary,
        sqliteReadonly: c.sqliteReadonly !== false,
        sqliteMaxRows: clampInt(c.sqliteMaxRows, 1, Number.MAX_SAFE_INTEGER, base.sqliteMaxRows),
        sqliteOutputFormat: oneOf(c.sqliteOutputFormat, ["json", "table", "csv", "list"], base.sqliteOutputFormat),
        sqliteTimeoutMs: clampInt(c.sqliteTimeoutMs, 1, 2147483647, base.sqliteTimeoutMs),
        htmlInlineCss: c.htmlInlineCss !== false,
        htmlInlineJs: c.htmlInlineJs !== false,
        htmlInlineImages: c.htmlInlineImages !== false,
        htmlMinify: c.htmlMinify === true,
        htmlStripComments: c.htmlStripComments === true,
        htmlCharset: text(c.htmlCharset, base.htmlCharset).trim() || base.htmlCharset,
        htmlEnsureViewport: c.htmlEnsureViewport !== false,
        intentDryRun: c.intentDryRun === true,
        intentUser: text(c.intentUser, base.intentUser).trim() || base.intentUser,
        intentTimeoutMs: clampInt(c.intentTimeoutMs, 1, 2147483647, base.intentTimeoutMs),
        perfSections: text(c.perfSections, base.perfSections).trim() || base.perfSections,
        perfTimeoutMs: clampInt(c.perfTimeoutMs, 1, 2147483647, base.perfTimeoutMs),
        uiDumpPath: text(c.uiDumpPath, base.uiDumpPath).trim() || base.uiDumpPath,
        uiOnlyClickable: c.uiOnlyClickable === true,
        uiOnlyWithText: c.uiOnlyWithText === true,
        uiMaxNodes: clampInt(c.uiMaxNodes, 1, Number.MAX_SAFE_INTEGER, base.uiMaxNodes),
        uiTimeoutMs: clampInt(c.uiTimeoutMs, 1, 2147483647, base.uiTimeoutMs),
        toolTestRepeat: clampInt(c.toolTestRepeat, 1, Number.MAX_SAFE_INTEGER, base.toolTestRepeat),
        avatarMaxBytes: clampInt(c.avatarMaxBytes, 1, Number.MAX_SAFE_INTEGER, base.avatarMaxBytes),
        avatarEmotionFallback: text(c.avatarEmotionFallback, base.avatarEmotionFallback),
    };
}
function configPath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.TOOLBOX_CONFIG_FILE}`;
}
async function loadToolboxConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configPath(deps));
    }
    catch {
        return defaultToolboxConfig();
    }
    if (!found.exists)
        return defaultToolboxConfig();
    const raw = await deps.files.read(configPath(deps));
    const textValue = typeof raw === "string" ? raw : raw.content;
    if (textValue.trim() === "")
        return defaultToolboxConfig();
    try {
        return normalizeToolboxConfig(JSON.parse(textValue));
    }
    catch {
        throw new Error("Toolbox settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveToolboxConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeToolboxConfig(config), null, 2));
}
