/**
 * Toolbox settings (com.operit.toolbox).
 *
 * Closes the Operit 1 Toolbox gaps that had no Operit 2 equivalent at all:
 * the native calculator tool, the hex_editor and file_converter scripts,
 * the reader script, and the ffmpeg script, plus unit conversion.
 * Every option the tools accept has a stored default here and the settings
 * screen exposes all of them: no hidden defaults. Stored in the package
 * config dir via the injected FileDeps, same pattern as Dev Toolkit.
 */

export type AngleUnit = "deg" | "rad" | "grad";
export type NumberNotation = "auto" | "fixed" | "scientific" | "engineering";
export type TableFormat = "csv" | "tsv" | "json" | "markdown";
export type ReaderMode = "raw" | "visit";
export type SqlOutputFormatSetting = "json" | "table" | "csv" | "list";

export interface ToolboxConfig {
  /** Angle unit for calculator trig and inverse trig. */
  angleUnit: AngleUnit;
  /** Calculator result notation. */
  notation: NumberNotation;
  /** Decimal places for fixed, scientific, and engineering notation, 0-15. */
  decimalPlaces: number;
  /** Significant digits for auto notation, 1-17. */
  significantDigits: number;
  /** Decimal places for unit conversion results, 0-15. */
  unitDecimalPlaces: number;
  /** Hex dump bytes per line: 8, 16, or 32. */
  hexBytesPerLine: number;
  /** Hex dump and search output in uppercase. */
  hexUppercase: boolean;
  /** Hex dump shows the ASCII gutter. */
  hexShowAscii: boolean;
  /** Largest file the hex tools will load, in bytes, 1024 to 16777216. */
  hexMaxBytes: number;
  /** Default table format file_convert reads when none is named. */
  convertFromFormat: TableFormat;
  /** Default table format file_convert writes when none is named. */
  convertToFormat: TableFormat;
  /** Delimiter for csv input and output: comma, semicolon, pipe, or tab. */
  convertDelimiter: string;
  /** First row is a header row for csv, tsv, and markdown tables. */
  convertHeaderRow: boolean;
  /** Infer numbers, booleans, and null from table cells. */
  convertInferTypes: boolean;
  /** JSON indent for file_convert output, 0-10 spaces (the JSON.stringify maximum). */
  convertJsonIndent: number;
  /** Reader fetch mode: raw HTTP plus local extraction, or host visit. */
  readerMode: ReaderMode;
  /** Reader output cap in characters, 1000 to 200000. */
  readerMaxChars: number;
  /** Reader appends the page link list. */
  readerIncludeLinks: boolean;
  /** Reader appends image links (visit mode) or image URLs (raw mode). */
  readerIncludeImageLinks: boolean;
  /** Reader user agent override, empty means host default. */
  readerUserAgent: string;
  /** Reader user agent preset for visit mode, empty means host default. */
  readerUserAgentPreset: string;
  /** ffmpeg binary name or path in the terminal environment. */
  ffmpegBinary: string;
  /** ffprobe binary name or path in the terminal environment. */
  ffprobeBinary: string;
  /** ffmpeg and ffprobe timeout in milliseconds, 1000 to 3600000. */
  ffmpegTimeoutMs: number;
  /** Pass -y to ffmpeg so existing outputs are overwritten. */
  ffmpegOverwrite: boolean;
  /** Extra raw ffmpeg arguments appended before the output path. */
  ffmpegExtraArgs: string;
  /** sqlite3 binary name or path in the terminal environment. */
  sqliteBinary: string;
  /** SQL viewer opens databases read-only unless a call overrides it. */
  sqliteReadonly: boolean;
  /** SQL viewer row cap for SELECT without LIMIT, 1 to 100000. */
  sqliteMaxRows: number;
  /** SQL viewer output format. */
  sqliteOutputFormat: SqlOutputFormatSetting;
  /** sqlite3 timeout in milliseconds, 1000 to 600000. */
  sqliteTimeoutMs: number;
  /** HTML packager inlines local stylesheets by default. */
  htmlInlineCss: boolean;
  /** HTML packager inlines local scripts by default. */
  htmlInlineJs: boolean;
  /** HTML packager inlines local images as data URIs by default. */
  htmlInlineImages: boolean;
  /** HTML packager minifies whitespace by default. */
  htmlMinify: boolean;
  /** HTML packager strips HTML comments by default. */
  htmlStripComments: boolean;
  /** HTML packager charset meta value when the page has none. */
  htmlCharset: string;
  /** HTML packager adds a viewport meta when the page has none. */
  htmlEnsureViewport: boolean;
  /** Android intent and broadcast commands only print, never run, by default. */
  intentDryRun: boolean;
  /** Default Android user for intent commands: current, all, foreground, or an id. */
  intentUser: string;
  /** Intent command timeout in milliseconds, 1000 to 600000. */
  intentTimeoutMs: number;
  /** Performance monitor default sections, comma separated. */
  perfSections: string;
  /** Performance monitor timeout in milliseconds, 1000 to 600000. */
  perfTimeoutMs: number;
  /** UI debugger dump file path on the device. */
  uiDumpPath: string;
  /** UI debugger shows clickable nodes only by default. */
  uiOnlyClickable: boolean;
  /** UI debugger shows nodes with text or a content description only by default. */
  uiOnlyWithText: boolean;
  /** UI debugger node cap, 1 to 10000. */
  uiMaxNodes: number;
  /** UI debugger timeout in milliseconds, 1000 to 600000. */
  uiTimeoutMs: number;
  /** Tool tester default repeat count, 1 to 20. */
  toolTestRepeat: number;
  /** Largest avatar file avatar_inspect will load, in bytes. */
  avatarMaxBytes: number;
  /** Avatar emotion fallback chain, comma separated, tried in order. */
  avatarEmotionFallback: string;
}

