/**
 * Dev Toolkit settings (com.operit.dev_toolkit).
 *
 * Every option the tools accept has a stored default here, and the settings
 * screen exposes all of them: no hidden defaults. Stored in the package
 * config dir via the injected FileDeps, never in the Core generic
 * preference store (same pattern as Document Translate).
 */

export type DevToolkitHashAlgorithm = "sha256" | "md5";
export type DevToolkitUuidVersion = "v4" | "v7";

export interface DevToolkitConfig {
  /** Default hash algorithm for the hash tool when none is named. */
  defaultHashAlgorithm: DevToolkitHashAlgorithm;
  /** Default UUID version for the UUID tool when none is named. */
  defaultUuidVersion: DevToolkitUuidVersion;
  /** Default JSON pretty-print indent, 0-10 spaces (the JSON.stringify maximum). */
  jsonIndent: number;
  /** Sort object keys when formatting JSON. */
  jsonSortKeys: boolean;
  /** Default timestamp input unit; "auto" guesses from digit count. */
  timestampDefaultUnit: "s" | "ms" | "us" | "ns" | "auto";
  /** Base64 output uses the URL-safe alphabet when true. */
  base64UrlSafe: boolean;
  /** Default color output shown first in the settings screen. */
  colorDefaultFormat: "hex" | "rgb" | "hsl";
}

export const DEV_TOOLKIT_CONFIG_FILE = "dev_toolkit.json";

export function defaultDevToolkitConfig(): DevToolkitConfig {
  return {
    defaultHashAlgorithm: "sha256",
    defaultUuidVersion: "v4",
    jsonIndent: 2,
    jsonSortKeys: false,
    timestampDefaultUnit: "auto",
    base64UrlSafe: false,
    colorDefaultFormat: "hex",
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeDevToolkitConfig(input: unknown): DevToolkitConfig {
  const base = defaultDevToolkitConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  return {
    defaultHashAlgorithm: c.defaultHashAlgorithm === "md5" ? "md5" : "sha256",
    defaultUuidVersion: c.defaultUuidVersion === "v7" ? "v7" : "v4",
    jsonIndent: clampInt(c.jsonIndent, 0, 10, base.jsonIndent),
    jsonSortKeys: c.jsonSortKeys === true,
    timestampDefaultUnit:
      c.timestampDefaultUnit === "s" || c.timestampDefaultUnit === "ms" ||
      c.timestampDefaultUnit === "us" || c.timestampDefaultUnit === "ns"
        ? c.timestampDefaultUnit
        : "auto",
    base64UrlSafe: c.base64UrlSafe === true,
    colorDefaultFormat:
      c.colorDefaultFormat === "rgb" || c.colorDefaultFormat === "hsl" ? c.colorDefaultFormat : "hex",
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
  return `${dir}${DEV_TOOLKIT_CONFIG_FILE}`;
}

export async function loadDevToolkitConfig(deps: FileDeps): Promise<DevToolkitConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultDevToolkitConfig();
  }
  if (!found.exists) return defaultDevToolkitConfig();
  const raw = await deps.files.read(configPath(deps));
  const text = typeof raw === "string" ? raw : raw.content;
  if (text.trim() === "") return defaultDevToolkitConfig();
  try {
    return normalizeDevToolkitConfig(JSON.parse(text));
  } catch {
    throw new Error("Dev Toolkit settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveDevToolkitConfig(deps: FileDeps, config: DevToolkitConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeDevToolkitConfig(config), null, 2));
}
