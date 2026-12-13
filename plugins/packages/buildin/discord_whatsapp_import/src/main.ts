import type { FileDeps } from "./config";
import type { DiscordRuntime } from "./discord";
import type { ChatHost } from "./importer";

export interface TerminalRuntime {
  run(command: string, sessionName: string, waitMs: number): Promise<{ output: string; exitCode: number }>;
}

export interface ImportRuntime {
  deps: FileDeps;
  host: ChatHost;
  discord: DiscordRuntime;
  terminal: TerminalRuntime;
  getEnv(name: string): string | undefined;
}

/** Real host runtime. Every import creates a new chat; see importer.ts. */
export function realRuntime(): ImportRuntime {
  return {
    deps: { configDir: ToolPkg.getConfigDir(), files: Tools.Files },
    host: {
      async createNew(options) {
        const created: any = await Tools.Chat.createNew({ setAsCurrentChat: options.setAsCurrentChat });
        return { chatId: String(created?.chatId ?? "") };
      },
      updateTitle: (chatId, title) => Tools.Chat.updateTitle(chatId, title),
      updateGroup: (chatIds, group) => Tools.Chat.updateGroup(chatIds, group),
      updatePinned: (chatId, pinned) => Tools.Chat.updatePinned(chatId, pinned),
      updateLocked: (chatId, locked) => Tools.Chat.updateLocked(chatId, locked),
      switchTo: (chatId) => Tools.Chat.switchTo(chatId),
      deleteChat: (chatId) => Tools.Chat.deleteChat(chatId),
      async listChats(params) {
        const listed: any = await Tools.Chat.listChats({
          limit: params.limit,
          query: params.query,
          match: params.query ? "exact" : undefined,
        });
        const chats = Array.isArray(listed?.chats) ? listed.chats : [];
        return {
          chats: chats.map((chat: any) => ({
            id: String(chat.id ?? ""),
            title: String(chat.title ?? ""),
          })),
        };
      },
      async deliverPrepared(request) {
        const result: any = await Tools.Chat.deliverPrepared(request);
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
      writeExtension: (chatId, value) =>
        Tools.Chat.writeExtension({ kind: "chat", chatId }, value as never),
    },
    discord: {
      async http(request) {
        const response: any = await Tools.Net.http({
          url: request.url,
          method: request.method as never,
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
        const result: any = await Tools.System.terminal.run({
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
export function registerToolPkg(): boolean {
  return true;
}
