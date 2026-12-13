/* METADATA
{
    "api_version": "2.0.0",
    "name": "toolbox_tools",
    "display_name": { "en": "Toolbox Tools" },
    "description": {
        "en": "Operit 1 Toolbox parity: calculator, statistics, unit conversion, hex dump/search/patch, table file conversion (csv, tsv, json, markdown), readable web page reader, and ffmpeg/ffprobe presets. Every option has a stored default in Toolbox settings, none is hidden."
    },
    "category": "Utility",
    "tools": [
        { "name": "calculator", "description": { "en": "Evaluate a math expression exactly instead of estimating: + - * / % ^, parentheses, implicit multiplication (2pi), postfix factorial (5!), constants pi tau e phi, functions sin cos tan asin acos atan atan2 sinh cosh tanh sqrt cbrt abs ln log log2 log10 exp floor ceil round trunc sign min max pow hypot gcd lcm mod fact deg rad. Trig uses the configured angle unit unless angle_unit is given." }, "parameters": [
            { "name": "expression", "description": { "en": "Expression, e.g. sqrt(2)^2 + sin(30) or 2pi*r." }, "type": "string", "required": true },
            { "name": "angle_unit", "description": { "en": "deg, rad, or grad for trig. Default is the configured unit (deg)." }, "type": "string", "required": false },
            { "name": "notation", "description": { "en": "auto, fixed, scientific, or engineering. Default is the configured notation (auto)." }, "type": "string", "required": false },
            { "name": "decimal_places", "description": { "en": "Decimal places for fixed, scientific, and engineering notation, 0-15. Default is the configured value (10)." }, "type": "number", "required": false },
            { "name": "significant_digits", "description": { "en": "Significant digits for auto notation, 1-17. Default is the configured value (12)." }, "type": "number", "required": false },
            { "name": "variables_json", "description": { "en": "JSON object of variable values, e.g. {\"r\": 3}. Names are case-insensitive." }, "type": "string", "required": false }
        ] },
        { "name": "statistics", "description": { "en": "Descriptive statistics for a list of numbers: count, sum, mean, median, mode, min, max, range, population and sample variance and standard deviation, quartiles, and IQR." }, "parameters": [
            { "name": "values", "description": { "en": "Numbers separated by commas, spaces, or newlines, or a JSON array like [1, 2, 3]." }, "type": "string", "required": true }
        ] },
        { "name": "unit_convert", "description": { "en": "Convert between units: length, mass, volume, time, speed, area, data, energy, pressure, angle, and temperature (c, f, k). Use unit_list for every unit name." }, "parameters": [
            { "name": "value", "description": { "en": "Value to convert." }, "type": "number", "required": true },
            { "name": "from", "description": { "en": "Source unit, e.g. lb, mi, gal, f, gib." }, "type": "string", "required": true },
            { "name": "to", "description": { "en": "Target unit in the same category, e.g. kg, km, l, c, gb." }, "type": "string", "required": true },
            { "name": "decimal_places", "description": { "en": "Decimal places in the formatted result, 0-15. Default is the configured value (6). The raw result is also returned." }, "type": "number", "required": false }
        ] },
        { "name": "unit_list", "description": { "en": "List every unit unit_convert accepts, grouped by category." }, "parameters": [] },
        { "name": "hex_dump", "description": { "en": "Hex dump a file (or base64 data): address, hex bytes, and ASCII gutter. Read-only." }, "parameters": [
            { "name": "path", "description": { "en": "File path to dump. Give path or data_base64." }, "type": "string", "required": false },
            { "name": "data_base64", "description": { "en": "Base64 data to dump instead of a file." }, "type": "string", "required": false },
            { "name": "offset", "description": { "en": "Start byte offset. Default 0." }, "type": "number", "required": false },
            { "name": "length", "description": { "en": "Bytes to dump. Default is to the end, capped by the configured max bytes." }, "type": "number", "required": false },
            { "name": "bytes_per_line", "description": { "en": "8, 16, or 32. Default is the configured value (16)." }, "type": "number", "required": false },
            { "name": "uppercase", "description": { "en": "Uppercase hex. Default is the configured value (false)." }, "type": "boolean", "required": false },
            { "name": "show_ascii", "description": { "en": "Show the ASCII gutter. Default is the configured value (true)." }, "type": "boolean", "required": false }
        ] },
        { "name": "hex_search", "description": { "en": "Search a file (or base64 data) for a hex byte pattern or a text string. Returns every match offset, decimal and hex. Read-only." }, "parameters": [
            { "name": "path", "description": { "en": "File path to search. Give path or data_base64." }, "type": "string", "required": false },
            { "name": "data_base64", "description": { "en": "Base64 data to search instead of a file." }, "type": "string", "required": false },
            { "name": "hex_pattern", "description": { "en": "Hex bytes to find, e.g. 89504e47 or 89 50 4e 47. Give hex_pattern or text_pattern." }, "type": "string", "required": false },
            { "name": "text_pattern", "description": { "en": "UTF-8 text to find instead of hex bytes." }, "type": "string", "required": false },
            { "name": "max_matches", "description": { "en": "Stop after this many matches, 1-10000. Default 100." }, "type": "number", "required": false }
        ] },
        { "name": "hex_patch", "description": { "en": "Patch bytes in a file at an offset with hex bytes or UTF-8 text. Reports old and new bytes. Use dry_run to preview without writing, output_path to write a copy instead of editing in place." }, "parameters": [
            { "name": "path", "description": { "en": "File to patch." }, "type": "string", "required": true },
            { "name": "offset", "description": { "en": "Byte offset to patch at." }, "type": "number", "required": true },
            { "name": "hex_bytes", "description": { "en": "Replacement hex bytes, e.g. deadbeef. Give hex_bytes or text." }, "type": "string", "required": false },
            { "name": "text", "description": { "en": "Replacement UTF-8 text instead of hex bytes." }, "type": "string", "required": false },
            { "name": "allow_extend", "description": { "en": "Allow the patch to grow the file past its current end (gap filled with zero bytes). Default false." }, "type": "boolean", "required": false },
            { "name": "output_path", "description": { "en": "Write the patched bytes here instead of editing path in place." }, "type": "string", "required": false },
            { "name": "dry_run", "description": { "en": "Preview old and new bytes without writing anything. Default false." }, "type": "boolean", "required": false }
        ] },
        { "name": "file_convert", "description": { "en": "Convert a table between csv, tsv, json (array of objects), and markdown table formats. Reads text or a file, returns the converted text, and writes it when output_path is given." }, "parameters": [
            { "name": "text", "description": { "en": "Table text to convert. Give text or input_path." }, "type": "string", "required": false },
            { "name": "input_path", "description": { "en": "File to read the table from instead of text." }, "type": "string", "required": false },
            { "name": "output_path", "description": { "en": "Write the converted table to this file as well as returning it." }, "type": "string", "required": false },
            { "name": "from_format", "description": { "en": "csv, tsv, json, or markdown. Default is the configured format (csv)." }, "type": "string", "required": false },
            { "name": "to_format", "description": { "en": "csv, tsv, json, or markdown. Default is the configured format (json)." }, "type": "string", "required": false },
            { "name": "delimiter", "description": { "en": "csv delimiter: comma, semicolon, pipe, or tab character. Default is the configured delimiter (comma). Ignored for tsv." }, "type": "string", "required": false },
            { "name": "header_row", "description": { "en": "First row is a header row. Default is the configured value (true). Markdown output always has a header." }, "type": "boolean", "required": false },
            { "name": "infer_types", "description": { "en": "Infer numbers, booleans, and null from cells. Default is the configured value (true)." }, "type": "boolean", "required": false },
            { "name": "json_indent", "description": { "en": "JSON indent spaces, 0-8. Default is the configured value (2)." }, "type": "number", "required": false }
        ] },
        { "name": "reader_fetch", "description": { "en": "Fetch a web page and return its readable text: title, description, headings, paragraphs, and lists, with navigation and scripts stripped. Raw mode fetches HTML directly and extracts locally; visit mode uses the host page visit. This is not a browser and does not run page JavaScript in raw mode." }, "parameters": [
            { "name": "url", "description": { "en": "Page URL, http or https." }, "type": "string", "required": true },
            { "name": "mode", "description": { "en": "raw or visit. Default is the configured mode (raw)." }, "type": "string", "required": false },
            { "name": "max_chars", "description": { "en": "Output cap in characters, 1000-200000. Default is the configured value (30000)." }, "type": "number", "required": false },
            { "name": "include_links", "description": { "en": "Append the page link list. Default is the configured value (false)." }, "type": "boolean", "required": false },
            { "name": "include_image_links", "description": { "en": "Append image URLs. Default is the configured value (false)." }, "type": "boolean", "required": false },
            { "name": "user_agent", "description": { "en": "User agent override. Default is the configured value (empty means host default)." }, "type": "string", "required": false },
            { "name": "user_agent_preset", "description": { "en": "Host user agent preset, visit mode only. Default is the configured value (empty means host default)." }, "type": "string", "required": false },
            { "name": "headers_json", "description": { "en": "JSON object of extra request headers, e.g. {\"Accept-Language\": \"en\"}." }, "type": "string", "required": false }
        ] },
        { "name": "ffmpeg_run", "description": { "en": "Run ffmpeg in the terminal environment with a preset: convert, extract_audio, trim, resize, gif, thumbnail, extract_frames, or custom. Only options you set become flags. Use dry_run to see the exact command without running it. Needs ffmpeg installed in the terminal environment; ffmpeg_probe checks the input first." }, "parameters": [
            { "name": "preset", "description": { "en": "convert, extract_audio, trim, resize, gif, thumbnail, extract_frames, or custom." }, "type": "string", "required": true },
            { "name": "input", "description": { "en": "Input media path in the terminal environment." }, "type": "string", "required": true },
            { "name": "output", "description": { "en": "Output path. For extract_frames use a pattern like frame-%04d.png." }, "type": "string", "required": true },
            { "name": "video_codec", "description": { "en": "Video codec token, e.g. libx264, libx265, copy. Unset means ffmpeg default for the output format." }, "type": "string", "required": false },
            { "name": "audio_codec", "description": { "en": "Audio codec token, e.g. aac, libmp3lame, copy. Unset means ffmpeg default." }, "type": "string", "required": false },
            { "name": "crf", "description": { "en": "Constant rate factor, 0-51. Unset means encoder default." }, "type": "number", "required": false },
            { "name": "encoder_preset", "description": { "en": "Encoder preset token, e.g. ultrafast, medium, slow. Unset means encoder default." }, "type": "string", "required": false },
            { "name": "video_bitrate", "description": { "en": "Video bitrate token, e.g. 2M or 800k." }, "type": "string", "required": false },
            { "name": "audio_bitrate", "description": { "en": "Audio bitrate token, e.g. 128k." }, "type": "string", "required": false },
            { "name": "width", "description": { "en": "Output width in pixels, 2-16384. Height scales to keep aspect when height is unset." }, "type": "number", "required": false },
            { "name": "height", "description": { "en": "Output height in pixels, 2-16384. Width scales to keep aspect when width is unset." }, "type": "number", "required": false },
            { "name": "fps", "description": { "en": "Frames per second, 0.01-240." }, "type": "number", "required": false },
            { "name": "start_seconds", "description": { "en": "Trim start in seconds. Trim preset only." }, "type": "number", "required": false },
            { "name": "duration_seconds", "description": { "en": "Trim or gif duration in seconds." }, "type": "number", "required": false },
            { "name": "timestamp_seconds", "description": { "en": "Thumbnail timestamp in seconds. Default 0." }, "type": "number", "required": false },
            { "name": "overwrite", "description": { "en": "Overwrite an existing output (-y). When false, ffmpeg refuses to overwrite (-n). Default is the configured value (false)." }, "type": "boolean", "required": false },
            { "name": "extra_args", "description": { "en": "Extra raw ffmpeg arguments appended before the output path. Default is the configured value (empty)." }, "type": "string", "required": false },
            { "name": "binary", "description": { "en": "ffmpeg binary name or path. Default is the configured value (ffmpeg)." }, "type": "string", "required": false },
            { "name": "timeout_ms", "description": { "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (300000)." }, "type": "number", "required": false },
            { "name": "dry_run", "description": { "en": "Return the exact command without running it. Default false." }, "type": "boolean", "required": false }
        ] },
        { "name": "ffmpeg_probe", "description": { "en": "Run ffprobe on a media file and return format and stream info as JSON." }, "parameters": [
            { "name": "input", "description": { "en": "Media path in the terminal environment." }, "type": "string", "required": true },
            { "name": "binary", "description": { "en": "ffprobe binary name or path. Default is the configured value (ffprobe)." }, "type": "string", "required": false },
            { "name": "timeout_ms", "description": { "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (300000)." }, "type": "number", "required": false }
        ] },
        { "name": "get_toolbox_settings", "description": { "en": "Show every Toolbox default: angle unit, notation, hex dump, table conversion, reader, and ffmpeg options." }, "parameters": [] },
        { "name": "update_toolbox_settings", "description": { "en": "Change Toolbox settings. Only the fields given are changed. Every option is exposed, none is hidden." }, "parameters": [
            { "name": "angle_unit", "description": { "en": "deg, rad, or grad." }, "type": "string", "required": false },
            { "name": "notation", "description": { "en": "auto, fixed, scientific, or engineering." }, "type": "string", "required": false },
            { "name": "decimal_places", "description": { "en": "0-15." }, "type": "number", "required": false },
            { "name": "significant_digits", "description": { "en": "1-17." }, "type": "number", "required": false },
            { "name": "unit_decimal_places", "description": { "en": "0-15." }, "type": "number", "required": false },
            { "name": "hex_bytes_per_line", "description": { "en": "8, 16, or 32." }, "type": "number", "required": false },
            { "name": "hex_uppercase", "description": { "en": "Uppercase hex output." }, "type": "boolean", "required": false },
            { "name": "hex_show_ascii", "description": { "en": "Show ASCII gutter in hex dumps." }, "type": "boolean", "required": false },
            { "name": "hex_max_bytes", "description": { "en": "Largest file hex tools load, 1024-16777216 bytes." }, "type": "number", "required": false },
            { "name": "convert_from_format", "description": { "en": "csv, tsv, json, or markdown." }, "type": "string", "required": false },
            { "name": "convert_to_format", "description": { "en": "csv, tsv, json, or markdown." }, "type": "string", "required": false },
            { "name": "convert_delimiter", "description": { "en": "comma, semicolon, pipe, or tab character." }, "type": "string", "required": false },
            { "name": "convert_header_row", "description": { "en": "First table row is a header." }, "type": "boolean", "required": false },
            { "name": "convert_infer_types", "description": { "en": "Infer numbers, booleans, and null from cells." }, "type": "boolean", "required": false },
            { "name": "convert_json_indent", "description": { "en": "0-8 spaces." }, "type": "number", "required": false },
            { "name": "reader_mode", "description": { "en": "raw or visit." }, "type": "string", "required": false },
            { "name": "reader_max_chars", "description": { "en": "1000-200000." }, "type": "number", "required": false },
            { "name": "reader_include_links", "description": { "en": "Append link list." }, "type": "boolean", "required": false },
            { "name": "reader_include_image_links", "description": { "en": "Append image URLs." }, "type": "boolean", "required": false },
            { "name": "reader_user_agent", "description": { "en": "User agent override, empty means host default." }, "type": "string", "required": false },
            { "name": "reader_user_agent_preset", "description": { "en": "Host preset for visit mode, empty means host default." }, "type": "string", "required": false },
            { "name": "ffmpeg_binary", "description": { "en": "ffmpeg binary name or path." }, "type": "string", "required": false },
            { "name": "ffprobe_binary", "description": { "en": "ffprobe binary name or path." }, "type": "string", "required": false },
            { "name": "ffmpeg_timeout_ms", "description": { "en": "1000-3600000." }, "type": "number", "required": false },
            { "name": "ffmpeg_overwrite", "description": { "en": "Pass -y instead of -n." }, "type": "boolean", "required": false },
            { "name": "ffmpeg_extra_args", "description": { "en": "Extra raw ffmpeg arguments, empty for none." }, "type": "string", "required": false }
        ] }
    ]
}*/

