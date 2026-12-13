"use strict";
/**
 * Discord and WhatsApp import settings (com.operit.discord_whatsapp_import).
 *
 * Stored in the plugin config dir, never in the Core generic preference
 * store. Tokens live here or in a token file the user points at; no tool
 * ever returns a token value, only whether one is configured and where it
 * came from. Tokens are never written to the import registry, to an archive
 * file, or to a chat.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.REGISTRY_FILE = exports.CONFIG_FILE = void 0;
exports.defaultChatImportConfig = defaultChatImportConfig;
exports.normalizeChatImportConfig = normalizeChatImportConfig;
exports.readTextFile = readTextFile;
exports.loadChatImportConfig = loadChatImportConfig;
exports.saveChatImportConfig = saveChatImportConfig;
exports.loadRegistry = loadRegistry;
exports.saveRegistry = saveRegistry;
exports.redactedConfig = redactedConfig;
const model_1 = require("./model");
exports.CONFIG_FILE = "discord_whatsapp_import.json";
exports.REGISTRY_FILE = "chat_import_registry.json";
function defaultChatImportConfig() {
    return {
        discordToken: "",
        discordAuthScheme: "bot",
        discordTokenFile: "",
        discordApiBase: "https://discord.com/api/v10",
        discordSelfUserId: "",
        discordSelfAuthorName: "",
        discordDefaultChannelId: "",
        whatsappMsgstorePath: "/sdcard/Download/Operit/wapp/msgstore.db",
        whatsappWaDbPath: "/sdcard/Download/Operit/wapp/wa.db",
        whatsappSelfName: "",
        whatsappDateOrder: "auto",
        whatsappTimestampOffsetMinutes: 0,
        whatsappWorkDir: "/sdcard/Download/Operit/chat_import",
        pythonCommand: "python3",
        terminalSession: "chat-import",
        terminalWaitMs: 120000,
        defaults: (0, model_1.defaultImportOptions)(),
    };
}
function str(value, fallback) {
    return typeof value === "string" ? value.trim() : fallback;
}
function int(value, fallback, min, max) {
    const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}
function normalizeChatImportConfig(input) {
    const base = defaultChatImportConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    const scheme = c.discordAuthScheme;
    const dateOrder = c.whatsappDateOrder;
    const storedDefaults = (c.defaults !== null && typeof c.defaults === "object" && !Array.isArray(c.defaults))
        ? c.defaults
        : {};
    return {
        discordToken: typeof c.discordToken === "string" ? c.discordToken.trim() : "",
        discordAuthScheme: scheme === "user" || scheme === "raw" ? scheme : "bot",
        discordTokenFile: str(c.discordTokenFile, base.discordTokenFile),
        discordApiBase: str(c.discordApiBase, base.discordApiBase).replace(/\/+$/, "") || base.discordApiBase,
        discordSelfUserId: str(c.discordSelfUserId, ""),
        discordSelfAuthorName: str(c.discordSelfAuthorName, ""),
        discordDefaultChannelId: str(c.discordDefaultChannelId, ""),
        whatsappMsgstorePath: str(c.whatsappMsgstorePath, base.whatsappMsgstorePath) || base.whatsappMsgstorePath,
        whatsappWaDbPath: str(c.whatsappWaDbPath, base.whatsappWaDbPath) || base.whatsappWaDbPath,
        whatsappSelfName: str(c.whatsappSelfName, ""),
        whatsappDateOrder: dateOrder === "dmy" || dateOrder === "mdy" ? dateOrder : "auto",
        whatsappTimestampOffsetMinutes: int(c.whatsappTimestampOffsetMinutes, 0, -10080, 10080),
        whatsappWorkDir: str(c.whatsappWorkDir, base.whatsappWorkDir) || base.whatsappWorkDir,
        pythonCommand: str(c.pythonCommand, base.pythonCommand) || base.pythonCommand,
        terminalSession: str(c.terminalSession, base.terminalSession) || base.terminalSession,
        terminalWaitMs: int(c.terminalWaitMs, base.terminalWaitMs, 1000, 1800000),
        defaults: { ...base.defaults, ...storedDefaults },
    };
}
function joinPath(dir, name) {
    return dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`;
}
async function readTextFile(deps, path) {
    const raw = await deps.files.read(path);
    return typeof raw === "string" ? raw : String(raw?.content ?? "");
}
async function loadChatImportConfig(deps) {
    const path = joinPath(deps.configDir, exports.CONFIG_FILE);
    let found;
    try {
        found = await deps.files.exists(path);
    }
    catch {
        return defaultChatImportConfig();
    }
    if (!found.exists)
        return defaultChatImportConfig();
    const text = await readTextFile(deps, path);
    if (text.trim() === "")
        return defaultChatImportConfig();
    try {
        return normalizeChatImportConfig(JSON.parse(text));
    }
    catch {
        throw new Error("Discord/WhatsApp import settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveChatImportConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(joinPath(deps.configDir, exports.CONFIG_FILE), JSON.stringify(normalizeChatImportConfig(config), null, 2));
}
async function loadRegistry(deps) {
    const path = joinPath(deps.configDir, exports.REGISTRY_FILE);
    try {
        const found = await deps.files.exists(path);
        if (!found.exists)
            return [];
        const parsed = JSON.parse(await readTextFile(deps, path));
        return Array.isArray(parsed) ? parsed : [];
    }
    catch {
        return [];
    }
}
async function saveRegistry(deps, entries) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(joinPath(deps.configDir, exports.REGISTRY_FILE), JSON.stringify(entries, null, 2));
}
/** Config view safe to return from a tool: token presence only, never values. */
function redactedConfig(config) {
    return {
        discordTokenConfigured: config.discordToken !== "",
        discordAuthScheme: config.discordAuthScheme,
        discordTokenFile: config.discordTokenFile,
        discordApiBase: config.discordApiBase,
        discordSelfUserId: config.discordSelfUserId,
        discordSelfAuthorName: config.discordSelfAuthorName,
        discordDefaultChannelId: config.discordDefaultChannelId,
        whatsappMsgstorePath: config.whatsappMsgstorePath,
        whatsappWaDbPath: config.whatsappWaDbPath,
        whatsappSelfName: config.whatsappSelfName,
        whatsappDateOrder: config.whatsappDateOrder,
        whatsappTimestampOffsetMinutes: config.whatsappTimestampOffsetMinutes,
        whatsappWorkDir: config.whatsappWorkDir,
        pythonCommand: config.pythonCommand,
        terminalSession: config.terminalSession,
        terminalWaitMs: config.terminalWaitMs,
        defaults: config.defaults,
    };
}
