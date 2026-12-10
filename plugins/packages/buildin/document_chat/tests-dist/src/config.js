"use strict";
/**
 * Document Chat settings (com.operit.document_chat).
 *
 * Every retrieval option is stored here and exposed on the settings
 * screen: chunk size and overlap, how many chunks an answer may use, the
 * workspace root that is ingested, which extensions count as documents,
 * and whether hidden files are included. No hidden defaults.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOCUMENT_CHAT_INDEX_FILE = exports.DOCUMENT_CHAT_CONFIG_FILE = void 0;
exports.defaultDocumentChatConfig = defaultDocumentChatConfig;
exports.normalizeDocumentChatConfig = normalizeDocumentChatConfig;
exports.parseExtensions = parseExtensions;
exports.loadDocumentChatConfig = loadDocumentChatConfig;
exports.saveDocumentChatConfig = saveDocumentChatConfig;
exports.indexFilePath = indexFilePath;
exports.DOCUMENT_CHAT_CONFIG_FILE = "document_chat.json";
exports.DOCUMENT_CHAT_INDEX_FILE = "document_chat_index.json";
function defaultDocumentChatConfig() {
    return {
        workspaceRoot: "",
        chunkChars: 2000,
        chunkOverlap: 200,
        topK: 5,
        maxAnswerChars: 8000,
        extensions: ".md,.txt",
        includeHiddenFiles: false,
    };
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
function normalizeDocumentChatConfig(input) {
    const base = defaultDocumentChatConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    const extensions = typeof c.extensions === "string" && c.extensions.trim() !== "" ? c.extensions : base.extensions;
    return {
        workspaceRoot: typeof c.workspaceRoot === "string" ? c.workspaceRoot.trim() : "",
        chunkChars: clampInt(c.chunkChars, 500, 8000, base.chunkChars),
        chunkOverlap: clampInt(c.chunkOverlap, 0, 1000, base.chunkOverlap),
        topK: clampInt(c.topK, 1, 10, base.topK),
        maxAnswerChars: clampInt(c.maxAnswerChars, 1000, 32000, base.maxAnswerChars),
        extensions,
        includeHiddenFiles: c.includeHiddenFiles === true,
    };
}
function parseExtensions(extensions) {
    return extensions.split(",").map((e) => e.trim().toLowerCase()).filter((e) => e.startsWith(".") && e.length > 1);
}
function configFilePath(deps, fileName) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${fileName}`;
}
async function loadDocumentChatConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configFilePath(deps, exports.DOCUMENT_CHAT_CONFIG_FILE));
    }
    catch {
        return defaultDocumentChatConfig();
    }
    if (!found.exists)
        return defaultDocumentChatConfig();
    const raw = await deps.files.read(configFilePath(deps, exports.DOCUMENT_CHAT_CONFIG_FILE));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "")
        return defaultDocumentChatConfig();
    try {
        return normalizeDocumentChatConfig(JSON.parse(text));
    }
    catch {
        throw new Error("Document Chat settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveDocumentChatConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configFilePath(deps, exports.DOCUMENT_CHAT_CONFIG_FILE), JSON.stringify(normalizeDocumentChatConfig(config), null, 2));
}
function indexFilePath(deps) {
    return configFilePath(deps, exports.DOCUMENT_CHAT_INDEX_FILE);
}
