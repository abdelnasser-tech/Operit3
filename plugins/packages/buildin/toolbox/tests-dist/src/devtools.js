"use strict";
/**
 * Toolbox developer tools: SQL viewer, HTML packager, Android intent and
 * broadcast command building, performance monitor parsing, UI hierarchy
 * debugging, avatar format inspection, and the help catalog.
 *
 * Pure logic only, no host calls, so every function is unit tested in node.
 * The tool layer in packages/toolbox_tools.ts wires these to Tools.Files and
 * the terminal. Nothing here fakes a result: command builders return the
 * exact command, parsers return only what the input actually contains, and
 * avatar inspection reports the detected backend format without claiming a
 * renderer exists for it.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.HELP_TOPICS = exports.PERF_SECTIONS = void 0;
exports.parseSqliteHeader = parseSqliteHeader;
exports.validateReadonlyQuery = validateReadonlyQuery;
exports.buildSqliteCommand = buildSqliteCommand;
exports.mimeForPath = mimeForPath;
exports.normalizeAssetRef = normalizeAssetRef;
exports.listHtmlAssetRefs = listHtmlAssetRefs;
exports.packageHtml = packageHtml;
exports.parseIntentExtras = parseIntentExtras;
exports.buildAmCommand = buildAmCommand;
exports.parseProcStat = parseProcStat;
exports.parseMemInfo = parseMemInfo;
exports.parseDumpsysBattery = parseDumpsysBattery;
exports.buildPerformanceCommand = buildPerformanceCommand;
exports.splitPerformanceOutput = splitPerformanceOutput;
exports.parseUiHierarchy = parseUiHierarchy;
exports.buildUiDumpCommand = buildUiDumpCommand;
exports.inspectAvatarBytes = inspectAvatarBytes;
exports.resolveAvatarEmotion = resolveAvatarEmotion;
exports.helpForTopic = helpForTopic;
const toolbox_js_1 = require("./toolbox.js");
function u16be(bytes, offset) {
    return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}
function u32be(bytes, offset) {
    return (((bytes[offset] ?? 0) * 0x1000000) +
        ((bytes[offset + 1] ?? 0) << 16) +
        ((bytes[offset + 2] ?? 0) << 8) +
        (bytes[offset + 3] ?? 0));
}
const SQLITE_MAGIC = "SQLite format 3\0";
/** Parses the 100 byte SQLite database header. Throws on a bad magic. */
function parseSqliteHeader(bytes) {
    if (bytes.length < 100) {
        throw new Error("File is " + bytes.length + " bytes, too small for a SQLite header (100 bytes)");
    }
    let magic = "";
    for (let i = 0; i < 16; i++)
        magic += String.fromCharCode(bytes[i] ?? 0);
    if (magic !== SQLITE_MAGIC) {
        throw new Error("Not a SQLite database: header magic is " + JSON.stringify(magic));
    }
    const rawPageSize = u16be(bytes, 16);
    const encodingCode = u32be(bytes, 56);
    const writeVersion = bytes[18] ?? 0;
    const readVersion = bytes[19] ?? 0;
    return {
        valid: true,
        pageSize: rawPageSize === 1 ? 65536 : rawPageSize,
        writeVersion,
        readVersion,
        reservedBytesPerPage: bytes[20] ?? 0,
        maxEmbeddedPayloadFraction: bytes[21] ?? 0,
        minEmbeddedPayloadFraction: bytes[22] ?? 0,
        leafPayloadFraction: bytes[23] ?? 0,
        fileChangeCounter: u32be(bytes, 24),
        databaseSizePages: u32be(bytes, 28),
        freelistTrunkPage: u32be(bytes, 32),
        freelistPages: u32be(bytes, 36),
        schemaCookie: u32be(bytes, 40),
        schemaFormat: u32be(bytes, 44),
        defaultCacheSizePages: u32be(bytes, 48),
        largestRootBtreePage: u32be(bytes, 52),
        encoding: encodingCode === 1 ? "UTF-8" : encodingCode === 2 ? "UTF-16le" : encodingCode === 3 ? "UTF-16be" : "unknown (" + encodingCode + ")",
        userVersion: u32be(bytes, 60),
        incrementalVacuum: u32be(bytes, 64) !== 0,
        applicationId: u32be(bytes, 68),
        versionValidFor: u32be(bytes, 92),
        sqliteVersion: u32be(bytes, 96),
        walMode: writeVersion === 2 && readVersion === 2,
    };
}
const WRITE_KEYWORDS = [
    "insert", "update", "delete", "drop", "alter", "create", "replace",
    "vacuum", "attach", "detach", "reindex", "truncate",
];
/**
 * Validates a query for read-only mode. Only one statement, starting with
 * SELECT, WITH, EXPLAIN, or PRAGMA, and no write keyword outside strings.
 */
