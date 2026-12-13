"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.realRuntime = realRuntime;
exports.registerToolPkg = registerToolPkg;
/** Real host runtime. Every import creates a new chat; see importer.ts. */
function realRuntime() {
    return {
        deps: { configDir: ToolPkg.getConfigDir(), files: Tools.Files },
        host: {
            async createNew(options) {
                const created = await Tools.Chat.createNew({ setAsCurrentChat: options.setAsCurrentChat });
                return { chatId: String(created?.chatId ?? "") };
            },
            updateTitle: (chatId, title) => Tools.Chat.updateTitle(chatId, title),
            updateGroup: (chatIds, group) => Tools.Chat.updateGroup(chatIds, group),
            updatePinned: (chatId, pinned) => Tools.Chat.updatePinned(chatId, pinned),
            updateLocked: (chatId, locked) => Tools.Chat.updateLocked(chatId, locked),
            switchTo: (chatId) => Tools.Chat.switchTo(chatId),
            deleteChat: (chatId) => Tools.Chat.deleteChat(chatId),
            async listChats(params) {
                const listed = await Tools.Chat.listChats({
                    limit: params.limit,
                    query: params.query,
                    match: params.query ? "exact" : undefined,
                });
                const chats = Array.isArray(listed?.chats) ? listed.chats : [];
                return {
                    chats: chats.map((chat) => ({
                        id: String(chat.id ?? ""),
                        title: String(chat.title ?? ""),
                    })),
                };
            },
            async deliverPrepared(request) {
                const result = await Tools.Chat.deliverPrepared(request);
                return { duplicate: result?.duplicate === true };
            },
            sendRecordOnly: (chatId, text) => Tools.Chat.sendMessage({
                kind: "submit",
                chatId,
                runtime: "main",
                input: { text, attachments: [], replyToMessageTimestamp: null },
                turn: { kind: "record_only" },
                notifyReply: false,
            }),
            writeExtension: (chatId, value) => Tools.Chat.writeExtension({ kind: "chat", chatId }, value),
        },
        discord: {
            async http(request) {
                const response = await Tools.Net.http({
                    url: request.url,
                    method: request.method,
                    headers: request.headers,
                    body: request.body,
                });
                return {
                    status: typeof response?.statusCode === "number" ? response.statusCode : 0,
                    body: String(response?.content ?? ""),
                };
            },
            sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        },
        terminal: {
            async run(command, sessionName, waitMs) {
                const result = await Tools.System.terminal.run({
                    sessionName,
                    command,
                    waitMs,
                });
                return {
                    output: String(result?.output ?? ""),
                    exitCode: typeof result?.exitCode === "number" ? result.exitCode : -1,
                };
            },
        },
        getEnv: (name) => getEnv(name),
    };
}
/** Registers the package. No hooks: imports only run when asked. */
function registerToolPkg() {
    return true;
}
