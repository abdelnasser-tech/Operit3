"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "dev_toolkit_tools",
    "display_name": {
        "en": "Dev Toolkit Tools"
    },
    "description": {
        "en": "Developer multi-tool: JSON, Base64, UUID, URL, hash, regex, cron, timestamp, JWT, and color tools. Every tool computes locally, no network. Modeled on DevToys / IT-Tools."
    },
    "category": "Developer",
    "tools": [
        {
            "name": "json_format",
            "description": { "en": "Format JSON: pretty-print with an indent, sort keys, or minify. Returns the formatted text." },
            "parameters": [
                { "name": "text", "description": { "en": "JSON text to format." }, "type": "string", "required": true },
                { "name": "indent", "description": { "en": "Spaces per level, 0-8. Default is the configured indent (2)." }, "type": "number", "required": false },
                { "name": "sort_keys", "description": { "en": "Sort object keys alphabetically. Default is the configured value." }, "type": "boolean", "required": false },
                { "name": "minify", "description": { "en": "Minify instead of pretty-printing." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "json_validate",
            "description": { "en": "Validate JSON and report the exact error, line, and column when it is invalid." },
            "parameters": [
                { "name": "text", "description": { "en": "JSON text to validate." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "base64_encode",
            "description": { "en": "Base64-encode text (UTF-8). URL-safe alphabet is available." },
            "parameters": [
                { "name": "text", "description": { "en": "Text to encode." }, "type": "string", "required": true },
                { "name": "url_safe", "description": { "en": "Use the URL-safe alphabet without padding. Default is the configured value." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "base64_decode",
            "description": { "en": "Base64-decode text back to UTF-8. Rejects malformed input instead of guessing." },
            "parameters": [
                { "name": "text", "description": { "en": "Base64 text to decode." }, "type": "string", "required": true },
                { "name": "url_safe", "description": { "en": "Input uses the URL-safe alphabet. Default is the configured value." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "uuid_generate",
            "description": { "en": "Generate UUIDs: v4 (random) or v7 (time-ordered). Returns one UUID per request, or a list when count is given." },
            "parameters": [
                { "name": "version", "description": { "en": "v4 or v7. Default is the configured version (v4)." }, "type": "string", "required": false },
                { "name": "count", "description": { "en": "How many UUIDs to generate, 1-100. Default 1." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "url_encode",
            "description": { "en": "Percent-encode a URL or a single URL component." },
            "parameters": [
                { "name": "text", "description": { "en": "Text to encode." }, "type": "string", "required": true },
                { "name": "component", "description": { "en": "Encode as one component (encodeURIComponent) instead of a whole URL. Default true." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "url_decode",
            "description": { "en": "Percent-decode a URL or component, and parse scheme, host, path, query, and fragment." },
            "parameters": [
                { "name": "text", "description": { "en": "URL text to decode and parse." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "hash_text",
            "description": { "en": "Hash text with SHA-256 and/or MD5. Both are computed locally in pure TypeScript." },
            "parameters": [
                { "name": "text", "description": { "en": "Text to hash." }, "type": "string", "required": true },
                { "name": "algorithm", "description": { "en": "sha256, md5, or both. Default is the configured algorithm (sha256)." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "regex_test",
            "description": { "en": "Test a regular expression against text. Returns every match with its index and capture groups (max 100)." },
            "parameters": [
                { "name": "pattern", "description": { "en": "Regular expression pattern." }, "type": "string", "required": true },
                { "name": "flags", "description": { "en": "Flags: g, i, m, s, u, y. Default g." }, "type": "string", "required": false },
                { "name": "text", "description": { "en": "Text to search." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "cron_explain",
            "description": { "en": "Explain a cron expression in plain English: 5 fields, optional leading seconds, or a macro like @daily." },
            "parameters": [
                { "name": "expression", "description": { "en": "Cron expression, e.g. 30 9 * * MON-FRI or @hourly." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "timestamp_convert",
            "description": { "en": "Convert an epoch timestamp (seconds, ms, us, ns, auto-detected) or a date string to ISO, UTC, local time, and a relative description." },
            "parameters": [
                { "name": "input", "description": { "en": "Epoch number or date string, e.g. 1765400000 or 2026-12-10T12:00:00Z." }, "type": "string", "required": true },
                { "name": "unit", "description": { "en": "s, ms, us, ns, or auto. Default is the configured unit (auto)." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "jwt_decode",
            "description": { "en": "Decode a JWT header and payload. The signature is NOT verified; this only shows what the token claims." },
            "parameters": [
                { "name": "token", "description": { "en": "JWT string (header.payload.signature)." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "color_convert",
            "description": { "en": "Convert a color between hex, RGB, HSL, and HSV, with relative luminance and WCAG contrast against white and black." },
            "parameters": [
                { "name": "color", "description": { "en": "Color: #rrggbb, #rgb, rgb(r, g, b), or hsl(h, s%, l%)." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "get_dev_toolkit_settings",
            "description": { "en": "Show the Dev Toolkit defaults: hash algorithm, UUID version, JSON indent, timestamp unit, Base64 alphabet, color format." },
            "parameters": []
        },
        {
            "name": "update_dev_toolkit_settings",
            "description": { "en": "Change Dev Toolkit defaults. Only the fields given are changed; every option is exposed, none is hidden." },
            "parameters": [
                { "name": "default_hash_algorithm", "description": { "en": "sha256 or md5." }, "type": "string", "required": false },
                { "name": "default_uuid_version", "description": { "en": "v4 or v7." }, "type": "string", "required": false },
                { "name": "json_indent", "description": { "en": "JSON indent 0-8." }, "type": "number", "required": false },
                { "name": "json_sort_keys", "description": { "en": "Sort keys when formatting JSON." }, "type": "boolean", "required": false },
                { "name": "timestamp_default_unit", "description": { "en": "s, ms, us, ns, or auto." }, "type": "string", "required": false },
                { "name": "base64_url_safe", "description": { "en": "Use the URL-safe Base64 alphabet by default." }, "type": "boolean", "required": false },
                { "name": "color_default_format", "description": { "en": "hex, rgb, or hsl." }, "type": "string", "required": false }
            ]
        }
    ]
}*/
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("../config");
const dev_toolkit_1 = require("../dev_toolkit");
async function config() {
    return (0, config_1.loadDevToolkitConfig)({ configDir: ToolPkg.getConfigDir(), files: Tools.Files });
}
async function wrap(handler, params) {
    try {
        complete(await handler(params));
    }
    catch (error) {
        complete({ success: false, message: error instanceof Error ? error.message : String(error) });
    }
}
/** Cryptographically random bytes when the bridge offers them, Math.random otherwise. */
function randomBytes(count) {
    try {
        const cryptoJs = globalThis.CryptoJS;
        if (cryptoJs && cryptoJs.binary) {
            const hex = cryptoJs.binary.randomHex(count);
            const out = [];
            for (let i = 0; i < hex.length; i += 2)
                out.push(parseInt(hex.slice(i, i + 2), 16));
            if (out.length === count)
                return out;
        }
    }
    catch {
        // Fall through to Math.random.
    }
    const out = [];
    for (let i = 0; i < count; i++)
        out.push(Math.floor(Math.random() * 256));
    return out;
}
async function jsonFormatTool(params) {
    const cfg = await config();
    const text = (0, dev_toolkit_1.requireText)(params.text, "text");
    const formatted = (0, dev_toolkit_1.jsonFormat)(text, {
        indent: params.indent === undefined ? cfg.jsonIndent : params.indent,
        sortKeys: params.sort_keys === undefined ? cfg.jsonSortKeys : params.sort_keys,
        minify: params.minify === true,
    });
    return { success: true, results: formatted.formatted };
}
async function jsonValidateTool(params) {
    const text = (0, dev_toolkit_1.requireText)(params.text, "text");
    const result = (0, dev_toolkit_1.jsonValidate)(text);
    return {
        success: true,
        valid: result.valid,
        results: result.valid
            ? "Valid JSON."
            : `Invalid JSON: ${result.error ?? "parse error"}${result.line !== undefined ? ` (line ${result.line}, column ${result.column})` : ""}`,
    };
}
async function base64EncodeTool(params) {
    const cfg = await config();
    const text = (0, dev_toolkit_1.requireText)(params.text, "text");
    return { success: true, results: (0, dev_toolkit_1.base64Encode)(text, params.url_safe === undefined ? cfg.base64UrlSafe : params.url_safe) };
}
async function base64DecodeTool(params) {
    const cfg = await config();
    const text = (0, dev_toolkit_1.requireText)(params.text, "text");
    return { success: true, results: (0, dev_toolkit_1.base64Decode)(text, params.url_safe === undefined ? cfg.base64UrlSafe : params.url_safe) };
}
async function uuidGenerateTool(params) {
    const cfg = await config();
    const version = params.version === "v7" ? "v7" : params.version === "v4" ? "v4" : cfg.defaultUuidVersion;
    const count = params.count === undefined ? 1 : Math.max(1, Math.min(100, Math.floor(params.count)));
    const uuids = Array.from({ length: count }, () => (0, dev_toolkit_1.uuidGenerate)(version, randomBytes));
    return { success: true, results: uuids.join("\n"), uuids, version };
}
async function urlEncodeTool(params) {
    const text = (0, dev_toolkit_1.requireText)(params.text, "text");
    return { success: true, results: (0, dev_toolkit_1.urlEncode)(text, params.component !== false) };
}
async function urlDecodeTool(params) {
    const text = (0, dev_toolkit_1.requireText)(params.text, "text");
    const decoded = (0, dev_toolkit_1.urlDecode)(text);
    return { success: true, results: decoded, parsed: (0, dev_toolkit_1.parseUrl)(decoded) };
}
async function hashTextTool(params) {
    const cfg = await config();
    const text = (0, dev_toolkit_1.requireText)(params.text, "text");
    const algo = params.algorithm === "md5" || params.algorithm === "sha256" || params.algorithm === "both"
        ? params.algorithm
        : cfg.defaultHashAlgorithm;
    if (algo === "both") {
        const both = (0, dev_toolkit_1.hashTextBoth)(text);
        return { success: true, results: `SHA-256: ${both.sha256}\nMD5: ${both.md5}`, ...both };
    }
    const hash = (0, dev_toolkit_1.hashText)(text, algo);
    return { success: true, results: hash, algorithm: algo, hash };
}
async function regexTestTool(params) {
    const pattern = (0, dev_toolkit_1.requireText)(params.pattern, "pattern");
    const text = (0, dev_toolkit_1.requireText)(params.text, "text");
    const result = (0, dev_toolkit_1.regexTest)(pattern, params.flags ?? "g", text);
    return {
        success: true,
        results: result.count === 0
            ? "No matches."
            : result.matches.map((m) => `#${m.index}: ${JSON.stringify(m.match)}${m.groups.length ? ` groups=${JSON.stringify(m.groups)}` : ""}`).join("\n"),
        count: result.count,
        truncated: result.truncated,
        matches: result.matches,
    };
}
async function cronExplainTool(params) {
    const expression = (0, dev_toolkit_1.requireText)(params.expression, "expression");
    const result = (0, dev_toolkit_1.cronExplain)(expression);
    return { success: true, results: result.summary, ...result };
}
async function timestampConvertTool(params) {
    const cfg = await config();
    const input = (0, dev_toolkit_1.requireText)(params.input, "input");
    const unit = params.unit === "s" || params.unit === "ms" || params.unit === "us" || params.unit === "ns" || params.unit === "auto"
        ? params.unit
        : cfg.timestampDefaultUnit;
    const result = (0, dev_toolkit_1.timestampConvert)(input, unit);
    return { success: true, results: `${result.iso} (${result.relative})`, ...result };
}
async function jwtDecodeTool(params) {
    const token = (0, dev_toolkit_1.requireText)(params.token, "token");
    const result = (0, dev_toolkit_1.jwtDecode)(token);
    return {
        success: true,
        results: "Signature NOT verified: this decodes the claims only. " +
            `Algorithm: ${String(result.header.alg ?? "unknown")}. ` +
            (result.expired ? "Token is EXPIRED." : result.expiresAt ? `Expires ${result.expiresAt}.` : "No expiry claim."),
        ...result,
    };
}
async function colorConvertTool(params) {
    const color = (0, dev_toolkit_1.requireText)(params.color, "color");
    const result = (0, dev_toolkit_1.colorConvert)(color);
    return { success: true, results: `${result.hex} · ${result.rgbString} · ${result.hslString}`, ...result };
}
async function getSettings() {
    const cfg = await config();
    return { success: true, results: JSON.stringify(cfg, null, 2), ...cfg };
}
async function updateSettings(params) {
    const cfg = await config();
    const merged = (0, config_1.normalizeDevToolkitConfig)({
        ...cfg,
        defaultHashAlgorithm: params.default_hash_algorithm,
        defaultUuidVersion: params.default_uuid_version,
        jsonIndent: params.json_indent,
        jsonSortKeys: params.json_sort_keys,
        timestampDefaultUnit: params.timestamp_default_unit,
        base64UrlSafe: params.base64_url_safe,
        colorDefaultFormat: params.color_default_format,
    });
    // Only overwrite fields the caller actually passed; normalize() already
    // falls back to defaults for undefined, so re-apply untouched values.
    const next = {
        defaultHashAlgorithm: params.default_hash_algorithm === undefined ? cfg.defaultHashAlgorithm : merged.defaultHashAlgorithm,
        defaultUuidVersion: params.default_uuid_version === undefined ? cfg.defaultUuidVersion : merged.defaultUuidVersion,
        jsonIndent: params.json_indent === undefined ? cfg.jsonIndent : merged.jsonIndent,
        jsonSortKeys: params.json_sort_keys === undefined ? cfg.jsonSortKeys : merged.jsonSortKeys,
        timestampDefaultUnit: params.timestamp_default_unit === undefined ? cfg.timestampDefaultUnit : merged.timestampDefaultUnit,
        base64UrlSafe: params.base64_url_safe === undefined ? cfg.base64UrlSafe : merged.base64UrlSafe,
        colorDefaultFormat: params.color_default_format === undefined ? cfg.colorDefaultFormat : merged.colorDefaultFormat,
    };
    await (0, config_1.saveDevToolkitConfig)({ configDir: ToolPkg.getConfigDir(), files: Tools.Files }, next);
    return { success: true, results: "Dev Toolkit settings saved.", ...next };
}
exports.json_format = (params) => wrap(jsonFormatTool, params);
exports.json_validate = (params) => wrap(jsonValidateTool, params);
exports.base64_encode = (params) => wrap(base64EncodeTool, params);
exports.base64_decode = (params) => wrap(base64DecodeTool, params);
exports.uuid_generate = (params) => wrap(uuidGenerateTool, params);
exports.url_encode = (params) => wrap(urlEncodeTool, params);
exports.url_decode = (params) => wrap(urlDecodeTool, params);
exports.hash_text = (params) => wrap(hashTextTool, params);
exports.regex_test = (params) => wrap(regexTestTool, params);
exports.cron_explain = (params) => wrap(cronExplainTool, params);
exports.timestamp_convert = (params) => wrap(timestampConvertTool, params);
exports.jwt_decode = (params) => wrap(jwtDecodeTool, params);
exports.color_convert = (params) => wrap(colorConvertTool, params);
exports.get_dev_toolkit_settings = () => wrap(getSettings, undefined);
exports.update_dev_toolkit_settings = (params) => wrap(updateSettings, params);
