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
function text(value, fallback, maxLength) {
    return typeof value === "string" ? value.slice(0, maxLength) : fallback;
}
function normalizeToolboxConfig(input) {
    const base = defaultToolboxConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    const bytesPerLine = clampInt(c.hexBytesPerLine, 8, 32, base.hexBytesPerLine);
    return {
        angleUnit: oneOf(c.angleUnit, ["deg", "rad", "grad"], base.angleUnit),
        notation: oneOf(c.notation, ["auto", "fixed", "scientific", "engineering"], base.notation),
        decimalPlaces: clampInt(c.decimalPlaces, 0, 15, base.decimalPlaces),
        significantDigits: clampInt(c.significantDigits, 1, 17, base.significantDigits),
        unitDecimalPlaces: clampInt(c.unitDecimalPlaces, 0, 15, base.unitDecimalPlaces),
        hexBytesPerLine: bytesPerLine === 8 || bytesPerLine === 32 ? bytesPerLine : 16,
        hexUppercase: c.hexUppercase === true,
        hexShowAscii: c.hexShowAscii !== false,
        hexMaxBytes: clampInt(c.hexMaxBytes, 1024, 16777216, base.hexMaxBytes),
        convertFromFormat: oneOf(c.convertFromFormat, ["csv", "tsv", "json", "markdown"], base.convertFromFormat),
        convertToFormat: oneOf(c.convertToFormat, ["csv", "tsv", "json", "markdown"], base.convertToFormat),
        convertDelimiter: oneOf(c.convertDelimiter, [",", ";", "|", "\t"], base.convertDelimiter),
        convertHeaderRow: c.convertHeaderRow !== false,
        convertInferTypes: c.convertInferTypes !== false,
        convertJsonIndent: clampInt(c.convertJsonIndent, 0, 8, base.convertJsonIndent),
        readerMode: oneOf(c.readerMode, ["raw", "visit"], base.readerMode),
        readerMaxChars: clampInt(c.readerMaxChars, 1000, 200000, base.readerMaxChars),
        readerIncludeLinks: c.readerIncludeLinks === true,
        readerIncludeImageLinks: c.readerIncludeImageLinks === true,
        readerUserAgent: text(c.readerUserAgent, base.readerUserAgent, 512),
        readerUserAgentPreset: text(c.readerUserAgentPreset, base.readerUserAgentPreset, 128),
        ffmpegBinary: text(c.ffmpegBinary, base.ffmpegBinary, 512).trim() || base.ffmpegBinary,
        ffprobeBinary: text(c.ffprobeBinary, base.ffprobeBinary, 512).trim() || base.ffprobeBinary,
        ffmpegTimeoutMs: clampInt(c.ffmpegTimeoutMs, 1000, 3600000, base.ffmpegTimeoutMs),
        ffmpegOverwrite: c.ffmpegOverwrite === true,
        ffmpegExtraArgs: text(c.ffmpegExtraArgs, base.ffmpegExtraArgs, 4096),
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
