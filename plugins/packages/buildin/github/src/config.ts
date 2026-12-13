/**
 * GitHub settings (com.operit.github).
 *
 * Operit 1 parity: examples/github read GITHUB_TOKEN and
 * GITHUB_API_BASE_URL from env and required the token. Here every option
 * has a stored default in the GitHub settings screen, none is hidden,
 * and the token is optional: public read tools work without one, write
 * tools say exactly what is missing. A stored token wins over the
 * GITHUB_TOKEN env value, a stored base URL wins over
 * GITHUB_API_BASE_URL, so Operit 1 setups keep working.
 */

export type MergeMethod = "merge" | "squash" | "rebase";
export type LocalEnvironment = "android" | "linux";

export interface GithubConfig {
  /** Personal access token, empty means use GITHUB_TOKEN env or none. */
  token: string;
  /** API base URL, empty means GITHUB_API_BASE_URL env or api.github.com. */
  apiBaseUrl: string;
  /** User-Agent header sent with every request. */
  userAgent: string;
  /** X-GitHub-Api-Version header value. */
  apiVersion: string;
  /** Connect and read timeout in milliseconds, 1000 to 300000. */
  timeoutMs: number;
  /** Default page size for list tools, 1 to 100. */
  defaultPerPage: number;
  /** Default owner when a tool call omits owner, empty means required. */
  defaultOwner: string;
  /** Default repo when a tool call omits repo, empty means required. */
  defaultRepo: string;
  /** list_issues keeps pull requests by default. */
  includePullRequests: boolean;
  /** Default merge method for merge_pull_request. */
  mergeMethod: MergeMethod;
  /** create_pull_request opens drafts by default. */
  pullRequestDraft: boolean;
  /** Terminal session name for terminal_exec. */
  terminalSessionName: string;
  /** terminal_exec foreground wait in milliseconds, 1000 to 3600000. */
  terminalTimeoutMs: number;
  /** Default environment for the local file tools. */
  localEnvironment: LocalEnvironment;
}

export const GITHUB_CONFIG_FILE = "github.json";
export const DEFAULT_API_BASE_URL = "https://api.github.com";

export function defaultGithubConfig(): GithubConfig {
  return {
    token: "",
    apiBaseUrl: "",
    userAgent: "Operit-3-GitHub",
    apiVersion: "2022-11-28",
    timeoutMs: 30000,
    defaultPerPage: 30,
    defaultOwner: "",
    defaultRepo: "",
    includePullRequests: false,
    mergeMethod: "merge",
    pullRequestDraft: false,
    terminalSessionName: "github_tools_session",
    terminalTimeoutMs: 120000,
    localEnvironment: "android",
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function text(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === "string" ? value.slice(0, maxLength) : fallback;
}

export function normalizeGithubConfig(input: unknown): GithubConfig {
  const base = defaultGithubConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  return {
    token: text(c.token, base.token, 4096).trim(),
    apiBaseUrl: text(c.apiBaseUrl, base.apiBaseUrl, 2048).trim().replace(/\/+$/, ""),
    userAgent: text(c.userAgent, base.userAgent, 512).trim() || base.userAgent,
    apiVersion: text(c.apiVersion, base.apiVersion, 64).trim() || base.apiVersion,
    timeoutMs: clampInt(c.timeoutMs, 1000, 300000, base.timeoutMs),
    defaultPerPage: clampInt(c.defaultPerPage, 1, 100, base.defaultPerPage),
    defaultOwner: text(c.defaultOwner, base.defaultOwner, 256).trim(),
    defaultRepo: text(c.defaultRepo, base.defaultRepo, 256).trim(),
    includePullRequests: c.includePullRequests === true,
    mergeMethod: oneOf(c.mergeMethod, ["merge", "squash", "rebase"] as const, base.mergeMethod),
    pullRequestDraft: c.pullRequestDraft === true,
    terminalSessionName: text(c.terminalSessionName, base.terminalSessionName, 256).trim() || base.terminalSessionName,
    terminalTimeoutMs: clampInt(c.terminalTimeoutMs, 1000, 3600000, base.terminalTimeoutMs),
    localEnvironment: oneOf(c.localEnvironment, ["android", "linux"] as const, base.localEnvironment),
  };
}

/** Stored value wins, then env, then the built-in default. */
export function resolveToken(config: GithubConfig, getEnv: (name: string) => string | undefined): string {
  if (config.token) return config.token;
  return (getEnv("GITHUB_TOKEN") ?? "").trim();
}

export function resolveApiBaseUrl(config: GithubConfig, getEnv: (name: string) => string | undefined): string {
  if (config.apiBaseUrl) return config.apiBaseUrl;
  const fromEnv = (getEnv("GITHUB_API_BASE_URL") ?? "").trim().replace(/\/+$/, "");
  return fromEnv || DEFAULT_API_BASE_URL;
}

/** Settings view for tools: the token itself is never echoed to the model. */
export function maskedGithubConfig(config: GithubConfig, getEnv: (name: string) => string | undefined): Record<string, unknown> {
  const token = resolveToken(config, getEnv);
  return {
    ...config,
    token: "",
    has_token: token !== "",
    token_source: config.token ? "settings" : token ? "GITHUB_TOKEN env" : "none",
    token_hint: token ? "ends with " + token.slice(-4) : "",
    api_base_url_effective: resolveApiBaseUrl(config, getEnv),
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
  return `${dir}${GITHUB_CONFIG_FILE}`;
}

export async function loadGithubConfig(deps: FileDeps): Promise<GithubConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultGithubConfig();
  }
  if (!found.exists) return defaultGithubConfig();
  const raw = await deps.files.read(configPath(deps));
  const textValue = typeof raw === "string" ? raw : raw.content;
  if (textValue.trim() === "") return defaultGithubConfig();
  try {
    return normalizeGithubConfig(JSON.parse(textValue));
  } catch {
    throw new Error("GitHub settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveGithubConfig(deps: FileDeps, config: GithubConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeGithubConfig(config), null, 2));
}
