/**
 * Operit PC Agent HTTP client.
 *
 * Operit 1 client behavior kept: health version check before every
 * call, token auth on every command, process, and file endpoint,
 * large windows_exec output saved to a clean-on-exit file, connection
 * test runs the whoami preset inside one timeout budget.
 *
 * Operit 3 additions: the token also goes in the Authorization Bearer
 * header (authMode picks header, body, or both; body keeps old 0.2.x
 * agents working), every agent endpoint the Operit 1 client never
 * exposed is reachable (presets, agent config read and update,
 * startup state and bind recovery, process resize, file list,
 * base64 read and write, process screen view, terminal size on
 * start), and every default comes from stored settings.
 */
import {
  PACKAGE_VERSION, isLoopbackBaseUrl, resolveAgentConfig,
  type ShellMode, type WindowsControlConfig,
} from "./config";

export interface HttpRequestOptions {
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: Record<string, unknown>;
  connect_timeout: number;
  read_timeout: number;
  validateStatus: boolean;
}

export interface HttpResponse {
  statusCode: number;
  content: string;
  url: string;
}

export interface AgentDeps {
  config: WindowsControlConfig;
  getEnv: (name: string) => string | undefined;
  http: (options: HttpRequestOptions) => Promise<HttpResponse>;
  /** Saves large exec output, returns the file path. */
  saveLargeOutput: (fileName: string, content: string) => Promise<string>;
  now?: () => number;
}

export type AgentResult = Record<string, unknown> & { success: boolean };