import {
  loadToolboxConfig, normalizeToolboxConfig, saveToolboxConfig,
  type AngleUnit, type FileDeps, type NumberNotation, type ReaderMode,
  type TableFormat, type ToolboxConfig,
} from "../config.js";
import {
  base64FromBytes, buildFfmpegCommand, buildFfprobeCommand, bytesFromBase64,
  calculate, convertTable, convertUnit, extractReadable, formatNumber,
  hexDump, hexPatch, hexSearch, listUnits, parseHexBytes, statistics,
  textToBytes, type FfmpegPreset,
} from "../toolbox.js";

function deps(): FileDeps {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

function config(): Promise<ToolboxConfig> {
  return loadToolboxConfig(deps());
}

function wrap<T>(handler: (params: T) => Promise<unknown>, params: T): Promise<void> {
  return handler(params).then(
    (result) => { complete(result); },
    (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); },
  );
}

function requireText(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(name + " is required and must be non-empty text");
  }
  return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T, name: string): T {
  if (value === undefined) return fallback;
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  throw new Error(name + " must be one of " + allowed.join(", ") + ", got " + JSON.stringify(value));
}

async function calculatorTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const expression = requireText(params.expression, "expression");
  const angleUnit = oneOf<AngleUnit>(params.angle_unit, ["deg", "rad", "grad"], cfg.angleUnit, "angle_unit");
  const notation = oneOf<NumberNotation>(
    params.notation, ["auto", "fixed", "scientific", "engineering"], cfg.notation, "notation");
  let variables: Record<string, number> = {};
  if (params.variables_json !== undefined) {
    const parsed: unknown = JSON.parse(requireText(params.variables_json, "variables_json"));
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("variables_json must be a JSON object of numbers");
    }
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value !== "number") throw new Error("Variable " + key + " is not a number");
      variables[key.toLowerCase()] = value;
    }
  }
  const result = calculate(expression, { angleUnit, variables });
  const formatted = formatNumber(result, {
    notation,
    decimalPlaces: typeof params.decimal_places === "number" ? params.decimal_places : cfg.decimalPlaces,
    significantDigits: typeof params.significant_digits === "number" ? params.significant_digits : cfg.significantDigits,
  });
  return {
    success: true,
    results: expression + " = " + formatted,
    expression,
    result,
    formatted,
    angle_unit: angleUnit,
    notation,
  };
}