function validateReadonlyQuery(query) {
    const trimmed = query.trim().replace(/;\s*$/, "");
    if (trimmed === "")
        throw new Error("query is empty");
    const withoutStrings = trimmed.replace(/'(?:[^']|'')*'/g, "''").replace(/"(?:[^"]|"")*"/g, '""');
    if (withoutStrings.includes(";")) {
        throw new Error("Read-only mode allows one statement only; remove the semicolon or set readonly false");
    }
    const first = (/^([A-Za-z]+)/.exec(trimmed)?.[1] ?? "").toLowerCase();
    if (!["select", "with", "explain", "pragma"].includes(first)) {
        throw new Error("Read-only mode only allows SELECT, WITH, EXPLAIN, or PRAGMA, got " +
            JSON.stringify(first || trimmed.slice(0, 20)) +
            "; set readonly false to run writes");
    }
    const lowered = withoutStrings.toLowerCase();
    for (const keyword of WRITE_KEYWORDS) {
        if (new RegExp("\\b" + keyword + "\\b").test(lowered)) {
            throw new Error("Read-only mode rejects the write keyword " + keyword.toUpperCase() + "; set readonly false to run it");
        }
    }
    return trimmed;
}
function checkIdentifier(name, value) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
        throw new Error(name + " must be a plain identifier (letters, digits, underscore), got " + JSON.stringify(value));
    }
    return value;
}
/** Builds the exact sqlite3 CLI command for a viewer mode. */
function buildSqliteCommand(options) {
    const binary = options.binary.trim();
    if (binary === "")
        throw new Error("sqlite binary must not be empty");
    if (options.path.trim() === "")
        throw new Error("path is required");
    const maxRows = Math.min(100000, Math.max(1, Math.floor(options.maxRows) || 1));
    const parts = [(0, toolbox_js_1.shellQuote)(binary)];
    if (options.readonly)
        parts.push("-readonly");
    parts.push("-batch", "-bail");
    if (options.outputFormat === "json")
        parts.push("-json");
    else if (options.outputFormat === "csv")
        parts.push("-csv", "-header");
    else if (options.outputFormat === "table")
        parts.push("-table");
    else
        parts.push("-list", "-header");
    parts.push((0, toolbox_js_1.shellQuote)(options.path));
    let statement;
    switch (options.mode) {
        case "tables":
            statement = "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name;";
            break;
        case "indexes":
            statement = "SELECT name, tbl_name AS table_name, sql FROM sqlite_master WHERE type='index' ORDER BY tbl_name, name;";
            break;
        case "views":
            statement = "SELECT name, sql FROM sqlite_master WHERE type='view' ORDER BY name;";
            break;
        case "triggers":
            statement = "SELECT name, tbl_name AS table_name, sql FROM sqlite_master WHERE type='trigger' ORDER BY tbl_name, name;";
            break;
        case "schema":
            statement = options.table
                ? "SELECT sql FROM sqlite_master WHERE name='" + checkIdentifier("table", options.table) + "';"
                : "SELECT type, name, tbl_name AS table_name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type, name;";
            break;
        case "pragma": {
            const pragma = checkIdentifier("pragma", (options.pragma ?? "table_list").trim());
            statement = options.table
                ? "PRAGMA " + pragma + "('" + checkIdentifier("table", options.table) + "');"
                : "PRAGMA " + pragma + ";";
            break;
        }
        case "integrity":
            statement = "PRAGMA integrity_check(" + maxRows + ");";
            break;
        case "query": {
            const raw = (options.query ?? "").trim();
            if (raw === "")
                throw new Error("query is required for mode query");
            statement = options.readonly ? validateReadonlyQuery(raw) : raw.replace(/;\s*$/, "");
            if (/^select\b/i.test(statement) && !/\blimit\b/i.test(statement)) {
                statement += " LIMIT " + maxRows;
            }
            statement += ";";
            break;
        }
        default:
            throw new Error("Unknown sql mode " + JSON.stringify(options.mode));
    }
    parts.push((0, toolbox_js_1.shellQuote)(statement));
    return parts.join(" ");
}
const MIME_BY_EXT = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
    webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon", bmp: "image/bmp",
    avif: "image/avif", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf",
    otf: "font/otf", mp3: "audio/mpeg", mp4: "video/mp4", webm: "video/webm",
};
function mimeForPath(path) {
    const ext = (/\.([A-Za-z0-9]+)(?:[?#].*)?$/.exec(path)?.[1] ?? "").toLowerCase();
    return MIME_BY_EXT[ext] ?? "application/octet-stream";
}
function isExternalRef(ref) {
    return /^(?:https?:)?\/\//i.test(ref) || /^(?:data|blob|mailto|tel|javascript):/i.test(ref) || ref.startsWith("#");
}
/** Normalizes a relative asset reference for lookup in the asset map. */
function normalizeAssetRef(ref) {
    let value = ref.trim().split(/[?#]/)[0] ?? "";
    try {
        value = decodeURIComponent(value);
    }
    catch { /* keep raw */ }
    value = value.replace(/^\.\//, "").replace(/^\//, "");
    const parts = [];
    for (const part of value.split("/")) {
        if (part === "" || part === ".")
            continue;
        if (part === "..")
            parts.pop();
        else
            parts.push(part);
    }
    return parts.join("/");
}
/** Lists local asset references an HTML file wants inlined. */
function listHtmlAssetRefs(html) {
    const css = [];
    const js = [];
    const images = [];
    for (const match of html.matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
        const tag = match[0];
        if (/rel\s*=\s*["'][^"']*stylesheet/i.test(tag) && !isExternalRef(match[1]))
            css.push(normalizeAssetRef(match[1]));
    }
    for (const match of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
        if (!isExternalRef(match[1]))
            js.push(normalizeAssetRef(match[1]));
    }
    for (const match of html.matchAll(/<(?:img|source|video|audio|input)\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
        if (!isExternalRef(match[1]))
            images.push(normalizeAssetRef(match[1]));
    }
    return { css, js, images };
}
function escapeHtmlText(value) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
/**
 * Packages HTML into one self-contained file by inlining local css, js, and
 * image assets from the supplied map. External references are left alone and
 * reported, missing local assets are reported and left as references, never
 * silently dropped.
 */
function packageHtml(html, assets, options) {
    const inlined = [];
    const missing = [];
    const skippedExternal = [];
    let out = html;
    const lookup = (ref) => assets[normalizeAssetRef(ref)];
    if (options.inlineCss) {
        out = out.replace(/<link\b[^>]*>/gi, (tag) => {
            if (!/rel\s*=\s*["'][^"']*stylesheet/i.test(tag))
                return tag;
            const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
            if (!href)
                return tag;
            if (isExternalRef(href)) {
                skippedExternal.push(href);
                return tag;
            }
            const asset = lookup(href);
            if (!asset || asset.text === undefined) {
                missing.push(normalizeAssetRef(href));
                return tag;
            }
            inlined.push(normalizeAssetRef(href));
            const media = /\bmedia\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
            const mediaAttr = media && media !== "all" ? ' media="' + media + '"' : "";
            return "<style" + mediaAttr + ">\n" + asset.text.replace(/<\/style/gi, "<\\/style") + "\n</style>";
        });
    }
    if (options.inlineJs) {
        out = out.replace(/<script\b([^>]*)>\s*<\/script>/gi, (whole, attrs) => {
            const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
            if (!src)
                return whole;
            if (isExternalRef(src)) {
                skippedExternal.push(src);
                return whole;
            }
            const asset = lookup(src);
            if (!asset || asset.text === undefined) {
                missing.push(normalizeAssetRef(src));
                return whole;
            }
            inlined.push(normalizeAssetRef(src));
            const keptAttrs = attrs
                .replace(/\bsrc\s*=\s*["'][^"']*["']/i, "")
                .replace(/\bdefer\b/i, "")
                .trim();
            return "<script" + (keptAttrs ? " " + keptAttrs : "") + ">\n" +
                asset.text.replace(/<\/script/gi, "<\\/script") + "\n</script>";
        });
    }
    if (options.inlineImages) {
        out = out.replace(/(<(?:img|source|video|audio|input)\b[^>]*\bsrc\s*=\s*["'])([^"']+)(["'])/gi, (whole, prefix, src, quote) => {
            if (isExternalRef(src)) {
                skippedExternal.push(src);
                return whole;
            }
            const asset = lookup(src);
            if (!asset || asset.base64 === undefined) {
                missing.push(normalizeAssetRef(src));
                return whole;
            }
            inlined.push(normalizeAssetRef(src));
            const mime = asset.mime ?? mimeForPath(src);
            return prefix + "data:" + mime + ";base64," + asset.base64 + quote;
        });
        out = out.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/gi, (whole, ref) => {
            if (isExternalRef(ref))
                return whole;
            const asset = lookup(ref);
            if (!asset || asset.base64 === undefined)
                return whole;
            inlined.push(normalizeAssetRef(ref));
            const mime = asset.mime ?? mimeForPath(ref);
            return "url(data:" + mime + ";base64," + asset.base64 + ")";
        });
    }
    if (options.stripComments) {
        out = out.replace(/<!--(?!\[if)[\s\S]*?-->/g, "");
    }
    const charset = options.charset.trim() || "utf-8";
    if (!/<meta\b[^>]*charset/i.test(out)) {
        if (/<head\b[^>]*>/i.test(out)) {
            out = out.replace(/<head\b([^>]*)>/i, '<head$1>\n<meta charset="' + charset + '">');
        }
        else {
            out = '<meta charset="' + charset + '">\n' + out;
        }
    }
    if (options.ensureViewport && !/<meta\b[^>]*name\s*=\s*["']viewport["']/i.test(out)) {
        const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">';
        if (/<head\b[^>]*>/i.test(out))
            out = out.replace(/<head\b([^>]*)>/i, "<head$1>\n" + viewport);
        else
            out = viewport + "\n" + out;
    }
    if (options.title !== undefined && options.title.trim() !== "") {
        const titleTag = "<title>" + escapeHtmlText(options.title.trim()) + "</title>";
        if (/<title\b[^>]*>[\s\S]*?<\/title>/i.test(out)) {
            out = out.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, titleTag);
        }
        else if (/<head\b[^>]*>/i.test(out)) {
            out = out.replace(/<head\b([^>]*)>/i, "<head$1>\n" + titleTag);
        }
        else {
            out = titleTag + "\n" + out;
        }
    }
    if (options.minify) {
        const preserved = [];
        out = out.replace(/<(pre|textarea|script|style)\b[\s\S]*?<\/\1>/gi, (block) => {
            preserved.push(block);
            return "\u0000" + (preserved.length - 1) + "\u0000";
        });
        out = out.replace(/>\s+</g, "><").replace(/[ \t]{2,}/g, " ").replace(/\n{2,}/g, "\n").trim();
        out = out.replace(/\u0000(\d+)\u0000/g, (_m, index) => preserved[Number(index)] ?? "");
    }
    const byteLength = (value) => {
        let bytes = 0;
        for (let i = 0; i < value.length; i++) {
            const code = value.charCodeAt(i);
            bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
        }
        return bytes;
    };
    return {
        html: out,
        inlined,
        missing: [...new Set(missing)],
        skippedExternal: [...new Set(skippedExternal)],
        originalBytes: byteLength(html),
        packagedBytes: byteLength(out),
    };
}
const EXTRA_FLAG = {
    string: "--es",
    int: "--ei",
    long: "--el",
    boolean: "--ez",
    float: "--ef",
    uri: "--eu",
    component: "--ecn",
    "string-array": "--esa",
    "int-array": "--eia",
};
function checkToken(name, value, pattern) {
    if (!pattern.test(value)) {
        throw new Error(name + " has an invalid value " + JSON.stringify(value));
    }
    return value;
}
/** Parses extras_json: an object of key to value, or key to {type, value}. */
function parseIntentExtras(raw) {
    if (raw === undefined || raw === null || raw === "")
        return [];
    let parsed = raw;
    if (typeof raw === "string") {
        try {
            parsed = JSON.parse(raw);
        }
        catch {
            throw new Error("extras_json is not valid JSON");
        }
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("extras_json must be a JSON object mapping extra keys to values");
    }
    const extras = [];
    for (const [key, value] of Object.entries(parsed)) {
        checkToken("extra key", key, /^[A-Za-z0-9_.\-]+$/);
        if (value !== null && typeof value === "object" && !Array.isArray(value)) {
            const spec = value;
            const type = String(spec.type ?? "string");
            if (!(type in EXTRA_FLAG)) {
                throw new Error("Extra " + key + " has unknown type " + JSON.stringify(spec.type) +
                    "; use one of " + Object.keys(EXTRA_FLAG).join(", "));
            }
            extras.push({ key, type, value: extraValueToString(key, type, spec.value) });
        }
        else if (Array.isArray(value)) {
            const allNumbers = value.every((v) => typeof v === "number");
            const type = allNumbers ? "int-array" : "string-array";
            extras.push({ key, type, value: value.map((v) => String(v)).join(",") });
        }
        else if (typeof value === "boolean") {
            extras.push({ key, type: "boolean", value: value ? "true" : "false" });
        }
        else if (typeof value === "number") {
            extras.push({ key, type: Number.isInteger(value) ? "int" : "float", value: String(value) });
        }
        else {
            extras.push({ key, type: "string", value: String(value) });
        }
    }
    return extras;
}
function extraValueToString(key, type, value) {
    if (value === undefined)
        throw new Error("Extra " + key + " is missing its value");
    if (Array.isArray(value))
        return value.map((v) => String(v)).join(",");
    if (type === "boolean") {
        if (typeof value === "boolean")
            return value ? "true" : "false";
        if (value === "true" || value === "false")
            return value;
        throw new Error("Extra " + key + " must be true or false");
    }
    if (type === "int" || type === "long") {
        const n = typeof value === "number" ? value : Number(value);
        if (!Number.isInteger(n))
            throw new Error("Extra " + key + " must be an integer, got " + JSON.stringify(value));
        return String(n);
    }
    if (type === "float") {
        const n = typeof value === "number" ? value : Number(value);
        if (!Number.isFinite(n))
            throw new Error("Extra " + key + " must be a number, got " + JSON.stringify(value));
        return String(n);
    }
    return String(value);
}
/**
 * Builds the exact `am` command for an activity, service, foreground
 * service, or broadcast intent, with every am option exposed. The command
 * runs in the terminal environment; on a Linux terminal without Android
 * tools it fails loudly instead of pretending the intent was sent.
 */
function buildAmCommand(options) {
    const verb = options.kind === "activity" ? "start"
        : options.kind === "service" ? "startservice"
            : options.kind === "foreground-service" ? "start-foreground-service"
                : "broadcast";
    const parts = ["am", verb];
    if (options.kind === "activity" && options.wait)
        parts.push("-W");
    if (options.debugLogResolution)
        parts.push("-D");
    if (options.selector)
        parts.push("--selector");
    if (options.action)
        parts.push("-a", (0, toolbox_js_1.shellQuote)(checkToken("action", options.action, /^[A-Za-z0-9_.\-]+$/)));
    if (options.dataUri)
        parts.push("-d", (0, toolbox_js_1.shellQuote)(options.dataUri));
    if (options.mimeType)
        parts.push("-t", (0, toolbox_js_1.shellQuote)(checkToken("mime_type", options.mimeType, /^[A-Za-z0-9!#$&^_.+\-]+\/[A-Za-z0-9!#$&^_.+\-]+$/)));
    for (const category of options.categories) {
        parts.push("-c", (0, toolbox_js_1.shellQuote)(checkToken("category", category, /^[A-Za-z0-9_.\-]+$/)));
    }
    if (options.component) {
        parts.push("-n", (0, toolbox_js_1.shellQuote)(checkToken("component", options.component, /^[A-Za-z0-9_.\-]+\/[A-Za-z0-9_.\-$]+$/)));
    }
    if (options.packageName) {
        parts.push("-p", (0, toolbox_js_1.shellQuote)(checkToken("package", options.packageName, /^[A-Za-z0-9_.\-]+$/)));
    }
    for (const flag of options.flags) {
        const value = flag.trim();
        if (/^0x[0-9a-fA-F]+$/.test(value) || /^-?\d+$/.test(value))
            parts.push("-f", value);
        else if (/^--[a-z][a-z0-9-]*$/.test(value))
            parts.push(value);
        else
            throw new Error("flag must be a number, a hex value like 0x10000000, or an am long flag like --activity-clear-top, got " + JSON.stringify(flag));
    }
    if (options.grantReadUriPermission)
        parts.push("--grant-read-uri-permission");
    if (options.grantWriteUriPermission)
        parts.push("--grant-write-uri-permission");
    if (options.grantPersistableUriPermission)
        parts.push("--grant-persistable-uri-permission");
    if (options.grantPrefixUriPermission)
        parts.push("--grant-prefix-uri-permission");
    if (options.includeStoppedPackages)
        parts.push("--include-stopped-packages");
    if (options.excludeStoppedPackages)
        parts.push("--exclude-stopped-packages");
    if (options.kind === "broadcast" && options.receiverPermission) {
        parts.push("--receiver-permission", (0, toolbox_js_1.shellQuote)(checkToken("receiver_permission", options.receiverPermission, /^[A-Za-z0-9_.\-]+$/)));
    }
    for (const extra of options.extras) {
        parts.push(EXTRA_FLAG[extra.type], (0, toolbox_js_1.shellQuote)(extra.key), (0, toolbox_js_1.shellQuote)(extra.value));
    }
    const user = options.user.trim();
    if (user !== "" && user !== "current") {
        if (!/^(?:-?\d+|all|current|foreground)$/.test(user)) {
            throw new Error("user must be a user id number, all, current, or foreground, got " + JSON.stringify(options.user));
        }
        parts.push("--user", user);
    }
    if (!options.action && !options.component && !options.dataUri) {
        throw new Error("Give at least one of action, component, or data_uri so the intent has a target");
    }
    return parts.join(" ");
}
function parseProcStat(text) {
    const parseLine = (fields) => {
        const n = fields.map((f) => Number(f) || 0);
        const total = n.reduce((sum, v) => sum + v, 0);
        const idleAll = (n[3] ?? 0) + (n[4] ?? 0);
        return {
            user: n[0] ?? 0, nice: n[1] ?? 0, system: n[2] ?? 0, idle: n[3] ?? 0,
            iowait: n[4] ?? 0, irq: n[5] ?? 0, softirq: n[6] ?? 0, steal: n[7] ?? 0,
            total,
            busyPercent: total > 0 ? Math.round(((total - idleAll) / total) * 1000) / 10 : 0,
        };
    };
    let cpu = null;
    const cores = [];
    let processes = null;
    let procsRunning = null;
    let procsBlocked = null;
    for (const line of text.split("\n")) {
        const fields = line.trim().split(/\s+/);
        if (fields[0] === "cpu")
            cpu = parseLine(fields.slice(1));
        else if (/^cpu\d+$/.test(fields[0] ?? ""))
            cores.push(parseLine(fields.slice(1)));
        else if (fields[0] === "processes")
            processes = Number(fields[1]) || null;
        else if (fields[0] === "procs_running")
            procsRunning = Number(fields[1]) || null;
        else if (fields[0] === "procs_blocked")
            procsBlocked = Number(fields[1]) || null;
    }
    if (!cpu)
        throw new Error("No cpu line found; this does not look like /proc/stat output");
    return { cpu, cores, processes, procsRunning, procsBlocked };
}
function parseMemInfo(text) {
    const raw = {};
    for (const line of text.split("\n")) {
        const match = /^([A-Za-z0-9_()]+):\s+(\d+)\s*kB/.exec(line.trim());
        if (match)
            raw[match[1]] = Number(match[2]);
    }
    if (Object.keys(raw).length === 0)
        throw new Error("No memory fields found; this does not look like /proc/meminfo output");
    const total = raw.MemTotal ?? null;
    const available = raw.MemAvailable ?? raw.MemFree ?? null;
    return {
        totalKb: total,
        freeKb: raw.MemFree ?? null,
        availableKb: raw.MemAvailable ?? null,
        buffersKb: raw.Buffers ?? null,
        cachedKb: raw.Cached ?? null,
        swapTotalKb: raw.SwapTotal ?? null,
        swapFreeKb: raw.SwapFree ?? null,
        usedPercent: total && available !== null ? Math.round(((total - available) / total) * 1000) / 10 : null,
        raw,
    };
}
const BATTERY_STATUS = { 1: "unknown", 2: "charging", 3: "discharging", 4: "not charging", 5: "full" };
const BATTERY_HEALTH = { 1: "unknown", 2: "good", 3: "overheat", 4: "dead", 5: "over voltage", 6: "unspecified failure", 7: "cold" };
function parseDumpsysBattery(text) {
    const fields = {};
    for (const line of text.split("\n")) {
        const match = /^\s*([A-Za-z ]+):\s*(.+?)\s*$/.exec(line);
        if (match)
            fields[match[1].trim().toLowerCase()] = match[2];
    }
    const num = (key) => {
        const value = fields[key];
        if (value === undefined)
            return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    };
    const bool = (key) => {
        const value = fields[key];
        if (value === "true")
            return true;
        if (value === "false")
            return false;
        return null;
    };
    const level = num("level");
    const scale = num("scale") ?? 100;
    const statusCode = num("status");
    const healthCode = num("health");
    const temperature = num("temperature");
    return {
        level,
        scale: fields.scale === undefined ? null : scale,
        percent: level !== null && scale > 0 ? Math.round((level / scale) * 1000) / 10 : null,
        status: statusCode !== null ? (BATTERY_STATUS[statusCode] ?? "code " + statusCode) : null,
        health: healthCode !== null ? (BATTERY_HEALTH[healthCode] ?? "code " + healthCode) : null,
        present: bool("present"),
        acPowered: bool("ac powered"),
        usbPowered: bool("usb powered"),
        wirelessPowered: bool("wireless powered"),
        voltageMv: num("voltage"),
        temperatureC: temperature !== null ? temperature / 10 : null,
        technology: fields.technology ?? null,
    };
}
exports.PERF_SECTIONS = ["cpu", "memory", "battery", "thermal", "storage", "uptime", "load"];
/** Builds one shell command collecting every requested section, marked. */
function buildPerformanceCommand(sections) {
    if (sections.length === 0)
        throw new Error("Give at least one performance section");
    const commands = {
        cpu: "cat /proc/stat",
        memory: "cat /proc/meminfo",
        battery: "dumpsys battery",
        thermal: "dumpsys thermalservice",
        storage: "df -h",
        uptime: "cat /proc/uptime",
        load: "cat /proc/loadavg",
    };
    return sections
        .map((section) => "echo '===PERF:" + section + "==='; " + commands[section] + " 2>&1")
        .join("; ");
}
/** Splits marked performance output back into sections. */
function splitPerformanceOutput(output) {
    const sections = {};
    let current = null;
    for (const line of output.split("\n")) {
        const marker = /^===PERF:([a-z]+)===$/.exec(line.trim());
        if (marker) {
            current = marker[1];
            sections[current] = "";
        }
        else if (current) {
            sections[current] += (sections[current] ? "\n" : "") + line;
        }
    }
    for (const key of Object.keys(sections))
        sections[key] = sections[key].trim();
    return sections;
}
function xmlAttr(tag, name) {
    const match = new RegExp("\\b" + name + '="([^"]*)"').exec(tag);
    if (!match)
        return "";
    return match[1]
        .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
/**
 * Parses a uiautomator hierarchy dump (the XML from `uiautomator dump` or
 * the accessibility tree) into a flat, filterable node list.
 */
function parseUiHierarchy(xml, options) {
    if (!/<hierarchy\b/.test(xml) && !/<node\b/.test(xml)) {
        throw new Error("Input does not look like a uiautomator hierarchy dump (no hierarchy or node elements)");
    }
    const maxNodes = Math.min(10000, Math.max(1, Math.floor(options.maxNodes) || 1));
    const search = options.searchText.trim().toLowerCase();
    const nodes = [];
    let total = 0;
    let depth = 0;
    const tagPattern = /<node\b[^>]*?(\/?)>|<\/node>/g;
    let match;
    while ((match = tagPattern.exec(xml)) !== null) {
        const tag = match[0];
        if (tag === "</node>") {
            depth = Math.max(0, depth - 1);
            continue;
        }
        const selfClosing = match[1] === "/";
        const node = {
            index: total,
            depth,
            className: xmlAttr(tag, "class"),
            packageName: xmlAttr(tag, "package"),
            text: xmlAttr(tag, "text"),
            contentDesc: xmlAttr(tag, "content-desc"),
            resourceId: xmlAttr(tag, "resource-id"),
            bounds: xmlAttr(tag, "bounds"),
            clickable: xmlAttr(tag, "clickable") === "true",
            longClickable: xmlAttr(tag, "long-clickable") === "true",
            scrollable: xmlAttr(tag, "scrollable") === "true",
            enabled: xmlAttr(tag, "enabled") !== "false",
            focused: xmlAttr(tag, "focused") === "true",
            selected: xmlAttr(tag, "selected") === "true",
            checkable: xmlAttr(tag, "checkable") === "true",
            checked: xmlAttr(tag, "checked") === "true",
            password: xmlAttr(tag, "password") === "true",
        };
        total++;
        if (!selfClosing)
            depth++;
        if (options.onlyClickable && !node.clickable && !node.longClickable)
            continue;
        if (options.onlyWithText && node.text === "" && node.contentDesc === "")
            continue;
        if (search !== "") {
            const haystack = (node.text + " " + node.contentDesc + " " + node.resourceId + " " + node.className).toLowerCase();
            if (!haystack.includes(search))
                continue;
        }
        if (nodes.length < maxNodes)
            nodes.push(node);
    }
    return { totalNodes: total, nodes, truncated: nodes.length >= maxNodes && total > nodes.length };
}
/** Builds the uiautomator dump command, then cats the dump file. */
function buildUiDumpCommand(dumpPath) {
    const path = dumpPath.trim() || "/sdcard/window_dump.xml";
    if (!/^[A-Za-z0-9_.\-/]+$/.test(path)) {
        throw new Error("dump_path must be a plain device path, got " + JSON.stringify(dumpPath));
    }
    return "uiautomator dump " + (0, toolbox_js_1.shellQuote)(path) + " >/dev/null 2>&1; cat " + (0, toolbox_js_1.shellQuote)(path);
}
function ascii(bytes, start, length) {
    let value = "";
    for (let i = 0; i < length && start + i < bytes.length; i++) {
        value += String.fromCharCode(bytes[start + i] ?? 0);
    }
    return value;
}
function u32le(bytes, offset) {
    return (bytes[offset] ?? 0) + ((bytes[offset + 1] ?? 0) << 8) +
        ((bytes[offset + 2] ?? 0) << 16) + ((bytes[offset + 3] ?? 0) * 0x1000000);
}
function u16le(bytes, offset) {
    return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}
const RENDERER_NOTES = {
    dragonbones: { available: false, note: "DragonBones skeleton detected. Chat avatars detect it, resolve the emotion against its declared animations, and show the poster or default avatar; the Operit 1 native DragonBones renderer is not bundled yet." },
    webp: { available: true, note: "WebP renders in chat avatars, animated WebP included, through the Flutter image pipeline." },
    mp4: { available: true, note: "MP4 avatar detected. Chat avatars play it muted and looping through video_player, with emotion and mood trigger clips, including MP4 content stored as .image." },
    gltf: { available: false, note: "glTF detected. Chat avatars detect it, resolve the emotion against its declared animations, and show the poster or default avatar; no 3D engine is bundled yet." },
    glb: { available: false, note: "Binary glTF (GLB) detected. Chat avatars detect it, resolve the emotion against its declared animations, and show the poster or default avatar; no 3D engine is bundled yet." },
    fbx: { available: false, note: "FBX detected. Operit 1 needed a native FBX module; Operit 3 has no FBX renderer yet." },
    "mmd-pmx": { available: false, note: "MMD PMX model detected. Operit 1 needed the Saba native viewer; Operit 3 has no MMD renderer yet." },
    "mmd-pmd": { available: false, note: "MMD PMD model detected. Operit 1 needed the Saba native viewer; Operit 3 has no MMD renderer yet." },
    gif: { available: true, note: "GIF renders in chat avatars through the Flutter image pipeline." },
    png: { available: true, note: "PNG renders in chat avatars." },
    jpeg: { available: true, note: "JPEG renders in chat avatars." },
    svg: { available: false, note: "SVG detected. Chat avatars load raster images; convert to PNG or WebP first." },
    unknown: { available: false, note: "Format not recognized from the file header. Check the file is a complete avatar model or image." },
};
/**
 * Detects which Operit 1 avatar backend a file belongs to from its header:
 * DragonBones, WebP, MP4, glTF/GLB, FBX, MMD PMX/PMD, plus plain images.
 * Reports honestly whether Operit 3 can render it today.
 */
function inspectAvatarBytes(bytes, fileName = "") {
    const finish = (backend, animated, width, height, version, detail) => ({
        backend, animated, width, height, version, detail,
        rendererAvailable: RENDERER_NOTES[backend].available,
        rendererNote: RENDERER_NOTES[backend].note,
    });
    if (bytes.length < 12) {
        return finish("unknown", null, null, null, null, "File is only " + bytes.length + " bytes, too small to identify");
    }
    const head = ascii(bytes, 0, Math.min(bytes.length, 4096));
    if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
        const animated = head.includes("ANIM") || head.includes("ANMF");
        let width = null;
        let height = null;
        const vp8x = head.indexOf("VP8X");
        if (vp8x >= 0 && bytes.length >= vp8x + 18) {
            width = 1 + ((bytes[vp8x + 12] ?? 0) | ((bytes[vp8x + 13] ?? 0) << 8) | ((bytes[vp8x + 14] ?? 0) << 16));
            height = 1 + ((bytes[vp8x + 15] ?? 0) | ((bytes[vp8x + 16] ?? 0) << 8) | ((bytes[vp8x + 17] ?? 0) << 16));
        }
        return finish("webp", animated, width, height, null, animated ? "Animated WebP with ANIM chunk" : "Still WebP image");
    }
    if (ascii(bytes, 4, 4) === "ftyp") {
        const brand = ascii(bytes, 8, 4).trim();
        return finish("mp4", true, null, null, brand, "MP4 container, major brand " + brand);
    }
    if (ascii(bytes, 0, 4) === "glTF") {
        const version = u32le(bytes, 4);
        let detail = "Binary glTF container";
        const chunkLength = u32le(bytes, 12);
        if (ascii(bytes, 16, 4) === "JSON" && chunkLength > 0) {
            try {
                const jsonText = ascii(bytes, 20, Math.min(chunkLength, 65536));
                const parsed = JSON.parse(jsonText);
                detail = "glTF " + (parsed.asset?.version ?? "?") +
                    (parsed.asset?.generator ? " from " + parsed.asset.generator : "") +
                    ", " + (parsed.meshes?.length ?? 0) + " mesh(es), " + (parsed.animations?.length ?? 0) + " animation(s)";
            }
            catch {
                detail = "Binary glTF container, JSON chunk did not parse";
            }
        }
        return finish("glb", null, null, null, String(version), detail);
    }
    if (head.startsWith("Kaydara FBX Binary")) {
        const version = u32le(bytes, 23);
        return finish("fbx", null, null, null, String(version), "Binary FBX, version " + version);
    }
    if (/FBXHeaderExtension|FBXVersion/.test(head)) {
        const version = /FBXVersion:\s*(\d+)/.exec(head)?.[1] ?? null;
        return finish("fbx", null, null, null, version, "ASCII FBX" + (version ? ", version " + version : ""));
    }
    if (ascii(bytes, 0, 4) === "PMX ") {
        const version = bytes.length > 8
            ? String(new DataView(new Uint8Array(bytes.slice(4, 8)).buffer).getFloat32(0, true))
            : null;
        return finish("mmd-pmx", null, null, null, version, "MMD PMX model" + (version ? " version " + version : ""));
    }
    if (ascii(bytes, 0, 3) === "Pmd") {
        return finish("mmd-pmd", null, null, null, null, "MMD PMD model");
    }
    if (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a") {
        return finish("gif", ascii(bytes, 0, 6) === "GIF89a", u16le(bytes, 6), u16le(bytes, 8), ascii(bytes, 3, 3), "GIF image");
    }
    if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG") {
        return finish("png", head.includes("acTL"), u32be(bytes, 16), u32be(bytes, 20), null, head.includes("acTL") ? "Animated PNG (APNG)" : "PNG image");
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
        return finish("jpeg", false, null, null, null, "JPEG image");
    }
    const trimmed = head.replace(/^\uFEFF/, "").trimStart();
    if (trimmed.startsWith("<") && /<svg\b/i.test(head)) {
        return finish("svg", /<animate/i.test(head), null, null, null, "SVG image");
    }
    if (trimmed.startsWith("{")) {
        try {
            const parsed = JSON.parse(ascii(bytes, 0, Math.min(bytes.length, 1048576)));
            const armature = parsed.armature;
            if (Array.isArray(armature) || "frameRate" in parsed && "armature" in parsed) {
                const animations = Array.isArray(armature) && armature[0] && Array.isArray(armature[0].animation)
                    ? armature[0].animation.length
                    : 0;
                return finish("dragonbones", true, null, null, typeof parsed.version === "string" ? parsed.version : null, "DragonBones skeleton JSON, " + (Array.isArray(armature) ? armature.length : 0) +
                    " armature(s), " + animations + " animation(s) in the first armature. Needs its texture atlas PNG and texture JSON beside it.");
            }
            const asset = parsed.asset;
            if (asset && typeof asset.version === "string") {
                const animations = Array.isArray(parsed.animations) ? parsed.animations.length : 0;
                return finish("gltf", animations > 0, null, null, asset.version, "glTF JSON " + asset.version + ", " + animations + " animation(s)");
            }
            if ("SubTexture" in parsed || "imagePath" in parsed) {
                return finish("dragonbones", null, null, null, null, "DragonBones texture atlas JSON. Pair it with the skeleton JSON and atlas PNG.");
            }
        }
        catch {
            return finish("unknown", null, null, null, null, "Starts like JSON but did not parse in the first megabyte; " + (fileName || "the file") + " may be truncated");
        }
    }
    return finish("unknown", null, null, null, null, "No known avatar or image header matched" + (fileName ? " for " + fileName : ""));
}
/**
 * Resolves an emotion name to an animation or sticker the avatar actually
 * has: explicit map first, then a same-name animation, then the configured
 * fallback chain. Returns null with the tried list when nothing matches,
 * never inventing an animation.
 */
function resolveAvatarEmotion(emotion, emotionMap, available, fallbackChain) {
    const requested = emotion.trim().toLowerCase();
    if (requested === "")
        throw new Error("emotion is required");
    const availableLower = new Map(available.map((name) => [name.toLowerCase(), name]));
    const tried = [];
    const mapped = emotionMap[requested] ?? emotionMap[emotion.trim()];
    if (mapped) {
        tried.push(mapped);
        const hit = availableLower.get(mapped.toLowerCase());
        if (hit)
            return { requested, resolved: hit, source: "map", tried };
    }
    tried.push(requested);
    const direct = availableLower.get(requested);
    if (direct)
        return { requested, resolved: direct, source: "direct", tried };
    for (const fallback of fallbackChain) {
        const name = fallback.trim().toLowerCase();
        if (name === "" || tried.includes(name))
            continue;
        tried.push(name);
        const hit = availableLower.get(name);
        if (hit)
            return { requested, resolved: hit, source: "fallback", tried };
    }
    return { requested, resolved: null, source: "none", tried };
}
exports.HELP_TOPICS = [
    {
        topic: "overview",
        title: "Toolbox overview",
        body: "Toolbox brings the Operit 1 toolbox screens back as tools with stored defaults: calculator, statistics, unit conversion, hex editor, table conversion, web reader, ffmpeg, SQL viewer, HTML packager, Android intent, send broadcast, performance monitor, UI debugger, tool tester, and avatar inspection. Every default lives in the Toolbox settings screen and in get_toolbox_settings / update_toolbox_settings. Ask toolbox_help with a topic for detail.",
    },
    {
        topic: "sql",
        title: "SQL viewer",
        body: "sql_inspect reads the 100 byte SQLite header with no binary needed: page size, encoding, WAL mode, schema cookie, user version. sql_query runs the sqlite3 CLI in the terminal environment in tables, schema, indexes, views, triggers, pragma, integrity, or query mode. Read-only is on by default: one SELECT, WITH, EXPLAIN, or PRAGMA statement, write keywords rejected, and -readonly passed to sqlite3. Set readonly false only for deliberate writes. Output formats: json, table, csv, list. SELECT without LIMIT gets the configured max rows.",
    },
    {
        topic: "html",
        title: "HTML packager",
        body: "html_package inlines local stylesheet, script, and image references into one self-contained HTML file, the Operit 1 HTML packager behavior. Give input_path or html text plus base_dir for assets. External http references are left alone and reported, missing local files are reported and left as references. Options: inline_css, inline_js, inline_images, minify, strip_comments, title, charset, ensure_viewport, output_path. Defaults are in Toolbox settings.",
    },
    {
        topic: "intent",
        title: "Android intent and send broadcast",
        body: "android_intent builds and runs an am command for an activity, service, or foreground service. send_broadcast is the broadcast form with receiver_permission. Every am option is exposed: action, data_uri, mime_type, categories, component, package, flags (numeric, hex, or long flags like --activity-clear-top), typed extras via extras_json, user, wait, URI permission grants, stopped-package handling, selector, and resolution debug logging. dry_run returns the exact command without running it. The command runs in the terminal environment, so it needs an Android shell there; a Linux terminal without am fails loudly.",
    },
    {
        topic: "performance",
        title: "Performance monitor",
        body: "performance_monitor collects cpu (/proc/stat with per-core busy percent), memory (/proc/meminfo with used percent), battery (dumpsys battery: level, status, health, voltage, temperature), thermal (dumpsys thermalservice raw), storage (df -h), uptime, and load average in one terminal command. Choose sections per call or set the default section list in Toolbox settings. Sections that fail on the device are reported with their raw output, not hidden.",
    },
    {
        topic: "ui",
        title: "UI debugger",
        body: "ui_debugger dumps the current screen hierarchy with uiautomator and parses it into nodes: class, package, text, content description, resource id, bounds, clickable, scrollable, focused, checked, password. Filter with only_clickable, only_with_text, search_text, and max_nodes. You can also pass xml text or an existing dump path instead of dumping live. It needs an Android shell in the terminal environment for a live dump.",
    },
    {
        topic: "tool_test",
        title: "Tool tester",
        body: "tool_test runs one Toolbox tool by name with params_json, repeats it the configured number of times, and reports per-run success, error, and milliseconds plus the last result. Use it to verify a tool and its settings before relying on it in a workflow. It only runs Toolbox tools, never arbitrary code.",
    },
    {
        topic: "avatar",
        title: "Avatar backends",
        body: "avatar_inspect identifies which Operit 1 avatar backend a file belongs to from its header: DragonBones skeleton or atlas JSON, animated or still WebP, MP4, glTF and GLB, binary and ASCII FBX, MMD PMX and PMD, GIF, PNG and APNG, JPEG, SVG. It reports dimensions and version where the header carries them and says plainly whether Operit 3 can render that backend in chat today: WebP, GIF, PNG, JPEG, and MP4 render now, MP4 muted and looping with emotion clips; DragonBones and glTF are detected with emotion animation resolution and a poster or default avatar, but have no in-chat model renderer yet; FBX and MMD are detected only. avatar_emotion_resolve maps an emotion to an animation the avatar actually has, using your map, a same-name match, then the configured fallback chain.",
    },
    {
        topic: "settings",
        title: "Toolbox settings",
        body: "Every option has a stored default, none is hidden. get_toolbox_settings shows all of them, update_toolbox_settings changes only the fields given, and the Toolbox settings screen in the app edits the same values. Per-call tool parameters always override the stored default for that call only.",
    },
];
function helpForTopic(topic) {
    const wanted = topic.trim().toLowerCase();
    if (wanted === "" || wanted === "help" || wanted === "list")
        return exports.HELP_TOPICS[0];
    const hit = exports.HELP_TOPICS.find((entry) => entry.topic === wanted);
    if (!hit) {
        throw new Error("Unknown help topic " + JSON.stringify(topic) + "; topics: " + exports.HELP_TOPICS.map((entry) => entry.topic).join(", "));
    }
    return hit;
}