function asText(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function parseJson(content: string): Record<string, unknown> {
  const text = content.trim();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { value: parsed };
  } catch (error) {
    throw new Error(`Agent response is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function parseTimeoutMs(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1000 || parsed > 600000) {
    throw new Error("Invalid timeout_ms, expected 1000..600000");
  }
  return Math.floor(parsed);
}

export function optionalNonNegativeInt(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`Invalid ${field}, expected non-negative integer`);
  return Math.floor(parsed);
}

export function optionalPositiveInt(value: unknown, field: string, max?: number): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) throw new Error(`Invalid ${field}, expected integer >= 1`);
  const floored = Math.floor(parsed);
  if (max !== undefined && floored > max) throw new Error(`Invalid ${field}, expected integer <= ${max}`);
  return floored;
}

export function normalizeShell(value: unknown, fallback: ShellMode): ShellMode {
  const raw = asText(value).trim().toLowerCase();
  if (raw === "powershell" || raw === "pwsh" || raw === "cmd") return raw;
  if (raw === "") return fallback;
  throw new Error(`Invalid shell: ${raw}. Expected powershell, pwsh, or cmd.`);
}

interface Session {
  baseUrl: string;
  token: string;
  defaultShell: ShellMode;
  timeoutMs: number;
  agentVersion: string;
  health: Record<string, unknown>;
}

function requireConfigured(deps: AgentDeps): Omit<Session, "agentVersion" | "health"> {
  const resolved = resolveAgentConfig(deps.config, deps.getEnv);
  if (!resolved.baseUrl) {
    throw new Error("Windows agent is not configured: missing base URL. Open Windows Quick Setup in the toolbox, export the PC agent ZIP to the Windows PC, run operit_pc_agent.bat, finish the web wizard, and paste the copied config. Or set WINDOWS_AGENT_BASE_URL.");
  }
  if (!resolved.token) {
    throw new Error("Windows agent is not configured: missing API token. Paste the config copied from the PC agent web wizard in Windows Quick Setup, or set WINDOWS_AGENT_TOKEN.");
  }
  if (!deps.config.allowInsecureHttp
    && resolved.baseUrl.toLowerCase().startsWith("http://")
    && !isLoopbackBaseUrl(resolved.baseUrl)) {
    throw new Error("Plain http to a non-loopback agent is disabled by the Allow insecure HTTP setting. Use an https base URL or turn that setting on in Windows Quick Setup.");
  }
  return {
    baseUrl: resolved.baseUrl,
    token: resolved.token,
    defaultShell: resolved.defaultShell,
    timeoutMs: resolved.timeoutMs,
  };
}

function authHeaders(deps: AgentDeps, token: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (deps.config.authMode !== "body") headers.Authorization = `Bearer ${token}`;
  return headers;
}

function authBody(deps: AgentDeps, token: string, body: Record<string, unknown>): Record<string, unknown> {
  return deps.config.authMode === "bearer" ? body : { ...body, token };
}

async function httpRequest(
  deps: AgentDeps,
  session: Omit<Session, "agentVersion" | "health">,
  path: string,
  method: "GET" | "POST",
  body: Record<string, unknown> | null,
  timeoutMs: number,
  strictTimeout = false,
): Promise<{ statusCode: number; data: Record<string, unknown> }> {
  const timeoutSeconds = Math.max(1, Math.floor(timeoutMs / 1000));
  const response = await deps.http({
    url: `${session.baseUrl}${path}`,
    method,
    headers: authHeaders(deps, session.token),
    body: body === null ? undefined : authBody(deps, session.token, body),
    connect_timeout: strictTimeout ? timeoutSeconds : Math.min(timeoutSeconds, 10),
    read_timeout: strictTimeout ? timeoutSeconds : timeoutSeconds + 5,
    validateStatus: false,
  });
  return { statusCode: response.statusCode, data: parseJson(response.content) };
}

async function openSession(deps: AgentDeps, timeoutMs: number, strictTimeout = false): Promise<Session> {
  const base = requireConfigured(deps);
  const { statusCode, data: health } = await httpRequest(deps, base, "/api/health", "GET", null, timeoutMs, strictTimeout);
  if (statusCode >= 400 || health.ok !== true) {
    throw new Error(`Health check failed: HTTP ${statusCode}${health.error ? `, ${asText(health.error)}` : ""}. Check the base URL in Windows Quick Setup and that operit_pc_agent.bat is running on the PC.`);
  }
  const agentVersion = asText(health.version || health.agentVersion).trim();
  if (!agentVersion) {
    throw new Error("Agent version is missing. Redeploy the PC agent from Windows Quick Setup, export the ZIP again and run operit_pc_agent.bat on the PC.");
  }
  if (deps.config.verifyVersion && agentVersion !== PACKAGE_VERSION) {
    throw new Error(`Version mismatch: package=${PACKAGE_VERSION}, agent=${agentVersion}. Open Windows Quick Setup, export the latest PC agent ZIP to the Windows PC, run operit_pc_agent.bat, then paste the new config. Or turn off Verify agent version there to call the old agent anyway.`);
  }
  return { ...base, agentVersion, health };
}

async function post(
  deps: AgentDeps,
  session: Session,
  path: string,
  body: Record<string, unknown>,
  timeoutMs: number,
  strictTimeout = false,
): Promise<Record<string, unknown>> {
  const { statusCode, data } = await httpRequest(deps, session, path, "POST", body, timeoutMs, strictTimeout);
  if (statusCode === 401) {
    throw new Error("Agent rejected the API token (HTTP 401 Unauthorized). Paste the current config from the PC agent web wizard in Windows Quick Setup.");
  }
  if (statusCode >= 400 || data.ok === false) {
    throw new Error(asText(data.error) || `Agent request failed: HTTP ${statusCode}`);
  }
  return data;
}

async function get(
  deps: AgentDeps,
  session: Session,
  path: string,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  const { statusCode, data } = await httpRequest(deps, session, path, "GET", null, timeoutMs);
  if (statusCode === 401) {
    throw new Error("Agent rejected the API token (HTTP 401 Unauthorized). Paste the current config from the PC agent web wizard in Windows Quick Setup.");
  }
  if (statusCode >= 400 || data.ok === false) {
    throw new Error(asText(data.error) || `Agent request failed: HTTP ${statusCode}`);
  }
  return data;
}

function baseResult(session: Session): AgentResult {
  return {
    success: true,
    agentBaseUrl: session.baseUrl,
    packageVersion: PACKAGE_VERSION,
    agentVersion: session.agentVersion,
  };
}

function fail(error: unknown): AgentResult {
  return {
    success: false,
    packageVersion: PACKAGE_VERSION,
    error: error instanceof Error ? error.message : String(error),
  };
}

export async function windowsTestConnection(
  deps: AgentDeps,
  params: { timeout_ms?: number; preset?: string; include_health?: boolean },
): Promise<AgentResult> {
  try {
    const config = deps.config;
    const timeoutMs = parseTimeoutMs(params.timeout_ms, config.connectionTestTimeoutMs);
    const preset = asText(params.preset).trim() || config.connectionTestPreset;
    const now = deps.now ?? Date.now;
    const startAt = now();
    const session = await openSession(deps, timeoutMs, true);
    const remainingMs = timeoutMs - (now() - startAt);
    if (remainingMs < 1000) throw new Error(`Connection test timed out after ${timeoutMs}ms`);
    const data = await post(deps, session, "/api/command/execute", { preset, timeoutMs: remainingMs }, remainingMs, true);
    const result: AgentResult = {
      ...baseResult(session),
      success: data.ok === true,
      shell: asText(data.shell) || "cmd",
      command: `preset:${preset}`,
      preset,
      exitCode: data.exitCode,
      timedOut: data.timedOut === true,
      durationMs: data.durationMs,
      output: asText(data.stdout),
      stderr: asText(data.stderr),
      error: data.ok === true ? "" : asText(data.error || data.stderr || "Command channel failed"),
    };
    if (params.include_health !== false) result.health = session.health;
    return result;
  } catch (error) {
    return fail(error);
  }
}

export async function windowsExec(
  deps: AgentDeps,
  params: { command?: string; preset?: string; shell?: string; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    const command = asText(params.command).trim();
    const preset = asText(params.preset).trim();
    if (!command && !preset) throw new Error("command cannot be empty (or pass preset)");
    if (command && preset) throw new Error("Pass command or preset, not both");
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const shell = normalizeShell(params.shell, session.defaultShell);
    const payload: Record<string, unknown> = preset
      ? { preset, timeoutMs }
      : { command, shell, timeoutMs };
    const data = await post(deps, session, "/api/command/execute", payload, timeoutMs);
    const stdout = asText(data.stdout);
    const stderr = asText(data.stderr);
    const outputChars = stdout.length + stderr.length;
    const result: AgentResult = {
      ...baseResult(session),
      success: data.ok === true,
      shell: asText(data.shell) || shell,
      command: preset ? `preset:${preset}` : command,
      exitCode: data.exitCode,
      timedOut: data.timedOut === true,
      durationMs: data.durationMs,
      outputChars,
      error: data.ok === true ? "" : asText(data.error || data.stderr || "Command failed"),
    };
    if (preset) result.preset = preset;
    const cap = deps.config.maxInlineOutputChars;
    if (outputChars <= cap || deps.config.largeOutputMode === "inline") {
      result.output = stdout;
      result.stderr = stderr;
      return result;
    }
    if (deps.config.largeOutputMode === "truncate") {
      result.output = stdout.slice(0, cap);
      result.stderr = stderr.slice(0, Math.max(0, cap - stdout.slice(0, cap).length));
      result.outputTruncated = true;
      result.hint = `Output truncated to ${cap} chars by the Large output setting. Raise Max inline output chars in Windows Quick Setup or narrow the command output.`;
      return result;
    }
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const rand = Math.floor(Math.random() * 1000000);
    const content = [
      `command: ${result.command}`,
      `shell: ${result.shell}`,
      `exitCode: ${asText(data.exitCode)}`,
      `timedOut: ${asText(data.timedOut === true)}`,
      `durationMs: ${asText(data.durationMs)}`,
      "",
      "--- stdout ---",
      stdout,
      "",
      "--- stderr ---",
      stderr,
    ].join("\n");
    result.outputSavedTo = await deps.saveLargeOutput(`windows_exec_output_${timestamp}_${rand}.log`, content);
    result.output = "(saved_to_file)";
    result.stderr = "(saved_to_file)";
    result.hint = "Output is large and saved to file. Use read_file_part or grep_code to inspect it.";
    if (data.ok !== true) result.error = "Command failed. See outputSavedTo for details.";
    return result;
  } catch (error) {
    return fail(error);
  }
}

export async function windowsListPresets(deps: AgentDeps, params: { timeout_ms?: number }): Promise<AgentResult> {
  try {
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await get(deps, session, "/api/presets", timeoutMs);
    return { ...baseResult(session), items: Array.isArray(data.items) ? data.items : [] };
  } catch (error) {
    return fail(error);
  }
}

/** Agent config as the agent reports it, with the token stripped before it reaches the model. */
function stripAgentToken(data: Record<string, unknown>): Record<string, unknown> {
  const { apiToken: _token, ...rest } = data;
  return { ...rest, apiTokenConfigured: data.apiTokenConfigured === true || asText(data.apiToken) !== "" };
}

export async function windowsGetAgentConfig(deps: AgentDeps, params: { timeout_ms?: number }): Promise<AgentResult> {
  try {
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await get(deps, session, "/api/config", timeoutMs);
    return { ...baseResult(session), config: stripAgentToken(data) };
  } catch (error) {
    return fail(error);
  }
}

export async function windowsUpdateAgentConfig(
  deps: AgentDeps,
  params: {
    bind_address?: string; port?: number; max_command_ms?: number;
    api_token?: string; allowed_presets?: string[]; timeout_ms?: number;
  },
): Promise<AgentResult> {
  try {
    const payload: Record<string, unknown> = {};
    if (params.bind_address !== undefined) {
      if (!asText(params.bind_address).trim()) throw new Error("bind_address cannot be empty");
      payload.bindAddress = asText(params.bind_address).trim();
    }
    if (params.port !== undefined) payload.port = optionalPositiveInt(params.port, "port", 65535);
    if (params.max_command_ms !== undefined) {
      payload.maxCommandMs = parseTimeoutMs(params.max_command_ms, 30000);
    }
    if (params.api_token !== undefined) payload.apiToken = asText(params.api_token);
    if (params.allowed_presets !== undefined) {
      if (!Array.isArray(params.allowed_presets)) throw new Error("allowed_presets must be an array of preset names");
      payload.allowedPresets = params.allowed_presets.map((name) => asText(name).trim()).filter(Boolean);
    }
    if (Object.keys(payload).length === 0) {
      throw new Error("Nothing to update: pass bind_address, port, max_command_ms, api_token, or allowed_presets");
    }
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/config", payload, timeoutMs);
    const agentConfig = data.config !== null && typeof data.config === "object"
      ? stripAgentToken(data.config as Record<string, unknown>)
      : {};
    return {
      ...baseResult(session),
      restartRequired: data.restartRequired === true,
      config: agentConfig,
      hint: data.restartRequired === true
        ? "Bind address or port changed. Restart the agent on the PC (operit_pc_agent_stop.bat, then operit_pc_agent.bat), then update the base URL here if it moved."
        : "Config saved on the agent. If api_token changed, paste the new config in Windows Quick Setup before the next call.",
    };
  } catch (error) {
    return fail(error);
  }
}

export async function windowsStartupState(deps: AgentDeps, params: { timeout_ms?: number }): Promise<AgentResult> {
  try {
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await get(deps, session, "/api/startup/state", timeoutMs);
    return { ...baseResult(session), issue: data.issue ?? null };
  } catch (error) {
    return fail(error);
  }
}

export async function windowsApplyRecommendedBind(deps: AgentDeps, params: { timeout_ms?: number }): Promise<AgentResult> {
  try {
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/startup/apply_recommended_bind", {}, timeoutMs);
    return {
      ...baseResult(session),
      restartScheduled: data.restartScheduled === true,
      bindAddress: asText(data.bindAddress),
      hint: "Agent is restarting on the recommended IPv4. Update the base URL host in Windows Quick Setup to bindAddress, then run windows_test_connection.",
    };
  } catch (error) {
    return fail(error);
  }
}

function mapProcess(session: Session, data: Record<string, unknown>): AgentResult {
  const result: AgentResult = { ...baseResult(session) };
  const copyText = ["sessionId", "shell", "status", "createdAt", "updatedAt", "commandPreview", "stdout", "stderr", "viewMode"];
  for (const key of copyText) {
    if (data[key] !== undefined && data[key] !== null) result[key] = asText(data[key]);
  }
  const copyNumber = [
    "pid", "exitCode", "stdoutOffset", "stderrOffset", "stdoutLatestOffset", "stderrLatestOffset",
    "stdoutFromOffset", "stderrFromOffset", "stdoutAvailableFrom", "stderrAvailableFrom",
    "acceptedChars", "cols", "rows", "screenCols", "screenRows", "cursorRow", "cursorCol",
  ];
  for (const key of copyNumber) {
    if (data[key] !== undefined && data[key] !== null && data[key] !== "") result[key] = Number(data[key]);
  }
  const copyBool = [
    "timedOut", "stdoutTruncated", "stderrTruncated", "hasMore", "wasRunning",
    "signalSent", "removed", "altScreen",
  ];
  for (const key of copyBool) {
    if (data[key] !== undefined) result[key] = data[key] === true;
  }
  if (Array.isArray(data.items)) result.items = data.items;
  return result;
}

function requireSessionId(value: unknown): string {
  const sessionId = asText(value).trim();
  if (!sessionId) throw new Error("session_id cannot be empty");
  return sessionId;
}

export async function windowsProcessStart(
  deps: AgentDeps,
  params: { command?: string; shell?: string; max_runtime_ms?: number; cols?: number; rows?: number; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const maxRuntime = optionalPositiveInt(params.max_runtime_ms, "max_runtime_ms", 86400000)
      ?? (deps.config.defaultMaxRuntimeMs > 0 ? deps.config.defaultMaxRuntimeMs : undefined);
    const data = await post(deps, session, "/api/process/start", {
      shell: normalizeShell(params.shell, session.defaultShell),
      command: asText(params.command) || undefined,
      max_runtime_ms: maxRuntime,
      cols: optionalPositiveInt(params.cols, "cols", 400) ?? deps.config.defaultCols,
      rows: optionalPositiveInt(params.rows, "rows", 200) ?? deps.config.defaultRows,
    }, timeoutMs);
    return mapProcess(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsProcessRead(
  deps: AgentDeps,
  params: {
    session_id: string; view_mode?: string; stdout_offset?: number;
    stderr_offset?: number; max_chars?: number; timeout_ms?: number;
  },
): Promise<AgentResult> {
  try {
    const viewMode = asText(params.view_mode).trim().toLowerCase() || deps.config.defaultViewMode;
    if (viewMode !== "screen" && viewMode !== "stream") {
      throw new Error(`Invalid view_mode: ${viewMode}. Expected screen or stream.`);
    }
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/process/read", {
      session_id: requireSessionId(params.session_id),
      view_mode: viewMode,
      stdout_offset: optionalNonNegativeInt(params.stdout_offset, "stdout_offset") ?? 0,
      stderr_offset: optionalNonNegativeInt(params.stderr_offset, "stderr_offset") ?? 0,
      max_chars: optionalPositiveInt(params.max_chars, "max_chars", 204800) ?? deps.config.defaultMaxChars,
    }, timeoutMs);
    return mapProcess(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsProcessWrite(
  deps: AgentDeps,
  params: { session_id: string; input?: string; control?: string; repeat?: number; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    const hasInput = params.input !== undefined && params.input !== null;
    const hasControl = asText(params.control).trim() !== "";
    if (!hasInput && !hasControl) throw new Error("Missing required input: provide input or control");
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/process/write", {
      session_id: requireSessionId(params.session_id),
      input: hasInput ? asText(params.input) : undefined,
      control: hasControl ? asText(params.control) : undefined,
      repeat: optionalPositiveInt(params.repeat, "repeat", 1000),
    }, timeoutMs);
    return mapProcess(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsProcessResize(
  deps: AgentDeps,
  params: { session_id: string; cols?: number; rows?: number; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/process/resize", {
      session_id: requireSessionId(params.session_id),
      cols: optionalPositiveInt(params.cols, "cols", 400) ?? deps.config.defaultCols,
      rows: optionalPositiveInt(params.rows, "rows", 200) ?? deps.config.defaultRows,
    }, timeoutMs);
    return mapProcess(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsProcessTerminate(
  deps: AgentDeps,
  params: { session_id: string; remove?: boolean; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/process/terminate", {
      session_id: requireSessionId(params.session_id),
      remove: params.remove ?? deps.config.removeOnTerminateDefault,
    }, timeoutMs);
    return mapProcess(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsProcessList(
  deps: AgentDeps,
  params: { include_exited?: boolean; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/process/list", {
      include_exited: params.include_exited ?? deps.config.includeExitedDefault,
    }, timeoutMs);
    return mapProcess(session, data);
  } catch (error) {
    return fail(error);
  }
}

function requirePath(value: unknown): string {
  const path = asText(value).trim();
  if (!path) throw new Error("path cannot be empty");
  return path;
}

function resolveEncoding(deps: AgentDeps, value: unknown): string {
  const raw = asText(value).trim().toLowerCase() || deps.config.defaultEncoding;
  const normalized = raw === "utf-8" ? "utf8" : raw === "utf-16le" ? "utf16le" : raw;
  if (!["utf8", "utf16le", "ascii", "latin1"].includes(normalized)) {
    throw new Error(`Invalid encoding: ${raw}. Expected utf8, utf16le, ascii, or latin1.`);
  }
  return normalized;
}

function mapFile(session: Session, data: Record<string, unknown>): AgentResult {
  const result: AgentResult = { ...baseResult(session) };
  for (const key of ["path", "encoding", "content", "base64"]) {
    if (data[key] !== undefined && data[key] !== null) result[key] = asText(data[key]);
  }
  for (const key of [
    "offset", "length", "totalBytes", "lineStart", "lineEnd", "totalLines",
    "sizeBytes", "replacements", "expectedReplacements", "depth",
  ]) {
    if (data[key] !== undefined && data[key] !== null && data[key] !== "") result[key] = Number(data[key]);
  }
  if (data.eof !== undefined) result.eof = data.eof === true;
  if (Array.isArray(data.items)) result.items = data.items;
  return result;
}

export async function windowsFileList(
  deps: AgentDeps,
  params: { path: string; depth?: number; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/file/list", {
      path: requirePath(params.path),
      depth: optionalPositiveInt(params.depth, "depth", 5) ?? deps.config.defaultListDepth,
    }, timeoutMs);
    return mapFile(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsRead(
  deps: AgentDeps,
  params: {
    path: string; encoding?: string; offset?: number; length?: number;
    line_start?: number; line_end?: number; timeout_ms?: number;
  },
): Promise<AgentResult> {
  try {
    const offset = optionalNonNegativeInt(params.offset, "offset");
    const length = optionalPositiveInt(params.length, "length", 2097152);
    const lineStart = optionalPositiveInt(params.line_start, "line_start");
    const lineEnd = optionalPositiveInt(params.line_end, "line_end");
    const useSegment = offset !== undefined || length !== undefined;
    const useLineRange = lineStart !== undefined || lineEnd !== undefined;
    if (useSegment && useLineRange) {
      throw new Error("offset/length cannot be used together with line_start/line_end");
    }
    if (lineStart !== undefined && lineEnd !== undefined && lineEnd < lineStart) {
      throw new Error("line_end must be greater than or equal to line_start");
    }
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const path = requirePath(params.path);
    const encoding = resolveEncoding(deps, params.encoding);
    const data = useLineRange
      ? await post(deps, session, "/api/file/read_lines", {
          path, encoding, line_start: lineStart ?? 1, line_end: lineEnd,
        }, timeoutMs)
      : useSegment
        ? await post(deps, session, "/api/file/read_segment", {
            path, encoding, offset: offset ?? 0,
            length: length ?? deps.config.defaultSegmentLength,
          }, timeoutMs)
        : await post(deps, session, "/api/file/read", { path, encoding }, timeoutMs);
    return mapFile(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsWrite(
  deps: AgentDeps,
  params: { path: string; content: string; encoding?: string; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    if (params.content === undefined || params.content === null) throw new Error("content cannot be missing");
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/file/write", {
      path: requirePath(params.path),
      content: asText(params.content),
      encoding: resolveEncoding(deps, params.encoding),
    }, timeoutMs);
    return mapFile(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsEdit(
  deps: AgentDeps,
  params: {
    path: string; old_text: string; new_text: string;
    expected_replacements?: number; encoding?: string; timeout_ms?: number;
  },
): Promise<AgentResult> {
  try {
    if (!asText(params.old_text)) throw new Error("old_text cannot be empty");
    if (params.new_text === undefined || params.new_text === null) throw new Error("new_text cannot be missing");
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/file/edit", {
      path: requirePath(params.path),
      old_text: asText(params.old_text),
      new_text: asText(params.new_text),
      expected_replacements: optionalPositiveInt(params.expected_replacements, "expected_replacements") ?? 1,
      encoding: resolveEncoding(deps, params.encoding),
    }, timeoutMs);
    return mapFile(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsFileReadBase64(
  deps: AgentDeps,
  params: { path: string; offset?: number; length?: number; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    const length = optionalPositiveInt(params.length, "length", 16777216)
      ?? (deps.config.defaultBase64Length > 0 ? deps.config.defaultBase64Length : undefined);
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/file/read_base64", {
      path: requirePath(params.path),
      offset: optionalNonNegativeInt(params.offset, "offset") ?? 0,
      length,
    }, timeoutMs);
    return mapFile(session, data);
  } catch (error) {
    return fail(error);
  }
}

export async function windowsFileWriteBase64(
  deps: AgentDeps,
  params: { path: string; base64: string; timeout_ms?: number },
): Promise<AgentResult> {
  try {
    if (!asText(params.base64).trim()) throw new Error("base64 cannot be empty");
    const base = requireConfigured(deps);
    const timeoutMs = parseTimeoutMs(params.timeout_ms, base.timeoutMs);
    const session = await openSession(deps, timeoutMs);
    const data = await post(deps, session, "/api/file/write_base64", {
      path: requirePath(params.path),
      base64: asText(params.base64),
    }, timeoutMs);
    return mapFile(session, data);
  } catch (error) {
    return fail(error);
  }
}
