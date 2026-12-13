/**
 * Remote Operit settings (com.operit.remote_operit_bundle).
 *
 * Operit 1 parity, new transport: Operit 1 examples/remote_operit called
 * another Operit over the LAN HTTP API with a base URL and a Bearer
 * token. Operit 2 and Operit 3 already have an authenticated peer-link
 * transport between paired devices, exposed to ToolPkgs as
 * Tools.device(nodeId). So the connection option here is the paired
 * device node ID, not a URL and token, and every Operit 1 chat option
 * (group, create_new_chat, chat_id, create_if_none, show_floating,
 * auto_exit_after_ms, stop_after, timeout) has a stored default below.
 * Peer-link options with no Operit 1 equivalent (floating mode, voice
 * entry, catalog listing, remote tool call gates, message and result
 * size limits) are stored the same way. Every option is shown in the
 * Remote Operit Setup screen and read by the tools, none is hidden and
 * none is a dead toggle.
 */

export type FloatingMode =
  | "WINDOW" | "BALL" | "VOICE_BALL" | "FULLSCREEN" | "RESULT_DISPLAY" | "SCREEN_OCR";

export const FLOATING_MODES: readonly FloatingMode[] = [
  "WINDOW", "BALL", "VOICE_BALL", "FULLSCREEN", "RESULT_DISPLAY", "SCREEN_OCR",
];

export interface RemoteOperitConfig {
  /** Paired device node ID, empty means use REMOTE_OPERIT_NODE_ID env. */
  nodeId: string;
  /** Human label for the paired device, empty means use the env value. */
  deviceLabel: string;
  /** Peer-link call timeout in ms, 1000 to 86400000. Operit 1 default. */
  timeoutMs: number;
  /** Default chat group (folder) on the remote device, empty means none. */
  group: string;
  /** remote_operit_chat creates a new remote chat by default. */
  createNewChat: boolean;
  /** Default remote chat ID, empty means the remote current chat. */
  chatId: string;
  /** Create a remote chat when none exists. Operit 1 default true. */
  createIfNone: boolean;
  /** Show the floating chat window on the remote device. */
  showFloating: boolean;
  /** Floating window mode when showFloating starts the service. */
  floatingMode: FloatingMode;
  /** Enter voice chat right after the floating service starts. */
  autoEnterVoiceChat: boolean;
  /** Keep an existing floating service instead of replacing it. */
  keepFloatingIfExists: boolean;
  /** Floating service startup wait in ms, 1000 to 120000. */
  floatingStartTimeoutMs: number;
  /** Stop the floating service this many ms after a chat, -1 disables. */
  autoExitAfterMs: number;
  /** Stop the remote chat service right after each chat request. */
  stopAfter: boolean;
  /** Ask the remote device to notify when the reply lands. */
  notifyReply: boolean;
  /** Make the target chat the remote current chat. */
  setAsCurrentChat: boolean;
  /** Test connection and list tools include tool names, not just counts. */
  includeCatalogNames: boolean;
  /** Cap on tool names returned by catalog listings, 0 to 500. */
  catalogNameLimit: number;
  /** Allow remote_operit_call_tool to run tools on the paired device. */
  allowRemoteToolCall: boolean;
  /** Comma-separated tool name prefixes allowed, empty means all. */
  allowedToolPrefixes: string;
  /** Comma-separated tool name prefixes blocked, empty means none. */
  blockedToolPrefixes: string;
  /** Reject chat messages longer than this, 0 means no limit. */
  maxMessageChars: number;
  /** Truncate the returned reply to this many chars, 0 means no limit. */
  resultMaxChars: number;
}

export const REMOTE_OPERIT_CONFIG_FILE = "remote_operit.json";
export const PACKAGE_VERSION = "0.2.0";

