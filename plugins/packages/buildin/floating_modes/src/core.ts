/**
 * Floating Modes core (com.operit.floating_modes).
 *
 * Operit 1 gaps S7, S10, S12, S13 from the thorough audit: floating chat
 * ball, floating screen-OCR mode, home screen widget. Operit 2 host already
 * exposes Chat.startService initial modes WINDOW, BALL, VOICE_BALL,
 * FULLSCREEN, RESULT_DISPLAY, SCREEN_OCR, plus ToolPkg floating windows and
 * desktop widgets, but no built-in package surfaces them. This package does.
 * Voice ball is deliberately not exposed here: voice work is owned by a
 * parallel change, and duplicating it would conflict.
 */

export type FloatingMode = "ball" | "screen_ocr" | "window" | "fullscreen" | "result_display";

export const MODE_TO_INITIAL_MODE: Record<FloatingMode, string> = {
  ball: "BALL",
  screen_ocr: "SCREEN_OCR",
  window: "WINDOW",
  fullscreen: "FULLSCREEN",
  result_display: "RESULT_DISPLAY",
};

export const MODE_DESCRIPTIONS: Record<FloatingMode, string> = {
  ball: "Floating chat ball over other apps (Operit 1 FloatingChatBallMode).",
  screen_ocr: "Floating screen OCR: capture a screen region and ask about its text (Operit 1 FloatingScreenOcrMode).",
  window: "Floating chat window.",
  fullscreen: "Floating fullscreen chat.",
  result_display: "Floating result display panel.",
};

export function parseFloatingMode(value: unknown, fallback: FloatingMode): FloatingMode {
  return value === "ball" || value === "screen_ocr" || value === "window" ||
    value === "fullscreen" || value === "result_display" ? value : fallback;
}

export interface FloatingModesConfig {
  /** Mode started by floating_start when none is named. */
  defaultMode: FloatingMode;
  /** Startup wait in milliseconds, 1000-120000. */
  timeoutMs: number;
  /** Keep an existing floating service instead of replacing it. */
  keepIfExists: boolean;
  /** Widget title shown on the home screen. */
  widgetTitle: string;
  /** Widget subtitle shown on the home screen. */
  widgetSubtitle: string;
  /** Mode the widget button starts. */
  widgetMode: FloatingMode;
}

export function defaultFloatingModesConfig(): FloatingModesConfig {
  return {
    defaultMode: "ball",
    timeoutMs: 30000,
    keepIfExists: true,
    widgetTitle: "Operit 3",
    widgetSubtitle: "Floating chat and screen OCR",
    widgetMode: "ball",
  };
}

export function normalizeFloatingModesConfig(input: unknown): FloatingModesConfig {
  const base = defaultFloatingModesConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const timeout = typeof c.timeoutMs === "number" && Number.isFinite(c.timeoutMs) ? Math.floor(c.timeoutMs) : base.timeoutMs;
  return {
    defaultMode: parseFloatingMode(c.defaultMode, base.defaultMode),
    timeoutMs: Math.min(120000, Math.max(1000, timeout)),
    keepIfExists: c.keepIfExists !== false,
    widgetTitle: typeof c.widgetTitle === "string" && c.widgetTitle.trim() !== "" ? c.widgetTitle.trim() : base.widgetTitle,
    widgetSubtitle: typeof c.widgetSubtitle === "string" ? c.widgetSubtitle.trim() : base.widgetSubtitle,
    widgetMode: parseFloatingMode(c.widgetMode, base.widgetMode),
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

export const CONFIG_FILE = "floating_modes.json";

function configPath(deps: FileDeps): string {
  return (deps.configDir.endsWith("/") ? deps.configDir : deps.configDir + "/") + CONFIG_FILE;
}

export async function loadConfig(deps: FileDeps): Promise<FloatingModesConfig> {
  try {
    const found = await deps.files.exists(configPath(deps));
    if (!found.exists) return defaultFloatingModesConfig();
    const raw = await deps.files.read(configPath(deps));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "") return defaultFloatingModesConfig();
    return normalizeFloatingModesConfig(JSON.parse(text));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(CONFIG_FILE + " is not valid JSON; nothing was overwritten.");
    return defaultFloatingModesConfig();
  }
}

export async function saveConfig(deps: FileDeps, cfg: FloatingModesConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeFloatingModesConfig(cfg), null, 2));
}

export interface StartServiceOptions {
  initial_mode: string;
  timeout_ms: number;
  keep_if_exists: boolean;
}

export function buildStartOptions(cfg: FloatingModesConfig, mode: FloatingMode, overrides?: { timeoutMs?: number; keepIfExists?: boolean }): StartServiceOptions {
  const timeout = overrides?.timeoutMs ?? cfg.timeoutMs;
  return {
    initial_mode: MODE_TO_INITIAL_MODE[mode],
    timeout_ms: Math.min(120000, Math.max(1000, Math.floor(timeout))),
    keep_if_exists: overrides?.keepIfExists ?? cfg.keepIfExists,
  };
}
