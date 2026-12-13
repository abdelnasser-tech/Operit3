/**
 * Windows Control settings (com.operit.windows_bundle).
 *
 * Operit 1 parity: examples/windows_control read four env values
 * (WINDOWS_AGENT_BASE_URL, WINDOWS_AGENT_TOKEN,
 * WINDOWS_AGENT_DEFAULT_SHELL, WINDOWS_AGENT_TIMEOUT_MS) and hid every
 * other default in code (5000 ms connection test, 12000 char inline
 * output cap with save-to-file, utf8 encoding, screen process view,
 * 120x30 terminal, 16384 char process reads, depth 1 file lists,
 * 65536 byte segments). Here every one of those defaults is a stored
 * option shown in Windows Quick Setup and read by the tools, none is
 * hidden and none is a dead toggle. The four env values still work as
 * fallbacks when the stored value is empty or still the default.
 */

export type ShellMode = "powershell" | "pwsh" | "cmd";
export type AuthMode = "both" | "bearer" | "body";
export type LargeOutputMode = "save_file" | "inline" | "truncate";
export type TextEncoding = "utf8" | "utf16le" | "ascii" | "latin1";
export type ProcessViewMode = "screen" | "stream";

export const SHELL_MODES: readonly ShellMode[] = ["powershell", "pwsh", "cmd"];
export const AUTH_MODES: readonly AuthMode[] = ["both", "bearer", "body"];
export const LARGE_OUTPUT_MODES: readonly LargeOutputMode[] = ["save_file", "inline", "truncate"];
export const TEXT_ENCODINGS: readonly TextEncoding[] = ["utf8", "utf16le", "ascii", "latin1"];
export const PROCESS_VIEW_MODES: readonly ProcessViewMode[] = ["screen", "stream"];
export const PRESET_NAMES: readonly string[] = ["health_probe", "hostname", "whoami", "list_processes"];

export const PACKAGE_VERSION = "0.3.0";
export const WINDOWS_CONTROL_CONFIG_FILE = "windows_control.json";
export const PC_AGENT_RESOURCE_KEY = "pc_agent_zip";
export const DEFAULT_AGENT_PORT = 58321;

export interface WindowsControlConfig {
  /** Agent base URL, empty means use WINDOWS_AGENT_BASE_URL env. */
  baseUrl: string;
  /** Agent API token, empty means use WINDOWS_AGENT_TOKEN env. Never returned by tools. */
  token: string;
  /** Default shell for windows_exec and process sessions. Operit 1 default powershell. */
  defaultShell: ShellMode;
  /** Default command and API timeout in ms, 1000 to 600000. Operit 1 default 30000. */
  timeoutMs: number;
  /** Connection test budget in ms, 1000 to 120000. Operit 1 hard cap was 5000. */
  connectionTestTimeoutMs: number;
  /** Preset windows_test_connection runs to prove the command channel. */
  connectionTestPreset: string;
  /** Require the agent version to equal the package version exactly. Operit 1 behavior. */
  verifyVersion: boolean;
  /** How the token is sent: Authorization Bearer header, JSON body, or both. */
  authMode: AuthMode;
  /** Allow plain http to non-loopback hosts. The LAN agent speaks http by design. */
  allowInsecureHttp: boolean;
  /** Inline stdout plus stderr cap for windows_exec, 0 to 10000000 chars. Operit 1: 12000. */
  maxInlineOutputChars: number;
  /** What happens past the inline cap: save to a clean-on-exit file, inline anyway, or truncate. */
  largeOutputMode: LargeOutputMode;
  /** Default text encoding for file read, write, and edit. */
  defaultEncoding: TextEncoding;
  /** Default process read view: rendered screen or raw stream offsets. Agent default is screen. */
  defaultViewMode: ProcessViewMode;
  /** Default terminal columns for new and resized sessions, 1 to 400. Agent default 120. */
  defaultCols: number;
  /** Default terminal rows for new and resized sessions, 1 to 200. Agent default 30. */
  defaultRows: number;
  /** Default max chars per stream for process stream reads, 1 to 204800. Agent default 16384. */
  defaultMaxChars: number;
  /** Default max runtime for new sessions in ms, 0 means no forced timeout. */
  defaultMaxRuntimeMs: number;
  /** windows_process_list includes exited sessions by default. Operit 1 default true. */
  includeExitedDefault: boolean;
  /** windows_process_terminate removes the session record by default. Operit 1 default false. */
  removeOnTerminateDefault: boolean;
  /** Default directory list depth, 1 to 5. Agent default 1. */
  defaultListDepth: number;
  /** Default segment length in bytes for read offset/length mode, 1 to 2097152. Agent default 65536. */
  defaultSegmentLength: number;
  /** Default base64 read length in bytes, 0 means read to end of file (agent cap 16777216). */
  defaultBase64Length: number;
}