async function statisticsTool(params: Record<string, unknown>): Promise<unknown> {
  const raw = requireText(params.values, "values").trim();
  let values: number[];
  if (raw.startsWith("[")) {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.some((v) => typeof v !== "number")) {
      throw new Error("values JSON array must contain only numbers");
    }
    values = parsed as number[];
  } else {
    values = raw.split(/[\s,;]+/).filter(Boolean).map((part) => {
      const value = Number(part);
      if (!Number.isFinite(value)) throw new Error("Not a number: " + JSON.stringify(part));
      return value;
    });
  }
  const result = statistics(values);
  return {
    success: true,
    results: "count " + result.count + ", mean " + result.mean + ", median " + result.median +
      ", stdev (sample) " + (result.stdevSample ?? "n/a") + ", min " + result.min + ", max " + result.max,
    ...result,
  };
}

async function unitConvertTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  if (typeof params.value !== "number") throw new Error("value is required and must be a number");
  const conversion = convertUnit(params.value, requireText(params.from, "from"), requireText(params.to, "to"));
  const places = typeof params.decimal_places === "number" ? params.decimal_places : cfg.unitDecimalPlaces;
  const formatted = formatNumber(conversion.result, { notation: "fixed", decimalPlaces: places });
  return {
    success: true,
    results: conversion.value + " " + conversion.from + " = " + formatted + " " + conversion.to,
    ...conversion,
    formatted,
  };
}

