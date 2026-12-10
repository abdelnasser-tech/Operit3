/**
 * Model Compare settings (com.operit.model_compare).
 *
 * Every option the tools accept has a stored default here, and the settings
 * screen exposes all of them: no hidden defaults. Stored in the package
 * config dir via the injected FileDeps, never in the Core generic
 * preference store (same pattern as Document Chat and Dev Toolkit).
 */

export type ModelComparePriceSource = "auto" | "llm_prices" | "models_dev" | "openrouter" | "configured";
export type ModelCompareSort = "price" | "intelligence" | "speed" | "context" | "name";

export interface ModelCompareConfig {
  /** Keyless price source, or "auto" to try them in order, then configured models, then the bundled fallback. */
  priceSource: ModelComparePriceSource;
  /** Default sort for list_model_prices. */
  defaultSort: ModelCompareSort;
  /** Sort descending instead of ascending (intelligence and speed already sort best-first; this flips the order). */
  sortDescending: boolean;
  /** Default input tokens per task for cost-per-task estimates, 1-1000000. */
  defaultInputTokens: number;
  /** Default output tokens per task for cost-per-task estimates, 1-1000000. */
  defaultOutputTokens: number;
  /** Default cached input tokens per task (subset of input tokens), 0-1000000. */
  defaultCachedInputTokens: number;
  /** Default tasks per month for monthly cost estimates, 1-100000. */
  tasksPerMonth: number;
  /** Hours a fetched price table stays fresh; 0 disables the cache, 1-720. */
  cacheTtlHours: number;
  /** Default rows returned by list_model_prices, 1-500. */
  defaultLimit: number;
  /** Default models for compare_models, comma-separated "provider/model" or bare model ids. Empty means none prefilled. */
  compareModels: string;
  /** Run the Leader synthesis after a compare when true. */
  leaderSynthesis: boolean;
  /** Default for compare_models: answer via the distinct function-model bindings (CHAT, MEMORY, TRANSLATION, SUMMARY, GREP) when no answers are supplied. */
  useFunctionBindings: boolean;
  /** Include per-model cost estimates in compare results when true. */
  includeCostsInCompare: boolean;
  /** Max characters of compare answers sent to the Leader, 500-32000. */
  synthesisMaxChars: number;
  /** Include free ($0) models in list_model_prices when true. */
  includeFreeModels: boolean;
}

export const MODEL_COMPARE_CONFIG_FILE = "model_compare.json";
export const MODEL_COMPARE_CACHE_FILE = "model_prices_cache.json";

export function defaultModelCompareConfig(): ModelCompareConfig {
  return {
    priceSource: "auto",
    defaultSort: "price",
    sortDescending: false,
    defaultInputTokens: 2000,
    defaultOutputTokens: 800,
    defaultCachedInputTokens: 0,
    tasksPerMonth: 100,
    cacheTtlHours: 24,
    defaultLimit: 50,
    compareModels: "",
    leaderSynthesis: true,
    useFunctionBindings: false,
    includeCostsInCompare: true,
    synthesisMaxChars: 8000,
    includeFreeModels: true,
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeModelCompareConfig(input: unknown): ModelCompareConfig {
  const base = defaultModelCompareConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const priceSource =
    c.priceSource === "llm_prices" || c.priceSource === "models_dev" || c.priceSource === "openrouter" || c.priceSource === "configured"
      ? c.priceSource
      : "auto";
  const defaultSort =
    c.defaultSort === "intelligence" || c.defaultSort === "speed" || c.defaultSort === "context" || c.defaultSort === "name"
      ? c.defaultSort
      : "price";
  return {
    priceSource,
    defaultSort,
    sortDescending: c.sortDescending === true,
    defaultInputTokens: clampInt(c.defaultInputTokens, 1, 1000000, base.defaultInputTokens),
    defaultOutputTokens: clampInt(c.defaultOutputTokens, 1, 1000000, base.defaultOutputTokens),
    defaultCachedInputTokens: clampInt(c.defaultCachedInputTokens, 0, 1000000, base.defaultCachedInputTokens),
    tasksPerMonth: clampInt(c.tasksPerMonth, 1, 100000, base.tasksPerMonth),
    cacheTtlHours: clampInt(c.cacheTtlHours, 0, 720, base.cacheTtlHours),
    defaultLimit: clampInt(c.defaultLimit, 1, 500, base.defaultLimit),
    compareModels: typeof c.compareModels === "string" ? c.compareModels.trim() : "",
    leaderSynthesis: c.leaderSynthesis !== false,
    useFunctionBindings: c.useFunctionBindings === true,
    includeCostsInCompare: c.includeCostsInCompare !== false,
    synthesisMaxChars: clampInt(c.synthesisMaxChars, 500, 32000, base.synthesisMaxChars),
    includeFreeModels: c.includeFreeModels !== false,
  };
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

function configFilePath(deps: FileDeps, fileName: string): string {
  const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
  return `${dir}${fileName}`;
}

export function cacheFilePath(deps: FileDeps): string {
  return configFilePath(deps, MODEL_COMPARE_CACHE_FILE);
}

export async function loadModelCompareConfig(deps: FileDeps): Promise<ModelCompareConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configFilePath(deps, MODEL_COMPARE_CONFIG_FILE));
  } catch {
    return defaultModelCompareConfig();
  }
  if (!found.exists) return defaultModelCompareConfig();
  const raw = await deps.files.read(configFilePath(deps, MODEL_COMPARE_CONFIG_FILE));
  const text = typeof raw === "string" ? raw : raw.content;
  if (text.trim() === "") return defaultModelCompareConfig();
  try {
    return normalizeModelCompareConfig(JSON.parse(text));
  } catch {
    throw new Error("Model Compare settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveModelCompareConfig(deps: FileDeps, config: ModelCompareConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configFilePath(deps, MODEL_COMPARE_CONFIG_FILE), JSON.stringify(normalizeModelCompareConfig(config), null, 2));
}

/** Splits the comma-separated compareModels setting into clean model refs. */
export function parseCompareModelsSetting(value: string): string[] {
  return value.split(",").map((s) => s.trim()).filter((s) => s !== "");
}
