"use strict";
/**
 * Dev Toolkit settings (com.operit.dev_toolkit).
 *
 * Every option the tools accept has a stored default here, and the settings
 * screen exposes all of them: no hidden defaults. Stored in the package
 * config dir via the injected FileDeps, never in the Core generic
 * preference store (same pattern as Document Translate).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEV_TOOLKIT_CONFIG_FILE = void 0;
exports.defaultDevToolkitConfig = defaultDevToolkitConfig;
exports.normalizeDevToolkitConfig = normalizeDevToolkitConfig;
exports.loadDevToolkitConfig = loadDevToolkitConfig;
exports.saveDevToolkitConfig = saveDevToolkitConfig;
exports.DEV_TOOLKIT_CONFIG_FILE = "dev_toolkit.json";
function defaultDevToolkitConfig() {
    return {
        defaultHashAlgorithm: "sha256",
        defaultUuidVersion: "v4",
        jsonIndent: 2,
        jsonSortKeys: false,
        timestampDefaultUnit: "auto",
        base64UrlSafe: false,
        colorDefaultFormat: "hex",
    };
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
function normalizeDevToolkitConfig(input) {
    const base = defaultDevToolkitConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    return {
        defaultHashAlgorithm: c.defaultHashAlgorithm === "md5" ? "md5" : "sha256",
        defaultUuidVersion: c.defaultUuidVersion === "v7" ? "v7" : "v4",
        jsonIndent: clampInt(c.jsonIndent, 0, 8, base.jsonIndent),
        jsonSortKeys: c.jsonSortKeys === true,
        timestampDefaultUnit: c.timestampDefaultUnit === "s" || c.timestampDefaultUnit === "ms" ||
            c.timestampDefaultUnit === "us" || c.timestampDefaultUnit === "ns"
            ? c.timestampDefaultUnit
            : "auto",
        base64UrlSafe: c.base64UrlSafe === true,
        colorDefaultFormat: c.colorDefaultFormat === "rgb" || c.colorDefaultFormat === "hsl" ? c.colorDefaultFormat : "hex",
    };
}
function configPath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.DEV_TOOLKIT_CONFIG_FILE}`;
}
async function loadDevToolkitConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configPath(deps));
    }
    catch {
        return defaultDevToolkitConfig();
    }
    if (!found.exists)
        return defaultDevToolkitConfig();
    const raw = await deps.files.read(configPath(deps));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "")
        return defaultDevToolkitConfig();
    try {
        return normalizeDevToolkitConfig(JSON.parse(text));
    }
    catch {
        throw new Error("Dev Toolkit settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveDevToolkitConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeDevToolkitConfig(config), null, 2));
}