async function unitListTool(): Promise<unknown> {
  const units = listUnits();
  return {
    success: true,
    results: Object.entries(units).map(([category, names]) => category + ": " + names.join(", ")).join("\n"),
    units,
  };
}

async function loadBytes(params: Record<string, unknown>, cfg: ToolboxConfig): Promise<{ bytes: number[]; source: string }> {
  let bytes: number[];
  let source: string;
  if (typeof params.data_base64 === "string" && params.data_base64 !== "") {
    bytes = bytesFromBase64(params.data_base64);
    source = "base64 data";
  } else if (typeof params.path === "string" && params.path !== "") {
    const file = await Tools.Files.readBinary(params.path);
    bytes = bytesFromBase64(file.contentBase64);
    source = params.path;
  } else {
    throw new Error("Give path or data_base64");
  }
  if (bytes.length > cfg.hexMaxBytes) {
    throw new Error(
      source + " is " + bytes.length + " bytes, over the configured hex max of " +
        cfg.hexMaxBytes + " bytes; raise hex_max_bytes in Toolbox settings to load it",
    );
  }
  return { bytes, source };
}

async function hexDumpTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const { bytes, source } = await loadBytes(params, cfg);
  const offset = typeof params.offset === "number" ? params.offset : 0;
  const dump = hexDump(bytes, {
    offset,
    length: typeof params.length === "number" ? params.length : undefined,
    bytesPerLine: typeof params.bytes_per_line === "number" ? params.bytes_per_line : cfg.hexBytesPerLine,
    uppercase: typeof params.uppercase === "boolean" ? params.uppercase : cfg.hexUppercase,
    showAscii: typeof params.show_ascii === "boolean" ? params.show_ascii : cfg.hexShowAscii,
  });
  return {
    success: true,
    results: source + " (" + bytes.length + " bytes), offset " + offset + ":\n" + (dump || "(no bytes in range)"),
    source,
    size: bytes.length,
    offset,
    dump,
  };
}

