/**
 * Repo-to-prompt settings (com.operit.repo_to_prompt).
 *
 * Every prompt option is stored here and exposed on the settings screen:
 * output format, whether the file tree is included, per-file and total
 * character caps, hidden files, and the extra ignore patterns added on top
 * of the built-in defaults. No hidden defaults.
 */

export interface RepoToPromptConfig {
  /** "markdown" (fenced code blocks) or "xml" (Repomix-style tags). */
  outputFormat: "markdown" | "xml";
  /** Include the ASCII file tree at the top of the prompt. */
  includeTree: boolean;
  /** Max characters per file; longer files are skipped with a note. */
  maxFileChars: number;
  /** Max characters across all files; the prompt stops with a note. */
  maxTotalChars: number;
  /** Include dot-files and dot-directories. */
  includeHiddenFiles: boolean;
  /** Extra ignore patterns, one per line, gitignore-style, on top of the defaults. */
  extraIgnorePatterns: string;
  /** Default GitHub ref (branch, tag, or commit) when none is given. */
  defaultRef: string;
}

export const REPO_TO_PROMPT_CONFIG_FILE = "repo_to_prompt.json";

export function defaultRepoToPromptConfig(): RepoToPromptConfig {
  return {
    outputFormat: "markdown",
    includeTree: true,
    maxFileChars: 20000,
    maxTotalChars: 100000,
    includeHiddenFiles: false,
    extraIgnorePatterns: "",
    defaultRef: "HEAD",
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeRepoToPromptConfig(input: unknown): RepoToPromptConfig {
  const base = defaultRepoToPromptConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  return {
    outputFormat: c.outputFormat === "xml" ? "xml" : "markdown",
    includeTree: c.includeTree !== false,
    maxFileChars: clampInt(c.maxFileChars, 1, Number.MAX_SAFE_INTEGER, base.maxFileChars),
    maxTotalChars: clampInt(c.maxTotalChars, 1, Number.MAX_SAFE_INTEGER, base.maxTotalChars),
    includeHiddenFiles: c.includeHiddenFiles === true,
    extraIgnorePatterns: typeof c.extraIgnorePatterns === "string" ? c.extraIgnorePatterns : "",
    defaultRef: typeof c.defaultRef === "string" && c.defaultRef.trim() !== "" ? c.defaultRef.trim() : base.defaultRef,
  };
}

export function splitExtraIgnorePatterns(extra: string): string[] {
  return extra.split(/[\n,]+/).map((p) => p.trim()).filter((p) => p !== "" && !p.startsWith("#"));
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean; isDirectory?: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    list(path: string): Promise<{ entries: { name: string; isDirectory: boolean }[] }>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

function configPath(deps: FileDeps): string {
  const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
  return `${dir}${REPO_TO_PROMPT_CONFIG_FILE}`;
}

export async function loadRepoToPromptConfig(deps: FileDeps): Promise<RepoToPromptConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultRepoToPromptConfig();
  }
  if (!found.exists) return defaultRepoToPromptConfig();
  const raw = await deps.files.read(configPath(deps));
  const text = typeof raw === "string" ? raw : raw.content;
  if (text.trim() === "") return defaultRepoToPromptConfig();
  try {
    return normalizeRepoToPromptConfig(JSON.parse(text));
  } catch {
    throw new Error("Repo-to-prompt settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveRepoToPromptConfig(deps: FileDeps, config: RepoToPromptConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeRepoToPromptConfig(config), null, 2));
}