export function defaultWindowsControlConfig(): WindowsControlConfig {
  return {
    baseUrl: "",
    token: "",
    defaultShell: "powershell",
    timeoutMs: 30000,
    connectionTestTimeoutMs: 5000,
    connectionTestPreset: "whoami",
    verifyVersion: true,
    authMode: "both",
    allowInsecureHttp: true,
    maxInlineOutputChars: 12000,
    largeOutputMode: "save_file",
    defaultEncoding: "utf8",
    defaultViewMode: "screen",
    defaultCols: 120,
    defaultRows: 30,
    defaultMaxChars: 16384,
    defaultMaxRuntimeMs: 0,
    includeExitedDefault: true,
    removeOnTerminateDefault: false,
    defaultListDepth: 1,
    defaultSegmentLength: 65536,
    defaultBase64Length: 0,
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

function text(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function choice<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === "string" && (options as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function normalizeWindowsControlConfig(input: unknown): WindowsControlConfig {
  const base = defaultWindowsControlConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  return {
    baseUrl: text(c.baseUrl, base.baseUrl).trim(),
    token: text(c.token, base.token).trim(),
    defaultShell: choice(c.defaultShell, SHELL_MODES, base.defaultShell),
    timeoutMs: clampInt(c.timeoutMs, 1, 2147483647, base.timeoutMs),
    connectionTestTimeoutMs: clampInt(c.connectionTestTimeoutMs, 1, 2147483647, base.connectionTestTimeoutMs),
    connectionTestPreset: text(c.connectionTestPreset, base.connectionTestPreset).trim() || base.connectionTestPreset,
    verifyVersion: bool(c.verifyVersion, base.verifyVersion),
    authMode: choice(c.authMode, AUTH_MODES, base.authMode),
    allowInsecureHttp: bool(c.allowInsecureHttp, base.allowInsecureHttp),
    maxInlineOutputChars: clampInt(c.maxInlineOutputChars, 0, Number.MAX_SAFE_INTEGER, base.maxInlineOutputChars),
    largeOutputMode: choice(c.largeOutputMode, LARGE_OUTPUT_MODES, base.largeOutputMode),
    defaultEncoding: choice(c.defaultEncoding, TEXT_ENCODINGS, base.defaultEncoding),
    defaultViewMode: choice(c.defaultViewMode, PROCESS_VIEW_MODES, base.defaultViewMode),
    defaultCols: clampInt(c.defaultCols, 1, Number.MAX_SAFE_INTEGER, base.defaultCols),
    defaultRows: clampInt(c.defaultRows, 1, Number.MAX_SAFE_INTEGER, base.defaultRows),
    defaultMaxChars: clampInt(c.defaultMaxChars, 1, Number.MAX_SAFE_INTEGER, base.defaultMaxChars),
    defaultMaxRuntimeMs: clampInt(c.defaultMaxRuntimeMs, 0, 2147483647, base.defaultMaxRuntimeMs),
    includeExitedDefault: bool(c.includeExitedDefault, base.includeExitedDefault),
    removeOnTerminateDefault: bool(c.removeOnTerminateDefault, base.removeOnTerminateDefault),
    defaultListDepth: clampInt(c.defaultListDepth, 1, Number.MAX_SAFE_INTEGER, base.defaultListDepth),
    defaultSegmentLength: clampInt(c.defaultSegmentLength, 1, Number.MAX_SAFE_INTEGER, base.defaultSegmentLength),
    defaultBase64Length: clampInt(c.defaultBase64Length, 0, Number.MAX_SAFE_INTEGER, base.defaultBase64Length),
  };
}

/**
 * Normalizes a user typed agent address the way the Operit 1 setup
 * screen did: bare host gets http:// and the agent port 58321 (or the
 * port from the fallback URL), explicit scheme, port, and path are
 * kept. Returns "" for blank input.
 */
export function normalizeBaseUrlInput(input: string, fallbackBaseUrl = ""): string {
  const raw = input.trim().replace(/\/+$/, "");
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  const match = withScheme.match(/^(https?):\/\/([^/?#]+)([^?#]*)$/i);
  if (!match) return withScheme;
  const scheme = (match[1] ?? "http").toLowerCase();
  const authority = match[2] ?? "";
  const path = match[3] && match[3] !== "/" ? match[3].replace(/\/+$/, "") : "";
  const hostPort = splitAuthority(authority);
  if (!hostPort) return withScheme;
  const fallbackPort = extractPort(fallbackBaseUrl) ?? DEFAULT_AGENT_PORT;
  const port = hostPort.port ?? fallbackPort;
  return `${scheme}://${hostPort.host}:${port}${path}`;
}

function splitAuthority(authority: string): { host: string; port: number | null } | null {
  const value = authority.includes("@") ? authority.slice(authority.lastIndexOf("@") + 1) : authority;
  if (!value) return null;
  if (value.startsWith("[")) {
    const closing = value.indexOf("]");
    if (closing < 0) return null;
    const host = value.slice(0, closing + 1);
    const rest = value.slice(closing + 1);
    if (!rest) return { host, port: null };
    if (!rest.startsWith(":")) return null;
    const port = parsePort(rest.slice(1));
    return port === null ? null : { host, port };
  }
  const first = value.indexOf(":");
  const last = value.lastIndexOf(":");
  if (first < 0) return { host: value, port: null };
  if (first !== last) return null;
  const host = value.slice(0, last);
  if (!host) return null;
  const port = parsePort(value.slice(last + 1));
  return port === null ? null : { host, port };
}

function parsePort(raw: string): number | null {
  if (!raw.trim()) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 65535 ? value : null;
}

function extractPort(url: string): number | null {
  const match = url.trim().match(/^https?:\/\/([^/?#]+)/i);
  if (!match) return null;
  return splitAuthority(match[1] ?? "")?.port ?? null;
}

export function isLoopbackBaseUrl(baseUrl: string): boolean {
  const match = baseUrl.match(/^https?:\/\/([^/?#]+)/i);
  if (!match) return false;
  const host = (splitAuthority(match[1] ?? "")?.host ?? "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.startsWith("127.");
}

export interface ResolvedAgentConfig {
  baseUrl: string;
  token: string;
  baseUrlSource: "settings" | "WINDOWS_AGENT_BASE_URL env" | "none";
  tokenSource: "settings" | "WINDOWS_AGENT_TOKEN env" | "none";
  defaultShell: ShellMode;
  timeoutMs: number;
}

/** Stored value wins, then env, then the stored default. */
export function resolveAgentConfig(
  config: WindowsControlConfig,
  getEnv: (name: string) => string | undefined,
): ResolvedAgentConfig {
  const envBase = (getEnv("WINDOWS_AGENT_BASE_URL") ?? "").trim();
  const envToken = (getEnv("WINDOWS_AGENT_TOKEN") ?? "").trim();
  const baseRaw = config.baseUrl || envBase;
  const defaults = defaultWindowsControlConfig();
  let defaultShell = config.defaultShell;
  if (config.defaultShell === defaults.defaultShell) {
    const envShell = (getEnv("WINDOWS_AGENT_DEFAULT_SHELL") ?? "").trim().toLowerCase();
    if ((SHELL_MODES as readonly string[]).includes(envShell)) {
      defaultShell = envShell as ShellMode;
    }
  }
  let timeoutMs = config.timeoutMs;
  if (config.timeoutMs === defaults.timeoutMs) {
    const raw = (getEnv("WINDOWS_AGENT_TIMEOUT_MS") ?? "").trim();
    const parsed = Number(raw);
    if (raw && Number.isFinite(parsed) && parsed >= 1000 && parsed <= 600000) {
      timeoutMs = Math.floor(parsed);
    }
  }
  return {
    baseUrl: baseRaw ? normalizeBaseUrlInput(baseRaw) : "",
    token: config.token || envToken,
    baseUrlSource: config.baseUrl ? "settings" : envBase ? "WINDOWS_AGENT_BASE_URL env" : "none",
    tokenSource: config.token ? "settings" : envToken ? "WINDOWS_AGENT_TOKEN env" : "none",
    defaultShell,
    timeoutMs,
  };
}

/** Settings view for tools and the setup screen. The token itself is never included. */
export function effectiveWindowsControlConfig(
  config: WindowsControlConfig,
  getEnv: (name: string) => string | undefined,
): Record<string, unknown> {
  const resolved = resolveAgentConfig(config, getEnv);
  const { token: _storedToken, ...rest } = config;
  return {
    ...rest,
    packageVersion: PACKAGE_VERSION,
    baseUrlEffective: resolved.baseUrl,
    baseUrlSource: resolved.baseUrlSource,
    tokenConfigured: resolved.token !== "",
    tokenSource: resolved.tokenSource,
    defaultShellEffective: resolved.defaultShell,
    timeoutMsEffective: resolved.timeoutMs,
    configured: resolved.baseUrl !== "" && resolved.token !== "",
  };
}

/**
 * Parses the config text the PC agent wizard copies: JSON with
 * WINDOWS_AGENT_* keys, or KEY=value lines. Returns only the fields
 * present, so a partial paste merges instead of wiping settings.
 */
export function parsePastedAgentConfig(raw: string): Partial<WindowsControlConfig> {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("Paste the config copied from the PC agent wizard first.");
  const fields: Record<string, string> = {};
  if (trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      throw new Error(`Config JSON parse failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Config JSON must be an object with WINDOWS_AGENT_BASE_URL and WINDOWS_AGENT_TOKEN.");
    }
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value !== undefined && value !== null) fields[key] = String(value);
    }
  } else {
    for (const line of trimmed.split(/\r?\n/)) {
      const eq = line.indexOf("=");
      if (eq > 0) fields[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
  }
  const out: Partial<WindowsControlConfig> = {};
  const baseUrl = fields.WINDOWS_AGENT_BASE_URL ?? fields.baseUrl ?? fields.base_url ?? "";
  const token = fields.WINDOWS_AGENT_TOKEN ?? fields.token ?? fields.apiToken ?? "";
  const shell = (fields.WINDOWS_AGENT_DEFAULT_SHELL ?? fields.defaultShell ?? "").trim().toLowerCase();
  const timeoutRaw = fields.WINDOWS_AGENT_TIMEOUT_MS ?? fields.timeoutMs ?? "";
  if (baseUrl.trim()) out.baseUrl = normalizeBaseUrlInput(baseUrl);
  if (token.trim()) out.token = token.trim();
  if ((SHELL_MODES as readonly string[]).includes(shell)) out.defaultShell = shell as ShellMode;
  const timeout = Number(timeoutRaw);
  if (timeoutRaw.trim() && Number.isFinite(timeout) && timeout >= 1000 && timeout <= 600000) {
    out.timeoutMs = Math.floor(timeout);
  }
  if (out.baseUrl === undefined && out.token === undefined) {
    throw new Error("Pasted config has no WINDOWS_AGENT_BASE_URL or WINDOWS_AGENT_TOKEN.");
  }
  return out;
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
  return `${dir}${WINDOWS_CONTROL_CONFIG_FILE}`;
}

export async function loadWindowsControlConfig(deps: FileDeps): Promise<WindowsControlConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultWindowsControlConfig();
  }
  if (!found.exists) return defaultWindowsControlConfig();
  const raw = await deps.files.read(configPath(deps));
  const textValue = typeof raw === "string" ? raw : raw.content;
  if (textValue.trim() === "") return defaultWindowsControlConfig();
  try {
    return normalizeWindowsControlConfig(JSON.parse(textValue));
  } catch {
    throw new Error("Windows Control settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveWindowsControlConfig(
  deps: FileDeps,
  config: WindowsControlConfig,
): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeWindowsControlConfig(config), null, 2));
}