async function hexSearchTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const { bytes, source } = await loadBytes(params, cfg);
  let pattern: number[];
  let patternDescription: string;
  if (typeof params.hex_pattern === "string" && params.hex_pattern !== "") {
    pattern = parseHexBytes(params.hex_pattern);
    patternDescription = "hex " + params.hex_pattern;
  } else if (typeof params.text_pattern === "string" && params.text_pattern !== "") {
    pattern = textToBytes(params.text_pattern);
    patternDescription = "text " + JSON.stringify(params.text_pattern);
  } else {
    throw new Error("Give hex_pattern or text_pattern");
  }
  const maxMatches = typeof params.max_matches === "number"
    ? Math.min(10000, Math.max(1, Math.floor(params.max_matches)))
    : 100;
  const matches = hexSearch(bytes, pattern, maxMatches);
  return {
    success: true,
    results: matches.length === 0
      ? "No match for " + patternDescription + " in " + source + " (" + bytes.length + " bytes)"
      : matches.length + " match(es) for " + patternDescription + " in " + source + " at offset(s): " +
        matches.map((m) => m + " (0x" + m.toString(16) + ")").join(", "),
    source,
    size: bytes.length,
    matches,
  };
}

async function hexPatchTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const path = requireText(params.path, "path");
  if (typeof params.offset !== "number") throw new Error("offset is required and must be a number");
  let patch: number[];
  if (typeof params.hex_bytes === "string" && params.hex_bytes !== "") {
    patch = parseHexBytes(params.hex_bytes);
  } else if (typeof params.text === "string" && params.text !== "") {
    patch = textToBytes(params.text);
  } else {
    throw new Error("Give hex_bytes or text");
  }
  const file = await Tools.Files.readBinary(path);
  const bytes = bytesFromBase64(file.contentBase64);
  if (bytes.length > cfg.hexMaxBytes) {
    throw new Error(path + " is " + bytes.length + " bytes, over the configured hex max of " + cfg.hexMaxBytes);
  }
  const result = hexPatch(bytes, params.offset, patch, params.allow_extend === true);
  const outputPath = typeof params.output_path === "string" && params.output_path !== ""
    ? params.output_path
    : path;
  const dryRun = params.dry_run === true;
  if (!dryRun) {
    await Tools.Files.writeBinary(outputPath, base64FromBytes(result.bytes));
  }
  return {
    success: true,
    results: (dryRun ? "Dry run, nothing written. " : "Patched " + outputPath + ". ") +
      "Offset " + result.offset + ": " + (result.oldHex || "(past end)") + " -> " + result.newHex +
      (result.extended ? " (file extended to " + result.bytes.length + " bytes)" : ""),
    path,
    output_path: outputPath,
    offset: result.offset,
    old_hex: result.oldHex,
    new_hex: result.newHex,
    extended: result.extended,
    size: result.bytes.length,
    dry_run: dryRun,
  };
}

