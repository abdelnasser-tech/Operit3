/**
 * Discord and WhatsApp import settings (com.operit.discord_whatsapp_import).
 *
 * Stored in the plugin config dir, never in the Core generic preference
 * store. Tokens live here or in a token file the user points at; no tool
 * ever returns a token value, only whether one is configured and where it
 * came from. Tokens are never written to the import registry, to an archive
 * file, or to a chat.
 */

import { defaultImportOptions, type ImportOptions } from "./model";

export type DiscordAuthScheme = "bot" | "user" | "raw";

export interface ChatImportConfig {
  /** Discord bot or user token. Write-only from the tools' point of view. */
  discordToken: string;
  /** bot sends "Bot <token>", user and raw send the token as-is. */
  discordAuthScheme: DiscordAuthScheme;
  /** Path to a file holding the Discord token, read at import time. */
  discordTokenFile: string;
  discordApiBase: string;
  /** Own Discord user id, used to mark self messages. Empty auto-detects live. */
  discordSelfUserId: string;
  discordSelfAuthorName: string;
  /** Default Discord channel for live imports. */
  discordDefaultChannelId: string;
  /** WhatsApp database snapshot paths, as copied off the phone. */
  whatsappMsgstorePath: string;
  whatsappWaDbPath: string;
  /** Own display name in WhatsApp text exports. */
  whatsappSelfName: string;
  /** auto, dmy, or mdy for ambiguous export dates. */
  whatsappDateOrder: "auto" | "dmy" | "mdy";
  /** Minutes added to WhatsApp database timestamps. Default 0. */
  whatsappTimestampOffsetMinutes: number;
  /** Directory the extractor script and its JSON output are written to. */
  whatsappWorkDir: string;
  pythonCommand: string;
  terminalSession: string;
  terminalWaitMs: number;
  /** Defaults every import option starts from. All overridable per call. */
  defaults: ImportOptions;
}

export const CONFIG_FILE = "discord_whatsapp_import.json";
export const REGISTRY_FILE = "chat_import_registry.json";

export function defaultChatImportConfig(): ChatImportConfig {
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
    defaults: defaultImportOptions(),
  };
}

function str(value: unknown, fallback: string): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function int(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

export function normalizeChatImportConfig(input: unknown): ChatImportConfig {
  const base = defaultChatImportConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const scheme = c.discordAuthScheme;
  const dateOrder = c.whatsappDateOrder;
  const storedDefaults = (c.defaults !== null && typeof c.defaults === "object" && !Array.isArray(c.defaults))
    ? c.defaults as Record<string, unknown>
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
    defaults: { ...base.defaults, ...(storedDefaults as Partial<ImportOptions>) },
  };
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
    deleteFile?(path: string, recursive?: boolean): Promise<unknown>;
  };
}

function joinPath(dir: string, name: string): string {
  return dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`;
}

export async function readTextFile(deps: FileDeps, path: string): Promise<string> {
  const raw = await deps.files.read(path);
  return typeof raw === "string" ? raw : String(raw?.content ?? "");
}

export async function loadChatImportConfig(deps: FileDeps): Promise<ChatImportConfig> {
  const path = joinPath(deps.configDir, CONFIG_FILE);
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(path);
  } catch {
    return defaultChatImportConfig();
  }
  if (!found.exists) return defaultChatImportConfig();
  const text = await readTextFile(deps, path);
  if (text.trim() === "") return defaultChatImportConfig();
  try {
    return normalizeChatImportConfig(JSON.parse(text));
  } catch {
    throw new Error("Discord/WhatsApp import settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveChatImportConfig(deps: FileDeps, config: ChatImportConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(
    joinPath(deps.configDir, CONFIG_FILE),
    JSON.stringify(normalizeChatImportConfig(config), null, 2),
  );
}

export interface RegistryEntry {
  fingerprint: string;
  source: string;
  sourceId: string;
  title: string;
  destination: string;
  chatId: string;
  archivePath: string;
  archiveChatId: string;
  messageCount: number;
  importedAt: number;
  status: "complete" | "partial";
}

export async function loadRegistry(deps: FileDeps): Promise<RegistryEntry[]> {
  const path = joinPath(deps.configDir, REGISTRY_FILE);
  try {
    const found = await deps.files.exists(path);
    if (!found.exists) return [];
    const parsed = JSON.parse(await readTextFile(deps, path));
    return Array.isArray(parsed) ? parsed as RegistryEntry[] : [];
  } catch {
    return [];
  }
}

export async function saveRegistry(deps: FileDeps, entries: RegistryEntry[]): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(joinPath(deps.configDir, REGISTRY_FILE), JSON.stringify(entries, null, 2));
}

/** Config view safe to return from a tool: token presence only, never values. */
export function redactedConfig(config: ChatImportConfig): Record<string, unknown> {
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