export function defaultRemoteOperitConfig(): RemoteOperitConfig {
  return {
    nodeId: "",
    deviceLabel: "",
    timeoutMs: 60000,
    group: "",
    createNewChat: false,
    chatId: "",
    createIfNone: true,
    showFloating: false,
    floatingMode: "WINDOW",
    autoEnterVoiceChat: false,
    keepFloatingIfExists: true,
    floatingStartTimeoutMs: 10000,
    autoExitAfterMs: -1,
    stopAfter: false,
    notifyReply: false,
    setAsCurrentChat: false,
    includeCatalogNames: false,
    catalogNameLimit: 50,
    allowRemoteToolCall: true,
    allowedToolPrefixes: "",
    blockedToolPrefixes: "",
    maxMessageChars: 0,
    resultMaxChars: 0,
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

function text(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === "string" ? value.slice(0, maxLength) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function normalizeRemoteOperitConfig(input: unknown): RemoteOperitConfig {
  const base = defaultRemoteOperitConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const floatingMode = typeof c.floatingMode === "string"
    && (FLOATING_MODES as readonly string[]).includes(c.floatingMode)
    ? (c.floatingMode as FloatingMode)
    : base.floatingMode;
  const autoExit = typeof c.autoExitAfterMs === "number" && Number.isFinite(c.autoExitAfterMs)
    ? Math.max(-1, Math.floor(c.autoExitAfterMs))
    : base.autoExitAfterMs;
  return {
    nodeId: text(c.nodeId, base.nodeId, 256).trim(),
    deviceLabel: text(c.deviceLabel, base.deviceLabel, 256).trim(),
    timeoutMs: clampInt(c.timeoutMs, 1000, 86400000, base.timeoutMs),
    group: text(c.group, base.group, 256).trim(),
    createNewChat: bool(c.createNewChat, base.createNewChat),
    chatId: text(c.chatId, base.chatId, 512).trim(),
    createIfNone: bool(c.createIfNone, base.createIfNone),
    showFloating: bool(c.showFloating, base.showFloating),
    floatingMode,
    autoEnterVoiceChat: bool(c.autoEnterVoiceChat, base.autoEnterVoiceChat),
    keepFloatingIfExists: bool(c.keepFloatingIfExists, base.keepFloatingIfExists),
    floatingStartTimeoutMs: clampInt(c.floatingStartTimeoutMs, 1000, 120000, base.floatingStartTimeoutMs),
    autoExitAfterMs: autoExit,
    stopAfter: bool(c.stopAfter, base.stopAfter),
    notifyReply: bool(c.notifyReply, base.notifyReply),
    setAsCurrentChat: bool(c.setAsCurrentChat, base.setAsCurrentChat),
    includeCatalogNames: bool(c.includeCatalogNames, base.includeCatalogNames),
    catalogNameLimit: clampInt(c.catalogNameLimit, 0, 500, base.catalogNameLimit),
    allowRemoteToolCall: bool(c.allowRemoteToolCall, base.allowRemoteToolCall),
    allowedToolPrefixes: text(c.allowedToolPrefixes, base.allowedToolPrefixes, 2048).trim(),
    blockedToolPrefixes: text(c.blockedToolPrefixes, base.blockedToolPrefixes, 2048).trim(),
    maxMessageChars: clampInt(c.maxMessageChars, 0, 10000000, base.maxMessageChars),
    resultMaxChars: clampInt(c.resultMaxChars, 0, 10000000, base.resultMaxChars),
  };
}

/**
 * Same rule Tools.device enforces: an exact nonblank node ID, at most
 * 256 chars, no whitespace or control characters. Checked here so the
 * setup screen and tools fail with setup instructions, not a raw
 * TypeError from the host.
 */
export function isValidNodeId(value: string): boolean {
  return value.length > 0 && value.length <= 256 && !/[\s\x00-\x1f\x7f]/.test(value);
}

export function parsePrefixes(value: string): string[] {
  return value.split(",").map((part) => part.trim()).filter((part) => part !== "");
}

/** Stored value wins, then env, then empty. */
export function resolveNodeId(
  config: RemoteOperitConfig,
  getEnv: (name: string) => string | undefined,
): string {
  if (config.nodeId) return config.nodeId;
  return (getEnv("REMOTE_OPERIT_NODE_ID") ?? "").trim();
}

export function resolveDeviceLabel(
  config: RemoteOperitConfig,
  getEnv: (name: string) => string | undefined,
): string {
  if (config.deviceLabel) return config.deviceLabel;
  return (getEnv("REMOTE_OPERIT_DEVICE_LABEL") ?? "").trim();
}

/** Stored timeout wins unless it is still the default and env is set. */
export function resolveTimeoutMs(
  config: RemoteOperitConfig,
  getEnv: (name: string) => string | undefined,
): number {
  if (config.timeoutMs !== defaultRemoteOperitConfig().timeoutMs) return config.timeoutMs;
  const raw = (getEnv("REMOTE_OPERIT_TIMEOUT_MS") ?? "").trim();
  if (!raw) return config.timeoutMs;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return config.timeoutMs;
  return Math.min(86400000, Math.max(1000, Math.floor(parsed)));
}

/** Settings view for tools and the setup screen status card. */
export function effectiveRemoteOperitConfig(
  config: RemoteOperitConfig,
  getEnv: (name: string) => string | undefined,
): Record<string, unknown> {
  const nodeId = resolveNodeId(config, getEnv);
  return {
    ...config,
    packageVersion: PACKAGE_VERSION,
    transport: "peer-link (Tools.device)",
    nodeIdEffective: nodeId,
    nodeIdSource: config.nodeId ? "settings" : nodeId ? "REMOTE_OPERIT_NODE_ID env" : "none",
    deviceLabelEffective: resolveDeviceLabel(config, getEnv),
    timeoutMsEffective: resolveTimeoutMs(config, getEnv),
    configured: isValidNodeId(nodeId),
  };
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

function configPath(deps: FileDeps): string {
  const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
  return `${dir}${REMOTE_OPERIT_CONFIG_FILE}`;
}

export async function loadRemoteOperitConfig(deps: FileDeps): Promise<RemoteOperitConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultRemoteOperitConfig();
  }
  if (!found.exists) return defaultRemoteOperitConfig();
  const raw = await deps.files.read(configPath(deps));
  const textValue = typeof raw === "string" ? raw : raw.content;
  if (textValue.trim() === "") return defaultRemoteOperitConfig();
  try {
    return normalizeRemoteOperitConfig(JSON.parse(textValue));
  } catch {
    throw new Error("Remote Operit settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveRemoteOperitConfig(
  deps: FileDeps,
  config: RemoteOperitConfig,
): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeRemoteOperitConfig(config), null, 2));
}
