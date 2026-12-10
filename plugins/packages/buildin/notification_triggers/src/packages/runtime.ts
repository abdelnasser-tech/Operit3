import type { NotificationRuntime } from "../poll";
import type { NotificationEntry } from "../rules";

/** The real host runtime for notification trigger tools (same wiring as main.ts). */
export function realRuntimeForTools(): NotificationRuntime {
  return {
    async getNotifications(limit: number, includeOngoing: boolean): Promise<NotificationEntry[]> {
      const result: any = await Tools.System.getNotifications(limit, includeOngoing);
      const list = Array.isArray(result?.notifications) ? result.notifications : [];
      return list.map((n: any) => ({
        packageName: String(n.packageName ?? ""),
        text: String(n.text ?? ""),
        timestamp: typeof n.timestamp === "number" ? n.timestamp : Date.now(),
      }));
    },
    async sendNotification(message: string, title?: string): Promise<unknown> {
      return Tools.System.sendNotification(message, title);
    },
    async startApp(packageName: string): Promise<unknown> {
      return Tools.System.startApp(packageName);
    },
    async terminalRun(command: string, waitMs: number): Promise<{ output: string; exitCode: number }> {
      const result: any = await Tools.System.terminal.run({
        sessionName: "notification-trigger",
        command,
        waitMs,
      });
      return { output: String(result?.output ?? ""), exitCode: typeof result?.exitCode === "number" ? result.exitCode : -1 };
    },
    async postToChat(chatId: string, message: string): Promise<unknown> {
      return Tools.Chat.sendMessage({
        kind: "submit",
        chatId,
        runtime: "main",
        input: { text: message, attachments: [], replyToMessageTimestamp: null },
        turn: { kind: "execute" },
        notifyReply: false,
      });
    },
    now(): number {
      return Date.now();
    },
  };
}