async function fileConvertTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  let text: string;
  if (typeof params.text === "string" && params.text !== "") {
    text = params.text;
  } else if (typeof params.input_path === "string" && params.input_path !== "") {
    const file = await Tools.Files.read(params.input_path);
    text = typeof file === "string" ? file : file.content;
  } else {
    throw new Error("Give text or input_path");
  }
  const from = oneOf<TableFormat>(
    params.from_format, ["csv", "tsv", "json", "markdown"], cfg.convertFromFormat, "from_format");
  const to = oneOf<TableFormat>(
    params.to_format, ["csv", "tsv", "json", "markdown"], cfg.convertToFormat, "to_format");
  const delimiter = params.delimiter === undefined
    ? cfg.convertDelimiter
    : oneOf(params.delimiter, [",", ";", "|", "\t"] as const, cfg.convertDelimiter, "delimiter");
  const conversion = convertTable(text, from, to, {
    delimiter,
    headerRow: typeof params.header_row === "boolean" ? params.header_row : cfg.convertHeaderRow,
    inferTypes: typeof params.infer_types === "boolean" ? params.infer_types : cfg.convertInferTypes,
    jsonIndent: typeof params.json_indent === "number" ? params.json_indent : cfg.convertJsonIndent,
  });
  let writtenTo: string | null = null;
  if (typeof params.output_path === "string" && params.output_path !== "") {
    await Tools.Files.write(params.output_path, conversion.text);
    writtenTo = params.output_path;
  }
  return {
    success: true,
    results: "Converted " + conversion.rows + " row(s), columns: " + conversion.columns.join(", ") +
      ", " + from + " to " + to + (writtenTo ? ", written to " + writtenTo : "") + ":\n" + conversion.text,
    ...conversion,
    output_path: writtenTo,
  };
}

