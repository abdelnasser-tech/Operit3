"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.realRuntimeForTools = realRuntimeForTools;
/** The real host runtime for notification trigger tools (same wiring as main.ts). */
function realRuntimeForTools() {
    return {
        async getNotifications(limit, includeOngoing) {
            const result = await Tools.System.getNotifications(limit, includeOngoing);
            const list = Array.isArray(result?.notifications) ? result.notifications : [];
            return list.map((n) => ({
                packageName: String(n.packageName ?? ""),
                text: String(n.text ?? ""),
                timestamp: typeof n.timestamp === "number" ? n.timestamp : Date.now(),
            }));
        },
        async sendNotification(message, title) {
            return Tools.System.sendNotification(message, title);
        },
        async startApp(packageName) {
            return Tools.System.startApp(packageName);
        },
        async terminalRun(command, waitMs) {
            const result = await Tools.System.terminal.run({
                sessionName: "notification-trigger",
                command,
                waitMs,
            });
            return { output: String(result?.output ?? ""), exitCode: typeof result?.exitCode === "number" ? result.exitCode : -1 };
        },
        async postToChat(chatId, message) {
            return Tools.Chat.sendMessage({
                kind: "submit",
                chatId,
                runtime: "main",
                input: { text: message, attachments: [], replyToMessageTimestamp: null },
                turn: { kind: "execute" },
                notifyReply: false,
            });
        },
        now() {
            return Date.now();
        },
    };
}
