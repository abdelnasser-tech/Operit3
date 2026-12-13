/**
 * APK Editor settings (com.operit.apk_editor), inspect slice.
 *
 * Every option the tools accept has a stored default here and the settings
 * screen exposes all of them: no hidden defaults, no dead toggles. Stored
 * in the package config dir via the injected FileDeps, same pattern as
 * Toolbox and Dev Toolkit.
 */

export type ManifestFormat = "xml" | "json" | "both";
export type EntrySort = "name" | "size" | "compressed" | "offset";
export type OverwritePolicy = "fail" | "overwrite" | "skip";
export type FingerprintFormat = "sha256" | "sha1" | "both";

export interface ApkEditorConfig {
  /** Largest APK file the tools will load, in bytes. */
  maxApkBytes: number;
  /** Largest single entry the tools will decompress, in bytes. */
  maxEntryBytes: number;
  /** Largest total uncompressed bytes one extract run will write. */
  maxExtractTotalBytes: number;
  /** Default cap on entries listed or resources returned. */
  maxResults: number;
  /** Default entry name filter: glob when it contains * or ?, else substring. */
  entryFilter: string;
  /** Entry filter and resource search are case insensitive. */
  filterCaseInsensitive: boolean;
  /** Default entry list sort order. */
  entrySort: EntrySort;
  /** Entry lists include CRC32 and alignment detail. */
  includeEntryDetail: boolean;
  /** Manifest output format: decoded XML, structured JSON, or both. */
  manifestFormat: ManifestFormat;
  /** Resolve @7f0a0001 references through resources.arsc in manifest output. */
  resolveResourceRefs: boolean;
  /** Manifest summary includes intent filters for every component. */
  includeIntentFilters: boolean;
  /** Manifest summary includes meta-data entries. */
  includeMetaData: boolean;
  /** Characters of string value preview in resource listings. */
  stringPreviewChars: number;
  /** Certificate fingerprints shown: sha256, sha1, or both. */
  fingerprintFormat: FingerprintFormat;
  /** Signing output includes the full certificate detail per signer. */
  includeCertificateDetail: boolean;
  /** Verify CRC32 of every entry in apk_verify and on extract. */
  verifyCrc: boolean;
  /** Stored entries must align to this many bytes in apk_verify. */
  alignmentBytes: number;
  /** apk_extract behavior when an output file already exists. */
  extractOverwrite: OverwritePolicy;
  /** apk_extract writes basenames only, dropping entry directories. */
  extractFlatten: boolean;
  /** apk_extract reports what it would write and writes nothing. */
  extractDryRun: boolean;
  /** apk_extract_entry decodes binary XML entries to text XML. */
  decodeBinaryXmlOnExtract: boolean;
}

export const APK_EDITOR_CONFIG_FILE = "apk_editor.json";

export function defaultApkEditorConfig(): ApkEditorConfig {
  return {
    maxApkBytes: 536870912,
    maxEntryBytes: 134217728,
    maxExtractTotalBytes: 536870912,
    maxResults: 200,
    entryFilter: "",
    filterCaseInsensitive: false,
    entrySort: "name",
    includeEntryDetail: true,
    manifestFormat: "both",
    resolveResourceRefs: true,
    includeIntentFilters: true,
    includeMetaData: true,
    stringPreviewChars: 200,
    fingerprintFormat: "both",
    includeCertificateDetail: true,
    verifyCrc: true,
    alignmentBytes: 4,
    extractOverwrite: "fail",
    extractFlatten: false,
    extractDryRun: false,
    decodeBinaryXmlOnExtract: true,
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

export function normalizeApkEditorConfig(input: unknown): ApkEditorConfig {
  const base = defaultApkEditorConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const alignment = clampInt(c.alignmentBytes, 1, 16777216, base.alignmentBytes);
  return {
    maxApkBytes: clampInt(c.maxApkBytes, 1, Number.MAX_SAFE_INTEGER, base.maxApkBytes),
    maxEntryBytes: clampInt(c.maxEntryBytes, 1, Number.MAX_SAFE_INTEGER, base.maxEntryBytes),
    maxExtractTotalBytes: clampInt(c.maxExtractTotalBytes, 1, Number.MAX_SAFE_INTEGER, base.maxExtractTotalBytes),
    maxResults: clampInt(c.maxResults, 1, Number.MAX_SAFE_INTEGER, base.maxResults),
    entryFilter: typeof c.entryFilter === "string" ? c.entryFilter : base.entryFilter,
    filterCaseInsensitive: c.filterCaseInsensitive === true,
    entrySort: oneOf(c.entrySort, ["name", "size", "compressed", "offset"] as const, base.entrySort),
    includeEntryDetail: c.includeEntryDetail !== false,
    manifestFormat: oneOf(c.manifestFormat, ["xml", "json", "both"] as const, base.manifestFormat),
    resolveResourceRefs: c.resolveResourceRefs !== false,
    includeIntentFilters: c.includeIntentFilters !== false,
    includeMetaData: c.includeMetaData !== false,
    stringPreviewChars: clampInt(c.stringPreviewChars, 0, Number.MAX_SAFE_INTEGER, base.stringPreviewChars),
    fingerprintFormat: oneOf(c.fingerprintFormat, ["sha256", "sha1", "both"] as const, base.fingerprintFormat),
    includeCertificateDetail: c.includeCertificateDetail !== false,
    verifyCrc: c.verifyCrc !== false,
    // Alignment must be a power of two; anything else falls back to 4.
    alignmentBytes: (alignment & (alignment - 1)) === 0 ? alignment : base.alignmentBytes,
    extractOverwrite: oneOf(c.extractOverwrite, ["fail", "overwrite", "skip"] as const, base.extractOverwrite),
    extractFlatten: c.extractFlatten === true,
    extractDryRun: c.extractDryRun === true,
    decodeBinaryXmlOnExtract: c.decodeBinaryXmlOnExtract !== false,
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
  return `${dir}${APK_EDITOR_CONFIG_FILE}`;
}

export async function loadApkEditorConfig(deps: FileDeps): Promise<ApkEditorConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultApkEditorConfig();
  }
  if (!found.exists) return defaultApkEditorConfig();
  const raw = await deps.files.read(configPath(deps));
  const textValue = typeof raw === "string" ? raw : raw.content;
  if (textValue.trim() === "") return defaultApkEditorConfig();
  try {
    return normalizeApkEditorConfig(JSON.parse(textValue));
  } catch {
    throw new Error("APK Editor settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveApkEditorConfig(deps: FileDeps, config: ApkEditorConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeApkEditorConfig(config), null, 2));
}