async function readerFetchTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const url = requireText(params.url, "url");
  if (!/^https?:\/\//i.test(url)) throw new Error("url must start with http:// or https://");
  const mode = oneOf<ReaderMode>(params.mode, ["raw", "visit"], cfg.readerMode, "mode");
  const maxChars = typeof params.max_chars === "number" ? params.max_chars : cfg.readerMaxChars;
  const includeLinks = typeof params.include_links === "boolean" ? params.include_links : cfg.readerIncludeLinks;
  const includeImageLinks = typeof params.include_image_links === "boolean"
    ? params.include_image_links
    : cfg.readerIncludeImageLinks;
  const userAgent = typeof params.user_agent === "string" ? params.user_agent : cfg.readerUserAgent;
  const userAgentPreset = typeof params.user_agent_preset === "string"
    ? params.user_agent_preset
    : cfg.readerUserAgentPreset;
  let headers: Record<string, string> = {};
  if (params.headers_json !== undefined) {
    const parsed: unknown = JSON.parse(requireText(params.headers_json, "headers_json"));
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("headers_json must be a JSON object of header strings");
    }
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value !== "string") throw new Error("Header " + key + " is not a string");
      headers[key] = value;
    }
  }
  if (userAgent) headers = { "User-Agent": userAgent, ...headers };

  let title = "";
  let description = "";
  let text = "";
  let links: { text: string; url: string }[] = [];
  let imageLinks: string[] = [];
  let truncated = false;
  let statusCode: number | null = null;

  if (mode === "visit") {
    const visited = await Tools.Net.visit({
      url,
      include_image_links: includeImageLinks,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      user_agent_preset: userAgentPreset || undefined,
      user_agent: userAgent || undefined,
    });
    title = visited.title ?? "";
    description = visited.metadata?.description ?? "";
    text = visited.content ?? "";
    truncated = visited.contentTruncated === true;
    if (text.length > maxChars) {
      text = text.slice(0, maxChars) + "\n\n[Truncated at " + maxChars + " characters]";
      truncated = true;
    }
    if (includeLinks) {
      links = (visited.links ?? []).map((link) => ({
        text: String((link as { text?: unknown }).text ?? ""),
        url: String((link as { url?: unknown }).url ?? ""),
      }));
    }
    if (includeImageLinks) imageLinks = visited.imageLinks ?? [];
  } else {
    const response = await Tools.Net.http({
      url,
      method: "GET",
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      follow_redirects: true,
    });
    statusCode = response.statusCode;
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error("Fetching " + url + " returned HTTP " + response.statusCode + " " + response.statusMessage);
    }
    const extracted = extractReadable(response.content ?? "", {
      maxChars,
      includeLinks,
      includeImageLinks,
      baseUrl: response.url || url,
    });
    title = extracted.title;
    description = extracted.description;
    text = extracted.text;
    links = extracted.links;
    imageLinks = extracted.imageLinks;
    truncated = extracted.truncated;
  }

  const sections: string[] = [];
  if (title) sections.push("# " + title);
  if (description) sections.push(description);
  sections.push(text || "(no readable text found)");
  if (includeLinks && links.length > 0) {
    sections.push("Links:\n" + links.map((link) => "- " + link.text + ": " + link.url).join("\n"));
  }
  if (includeImageLinks && imageLinks.length > 0) {
    sections.push("Images:\n" + imageLinks.map((image) => "- " + image).join("\n"));
  }
  return {
    success: true,
    results: sections.join("\n\n"),
    url,
    mode,
    title,
    description,
    text,
    links,
    image_links: imageLinks,
    truncated,
    status_code: statusCode,
  };
}

async function runTerminal(command: string, timeoutMs: number): Promise<{ output: string; exitCode: number }> {
  const result = await Tools.System.terminal.hiddenExec(command, {
    executorKey: "toolbox",
    timeoutMs,
  });
  return { output: result.output ?? "", exitCode: result.exitCode ?? -1 };
}

async function ffmpegRunTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const preset = oneOf<FfmpegPreset>(
    params.preset,
    ["convert", "extract_audio", "trim", "resize", "gif", "thumbnail", "extract_frames", "custom"],
    "convert",
    "preset",
  );
  const command = buildFfmpegCommand({
    binary: typeof params.binary === "string" && params.binary !== "" ? params.binary : cfg.ffmpegBinary,
    preset,
    input: requireText(params.input, "input"),
    output: requireText(params.output, "output"),
    overwrite: typeof params.overwrite === "boolean" ? params.overwrite : cfg.ffmpegOverwrite,
    videoCodec: typeof params.video_codec === "string" ? params.video_codec : undefined,
    audioCodec: typeof params.audio_codec === "string" ? params.audio_codec : undefined,
    crf: typeof params.crf === "number" ? params.crf : undefined,
    encoderPreset: typeof params.encoder_preset === "string" ? params.encoder_preset : undefined,
    videoBitrate: typeof params.video_bitrate === "string" ? params.video_bitrate : undefined,
    audioBitrate: typeof params.audio_bitrate === "string" ? params.audio_bitrate : undefined,
    width: typeof params.width === "number" ? params.width : undefined,
    height: typeof params.height === "number" ? params.height : undefined,
    fps: typeof params.fps === "number" ? params.fps : undefined,
    startSeconds: typeof params.start_seconds === "number" ? params.start_seconds : undefined,
    durationSeconds: typeof params.duration_seconds === "number" ? params.duration_seconds : undefined,
    timestampSeconds: typeof params.timestamp_seconds === "number" ? params.timestamp_seconds : undefined,
    extraArgs: typeof params.extra_args === "string" ? params.extra_args : cfg.ffmpegExtraArgs,
  });
  if (params.dry_run === true) {
    return { success: true, results: "Dry run, nothing executed:\n" + command, command, dry_run: true };
  }
  const timeoutMs = typeof params.timeout_ms === "number" ? params.timeout_ms : cfg.ffmpegTimeoutMs;
  const { output, exitCode } = await runTerminal(command, timeoutMs);
  if (exitCode !== 0) {
    throw new Error(
      "ffmpeg exited with code " + exitCode + ". Command: " + command +
        "\nOutput (last 2000 chars): " + output.slice(-2000) +
        "\nIf ffmpeg is not installed in the terminal environment, install it there or set ffmpeg_binary in Toolbox settings.",
    );
  }
  return {
    success: true,
    results: "ffmpeg finished: " + String(params.output) + "\nCommand: " + command +
      (output ? "\nOutput (last 2000 chars): " + output.slice(-2000) : ""),
    command,
    exit_code: exitCode,
    output: output.slice(-8000),
  };
}

