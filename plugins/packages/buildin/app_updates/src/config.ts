/**
 * App Updates settings for Operit 3 (com.operit.app_updates).
 *
 * Stored in the plugin config dir, never in the Core generic preference
 * store (see notification_triggers config for why). No GitHub token is
 * stored: release and commit checks use the unauthenticated GitHub API
 * (60 requests/hour), which is enough for a daily check. If GitHub ever
 * rate-limits, the check reports that plainly instead of failing silently.
 */

export interface AppUpdateConfig {
  /** GitHub repo to check, "owner/repo". Default is Operit 3's own repo. */
  repo: string;
  /** Tag of the build currently installed, e.g. "v2.0.0-preview.50" or a commit sha. Empty means unknown: the check reports the latest release without claiming an update is available. */
  installedTag: string;
  /** Directory downloaded APKs go in. Empty means the app's Download/Operit3 folder. */
  downloadDir: string;
  /** Check for updates on the interval hook. Default true. */
  autoCheck: boolean;
  /** Download and install automatically when an update is found. Default false: silent install only happens when the user turns it on. */
  autoInstall: boolean;
  /** Hours between automatic checks, 1..168. Default 24. */
  checkIntervalHours: number;
}

export const APP_UPDATE_CONFIG_FILE = "app_updates.json";

export function defaultAppUpdateConfig(): AppUpdateConfig {
  return {
    repo: "abdelnasser-tech/Operit3",
    installedTag: "",
    downloadDir: "",
    autoCheck: true,
    autoInstall: false,
    checkIntervalHours: 24,
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeRepo(repo: unknown, fallback: string): string {
  if (typeof repo !== "string") return fallback;
  const clean = repo.trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean)) return fallback;
  return clean;
}

export function normalizeAppUpdateConfig(input: unknown): AppUpdateConfig {
  const base = defaultAppUpdateConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  return {
    repo: normalizeRepo(c.repo, base.repo),
    installedTag: typeof c.installedTag === "string" ? c.installedTag.trim() : "",
    downloadDir: typeof c.downloadDir === "string" ? c.downloadDir.trim() : "",
    autoCheck: c.autoCheck === undefined ? true : c.autoCheck === true,
    autoInstall: c.autoInstall === true,
    checkIntervalHours: clampInt(c.checkIntervalHours, 1, Number.MAX_SAFE_INTEGER, base.checkIntervalHours),
  };
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
    download(url: string, destination: string): Promise<unknown>;
  };
}

function configPath(deps: FileDeps): string {
  const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
  return `${dir}${APP_UPDATE_CONFIG_FILE}`;
}

export async function loadAppUpdateConfig(deps: FileDeps): Promise<AppUpdateConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultAppUpdateConfig();
  }
  if (!found.exists) return defaultAppUpdateConfig();
  const raw = await deps.files.read(configPath(deps));
  const text = typeof raw === "string" ? raw : raw.content;
  if (text.trim() === "") return defaultAppUpdateConfig();
  try {
    return normalizeAppUpdateConfig(JSON.parse(text));
  } catch {
    throw new Error("App Updates settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveAppUpdateConfig(deps: FileDeps, config: AppUpdateConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeAppUpdateConfig(config), null, 2));
}
