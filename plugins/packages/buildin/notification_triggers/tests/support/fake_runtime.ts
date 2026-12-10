import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { NotificationRuntime } from "../../src/poll";
import type { NotificationEntry } from "../../src/rules";

export class FakeNotificationRuntime implements NotificationRuntime {
  entries: NotificationEntry[] = [];
  notifications: { message: string; title?: string }[] = [];
  startedApps: string[] = [];
  commands: { command: string; waitMs: number }[] = [];
  chats: { chatId: string; message: string }[] = [];
  clock = 1000000;
  commandExitCode = 0;
  commandOutput = "";
  failGet = false;

  async getNotifications(limit: number, _includeOngoing: boolean): Promise<NotificationEntry[]> {
    if (this.failGet) throw new Error("host notifications unavailable");
    return this.entries.slice(0, limit);
  }

  async sendNotification(message: string, title?: string): Promise<unknown> {
    this.notifications.push({ message, title });
    return {};
  }

  async startApp(packageName: string): Promise<unknown> {
    this.startedApps.push(packageName);
    return {};
  }

  async terminalRun(command: string, waitMs: number): Promise<{ output: string; exitCode: number }> {
    this.commands.push({ command, waitMs });
    return { output: this.commandOutput, exitCode: this.commandExitCode };
  }

  async postToChat(chatId: string, message: string): Promise<unknown> {
    this.chats.push({ chatId, message });
    return {};
  }

  now(): number {
    return this.clock;
  }
}

export function tempDir(prefix = "notif_triggers_test_"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function makeFileDeps(dir: string): {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string }>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string): Promise<unknown>;
  };
} {
  return {
    configDir: dir,
    files: {
      async exists(p: string) { return { exists: fs.existsSync(p) }; },
      async read(p: string) { return { content: fs.readFileSync(p, "utf8") }; },
      async mkdir(p: string) { fs.mkdirSync(p, { recursive: true }); return {}; },
      async write(p: string, content: string) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content, "utf8"); return {}; },
    },
  };
}