async function ffmpegProbeTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const command = buildFfprobeCommand(
    typeof params.binary === "string" && params.binary !== "" ? params.binary : cfg.ffprobeBinary,
    requireText(params.input, "input"),
  );
  const timeoutMs = typeof params.timeout_ms === "number" ? params.timeout_ms : cfg.ffmpegTimeoutMs;
  const { output, exitCode } = await runTerminal(command, timeoutMs);
  if (exitCode !== 0) {
    throw new Error(
      "ffprobe exited with code " + exitCode + ". Command: " + command +
        "\nOutput (last 2000 chars): " + output.slice(-2000),
    );
  }
  let probe: unknown = null;
  try { probe = JSON.parse(output); } catch { probe = null; }
  return { success: true, results: output, command, exit_code: exitCode, probe };
}

async function getSettings(): Promise<unknown> {
  const cfg = await config();
  return { success: true, results: JSON.stringify(cfg, null, 2), ...cfg };
}

const SETTING_FIELDS: [string, keyof ToolboxConfig][] = [
  ["angle_unit", "angleUnit"],
  ["notation", "notation"],
  ["decimal_places", "decimalPlaces"],
  ["significant_digits", "significantDigits"],
  ["unit_decimal_places", "unitDecimalPlaces"],
  ["hex_bytes_per_line", "hexBytesPerLine"],
  ["hex_uppercase", "hexUppercase"],
  ["hex_show_ascii", "hexShowAscii"],
  ["hex_max_bytes", "hexMaxBytes"],
  ["convert_from_format", "convertFromFormat"],
  ["convert_to_format", "convertToFormat"],
  ["convert_delimiter", "convertDelimiter"],
  ["convert_header_row", "convertHeaderRow"],
  ["convert_infer_types", "convertInferTypes"],
  ["convert_json_indent", "convertJsonIndent"],
  ["reader_mode", "readerMode"],
  ["reader_max_chars", "readerMaxChars"],
  ["reader_include_links", "readerIncludeLinks"],
  ["reader_include_image_links", "readerIncludeImageLinks"],
  ["reader_user_agent", "readerUserAgent"],
  ["reader_user_agent_preset", "readerUserAgentPreset"],
  ["ffmpeg_binary", "ffmpegBinary"],
  ["ffprobe_binary", "ffprobeBinary"],
  ["ffmpeg_timeout_ms", "ffmpegTimeoutMs"],
  ["ffmpeg_overwrite", "ffmpegOverwrite"],
  ["ffmpeg_extra_args", "ffmpegExtraArgs"],
];

async function updateSettings(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const overrides: Record<string, unknown> = {};
  for (const [param, field] of SETTING_FIELDS) {
    if (params[param] !== undefined) overrides[field] = params[param];
  }
  const next = normalizeToolboxConfig({ ...cfg, ...overrides });
  await saveToolboxConfig(deps(), next);
  return { success: true, results: "Toolbox settings saved.", ...next };
}

exports.calculator = (params: Record<string, unknown>) => wrap(calculatorTool, params);
exports.statistics = (params: Record<string, unknown>) => wrap(statisticsTool, params);
exports.unit_convert = (params: Record<string, unknown>) => wrap(unitConvertTool, params);
exports.unit_list = () => wrap(unitListTool, undefined as never);
exports.hex_dump = (params: Record<string, unknown>) => wrap(hexDumpTool, params);
exports.hex_search = (params: Record<string, unknown>) => wrap(hexSearchTool, params);
exports.hex_patch = (params: Record<string, unknown>) => wrap(hexPatchTool, params);
exports.file_convert = (params: Record<string, unknown>) => wrap(fileConvertTool, params);
exports.reader_fetch = (params: Record<string, unknown>) => wrap(readerFetchTool, params);
exports.ffmpeg_run = (params: Record<string, unknown>) => wrap(ffmpegRunTool, params);
exports.ffmpeg_probe = (params: Record<string, unknown>) => wrap(ffmpegProbeTool, params);
exports.get_toolbox_settings = () => wrap(getSettings, undefined as never);
exports.update_toolbox_settings = (params: Record<string, unknown>) => wrap(updateSettings, params);
