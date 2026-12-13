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
  /** JSON indent for file_convert output, 0-8 spaces. */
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

export function normalizeToolboxConfig(input: unknown): ToolboxConfig {
  const base = defaultToolboxConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const bytesPerLine = clampInt(c.hexBytesPerLine, 8, 32, base.hexBytesPerLine);
  return {
    angleUnit: oneOf(c.angleUnit, ["deg", "rad", "grad"] as const, base.angleUnit),
    notation: oneOf(c.notation, ["auto", "fixed", "scientific", "engineering"] as const, base.notation),
    decimalPlaces: clampInt(c.decimalPlaces, 0, 15, base.decimalPlaces),
    significantDigits: clampInt(c.significantDigits, 1, 17, base.significantDigits),
    unitDecimalPlaces: clampInt(c.unitDecimalPlaces, 0, 15, base.unitDecimalPlaces),
    hexBytesPerLine: bytesPerLine === 8 || bytesPerLine === 32 ? bytesPerLine : 16,
    hexUppercase: c.hexUppercase === true,
    hexShowAscii: c.hexShowAscii !== false,
    hexMaxBytes: clampInt(c.hexMaxBytes, 1024, 16777216, base.hexMaxBytes),
    convertFromFormat: oneOf(c.convertFromFormat, ["csv", "tsv", "json", "markdown"] as const, base.convertFromFormat),
    convertToFormat: oneOf(c.convertToFormat, ["csv", "tsv", "json", "markdown"] as const, base.convertToFormat),
    convertDelimiter: oneOf(c.convertDelimiter, [",", ";", "|", "\t"] as const, base.convertDelimiter),
    convertHeaderRow: c.convertHeaderRow !== false,
    convertInferTypes: c.convertInferTypes !== false,
    convertJsonIndent: clampInt(c.convertJsonIndent, 0, 8, base.convertJsonIndent),
    readerMode: oneOf(c.readerMode, ["raw", "visit"] as const, base.readerMode),
    readerMaxChars: clampInt(c.readerMaxChars, 1000, 200000, base.readerMaxChars),
    readerIncludeLinks: c.readerIncludeLinks === true,
    readerIncludeImageLinks: c.readerIncludeImageLinks === true,
    readerUserAgent: text(c.readerUserAgent, base.readerUserAgent, 512),
    readerUserAgentPreset: text(c.readerUserAgentPreset, base.readerUserAgentPreset, 128),
    ffmpegBinary: text(c.ffmpegBinary, base.ffmpegBinary, 512).trim() || base.ffmpegBinary,
    ffprobeBinary: text(c.ffprobeBinary, base.ffprobeBinary, 512).trim() || base.ffprobeBinary,
    ffmpegTimeoutMs: clampInt(c.ffmpegTimeoutMs, 1000, 3600000, base.ffmpegTimeoutMs),
    ffmpegOverwrite: c.ffmpegOverwrite === true,
    ffmpegExtraArgs: text(c.ffmpegExtraArgs, base.ffmpegExtraArgs, 4096),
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