export const TOOLBOX_CONFIG_FILE = "toolbox.json";

export function defaultToolboxConfig(): ToolboxConfig {
  return {
    angleUnit: "deg",
    notation: "auto",
    decimalPlaces: 10,
    significantDigits: 12,
    unitDecimalPlaces: 6,
    hexBytesPerLine: 16,
    hexUppercase: false,
    hexShowAscii: true,
    hexMaxBytes: 1048576,
    convertFromFormat: "csv",
    convertToFormat: "json",
    convertDelimiter: ",",
    convertHeaderRow: true,
    convertInferTypes: true,
    convertJsonIndent: 2,
    readerMode: "raw",
    readerMaxChars: 30000,
    readerIncludeLinks: false,
    readerIncludeImageLinks: false,
    readerUserAgent: "",
    readerUserAgentPreset: "",
    ffmpegBinary: "ffmpeg",
    ffprobeBinary: "ffprobe",
    ffmpegTimeoutMs: 300000,
    ffmpegOverwrite: false,
    ffmpegExtraArgs: "",
    sqliteBinary: "sqlite3",
    sqliteReadonly: true,
    sqliteMaxRows: 200,
    sqliteOutputFormat: "json",
    sqliteTimeoutMs: 60000,
    htmlInlineCss: true,
    htmlInlineJs: true,
    htmlInlineImages: true,
    htmlMinify: false,
    htmlStripComments: false,
    htmlCharset: "utf-8",
    htmlEnsureViewport: true,
    intentDryRun: false,
    intentUser: "current",
    intentTimeoutMs: 60000,
    perfSections: "cpu,memory,battery,thermal,storage,uptime,load",
    perfTimeoutMs: 60000,
    uiDumpPath: "/sdcard/window_dump.xml",
    uiOnlyClickable: false,
    uiOnlyWithText: false,
    uiMaxNodes: 500,
    uiTimeoutMs: 60000,
    toolTestRepeat: 1,
    avatarMaxBytes: 67108864,
    avatarEmotionFallback: "neutral,idle,default",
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

function text(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

export function normalizeToolboxConfig(input: unknown): ToolboxConfig {
  const base = defaultToolboxConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const bytesPerLine = clampInt(c.hexBytesPerLine, 1, 1024, base.hexBytesPerLine);
  return {
    angleUnit: oneOf(c.angleUnit, ["deg", "rad", "grad"] as const, base.angleUnit),
    notation: oneOf(c.notation, ["auto", "fixed", "scientific", "engineering"] as const, base.notation),
    decimalPlaces: clampInt(c.decimalPlaces, 0, 15, base.decimalPlaces),
    significantDigits: clampInt(c.significantDigits, 1, 17, base.significantDigits),
    unitDecimalPlaces: clampInt(c.unitDecimalPlaces, 0, 15, base.unitDecimalPlaces),
    hexBytesPerLine: bytesPerLine === 8 || bytesPerLine === 32 ? bytesPerLine : 16,
    hexUppercase: c.hexUppercase === true,
    hexShowAscii: c.hexShowAscii !== false,
    hexMaxBytes: clampInt(c.hexMaxBytes, 1, Number.MAX_SAFE_INTEGER, base.hexMaxBytes),
    convertFromFormat: oneOf(c.convertFromFormat, ["csv", "tsv", "json", "markdown"] as const, base.convertFromFormat),
    convertToFormat: oneOf(c.convertToFormat, ["csv", "tsv", "json", "markdown"] as const, base.convertToFormat),
    convertDelimiter: oneOf(c.convertDelimiter, [",", ";", "|", "\t"] as const, base.convertDelimiter),
    convertHeaderRow: c.convertHeaderRow !== false,
    convertInferTypes: c.convertInferTypes !== false,
    convertJsonIndent: clampInt(c.convertJsonIndent, 0, 10, base.convertJsonIndent),
    readerMode: oneOf(c.readerMode, ["raw", "visit"] as const, base.readerMode),
    readerMaxChars: clampInt(c.readerMaxChars, 1, Number.MAX_SAFE_INTEGER, base.readerMaxChars),
    readerIncludeLinks: c.readerIncludeLinks === true,
    readerIncludeImageLinks: c.readerIncludeImageLinks === true,
    readerUserAgent: text(c.readerUserAgent, base.readerUserAgent),
    readerUserAgentPreset: text(c.readerUserAgentPreset, base.readerUserAgentPreset),
    ffmpegBinary: text(c.ffmpegBinary, base.ffmpegBinary).trim() || base.ffmpegBinary,
    ffprobeBinary: text(c.ffprobeBinary, base.ffprobeBinary).trim() || base.ffprobeBinary,
    ffmpegTimeoutMs: clampInt(c.ffmpegTimeoutMs, 1, 2147483647, base.ffmpegTimeoutMs),
    ffmpegOverwrite: c.ffmpegOverwrite === true,
    ffmpegExtraArgs: text(c.ffmpegExtraArgs, base.ffmpegExtraArgs),
    sqliteBinary: text(c.sqliteBinary, base.sqliteBinary).trim() || base.sqliteBinary,
    sqliteReadonly: c.sqliteReadonly !== false,
    sqliteMaxRows: clampInt(c.sqliteMaxRows, 1, Number.MAX_SAFE_INTEGER, base.sqliteMaxRows),
    sqliteOutputFormat: oneOf(c.sqliteOutputFormat, ["json", "table", "csv", "list"] as const, base.sqliteOutputFormat),
    sqliteTimeoutMs: clampInt(c.sqliteTimeoutMs, 1, 2147483647, base.sqliteTimeoutMs),
    htmlInlineCss: c.htmlInlineCss !== false,
    htmlInlineJs: c.htmlInlineJs !== false,
    htmlInlineImages: c.htmlInlineImages !== false,
    htmlMinify: c.htmlMinify === true,
    htmlStripComments: c.htmlStripComments === true,
    htmlCharset: text(c.htmlCharset, base.htmlCharset).trim() || base.htmlCharset,
    htmlEnsureViewport: c.htmlEnsureViewport !== false,
    intentDryRun: c.intentDryRun === true,
    intentUser: text(c.intentUser, base.intentUser).trim() || base.intentUser,
    intentTimeoutMs: clampInt(c.intentTimeoutMs, 1, 2147483647, base.intentTimeoutMs),
    perfSections: text(c.perfSections, base.perfSections).trim() || base.perfSections,
    perfTimeoutMs: clampInt(c.perfTimeoutMs, 1, 2147483647, base.perfTimeoutMs),
    uiDumpPath: text(c.uiDumpPath, base.uiDumpPath).trim() || base.uiDumpPath,
    uiOnlyClickable: c.uiOnlyClickable === true,
    uiOnlyWithText: c.uiOnlyWithText === true,
    uiMaxNodes: clampInt(c.uiMaxNodes, 1, Number.MAX_SAFE_INTEGER, base.uiMaxNodes),
    uiTimeoutMs: clampInt(c.uiTimeoutMs, 1, 2147483647, base.uiTimeoutMs),
    toolTestRepeat: clampInt(c.toolTestRepeat, 1, Number.MAX_SAFE_INTEGER, base.toolTestRepeat),
    avatarMaxBytes: clampInt(c.avatarMaxBytes, 1, Number.MAX_SAFE_INTEGER, base.avatarMaxBytes),
    avatarEmotionFallback: text(c.avatarEmotionFallback, base.avatarEmotionFallback),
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
  return `${dir}${TOOLBOX_CONFIG_FILE}`;
}

export async function loadToolboxConfig(deps: FileDeps): Promise<ToolboxConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultToolboxConfig();
  }
  if (!found.exists) return defaultToolboxConfig();
  const raw = await deps.files.read(configPath(deps));
  const textValue = typeof raw === "string" ? raw : raw.content;
  if (textValue.trim() === "") return defaultToolboxConfig();
  try {
    return normalizeToolboxConfig(JSON.parse(textValue));
  } catch {
    throw new Error("Toolbox settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveToolboxConfig(deps: FileDeps, config: ToolboxConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeToolboxConfig(config), null, 2));
}
