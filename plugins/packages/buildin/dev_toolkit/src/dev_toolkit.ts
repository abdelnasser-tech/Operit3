/**
 * Developer toolkit (DevToys / IT-Tools style): pure computation, no network.
 *
 * Every function here is a real implementation, not a stub: JSON is parsed,
 * hashes are computed by the pure-TS implementations in hash.ts, cron is
 * parsed field by field, JWT segments are base64url-decoded, colors are
 * converted between hex / RGB / HSL / HSV. Tool wrappers in
 * packages/dev_toolkit_tools.ts only validate parameters and call these.
 */

import { md5Hex, sha256Hex } from "./hash";

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

export const MAX_TEXT_CHARS = Number.MAX_SAFE_INTEGER;

export function requireText(value: unknown, name: string): string {
  if (typeof value !== "string") throw new Error(`${name} must be a string`);
  if (value.length > MAX_TEXT_CHARS) throw new Error(`${name} is over ${MAX_TEXT_CHARS} characters`);
  return value;
}

function utf8Encode(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
        bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      } else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return bytes;
}

function utf8Decode(bytes: number[]): string {
  let out = "";
  for (let i = 0; i < bytes.length;) {
    const b0 = bytes[i];
    if (b0 < 0x80) { out += String.fromCharCode(b0); i++; }
    else if ((b0 & 0xe0) === 0xc0) {
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (bytes[i + 1] & 0x3f)); i += 2;
    } else if ((b0 & 0xf0) === 0xe0) {
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f)); i += 3;
    } else {
      const cp = ((b0 & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      const v = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff)); i += 4;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 1. JSON format / validate                                           */
/* ------------------------------------------------------------------ */

export interface JsonFormatOptions {
  indent?: number;
  sortKeys?: boolean;
  minify?: boolean;
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortDeep((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function jsonFormat(text: string, options: JsonFormatOptions = {}): { formatted: string; valid: true } {
  const parsed: unknown = JSON.parse(text);
  const value = options.sortKeys ? sortDeep(parsed) : parsed;
  if (options.minify) return { formatted: JSON.stringify(value), valid: true };
  const indent = options.indent === undefined ? 2 : Math.max(0, Math.min(8, Math.floor(options.indent)));
  return { formatted: JSON.stringify(value, null, indent), valid: true };
}

export function jsonValidate(text: string): { valid: boolean; error?: string; line?: number; column?: number } {
  try {
    JSON.parse(text);
    return { valid: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const at = /position (\d+)/.exec(message);
    let pos: number | undefined;
    if (at) {
      pos = parseInt(at[1], 10);
    } else {
      // Node 24+ JSON errors carry no position; locate it with a strict
      // recursive-descent parse that reports the first failing index.
      pos = findJsonErrorIndex(text);
    }
    let line: number | undefined;
    let column: number | undefined;
    if (pos !== undefined) {
      const before = text.slice(0, pos);
      line = before.split("\n").length;
      column = pos - before.lastIndexOf("\n");
    }
    return { valid: false, error: message, line, column };
  }
}

/**
 * Strict JSON parser that discards values and returns the index of the
 * first syntax error (or undefined when the text is somehow valid).
 * Used only to locate errors; JSON.parse remains the authority on validity.
 */
export function findJsonErrorIndex(text: string): number | undefined {
  let i = 0;
  const n = text.length;
  function skipWs(): void {
    while (i < n && (text[i] === " " || text[i] === "\t" || text[i] === "\n" || text[i] === "\r")) i++;
  }
  function fail(): number {
    return i;
  }
  function parseString(): number | undefined {
    if (text[i] !== '"') return fail();
    i++;
    while (i < n) {
      const c = text[i];
      if (c === '"') { i++; return undefined; }
      if (c === "\\") {
        i++;
        if (i >= n) return fail();
        const e = text[i];
        if (e === "u") {
          for (let k = 0; k < 4; k++) {
            i++;
            if (i >= n || !/[0-9a-fA-F]/.test(text[i])) return fail();
          }
          i++;
        } else if ('"\\/bfnrt'.includes(e)) {
          i++;
        } else {
          return fail();
        }
        continue;
      }
      if (c < " ") return fail();
      i++;
    }
    return fail();
  }
  function parseNumber(): number | undefined {
    const start = i;
    if (text[i] === "-") i++;
    if (text[i] === "0") i++;
    else if (/[1-9]/.test(text[i] ?? "")) { while (/[0-9]/.test(text[i] ?? "")) i++; }
    else return fail();
    if (text[i] === ".") {
      i++;
      if (!/[0-9]/.test(text[i] ?? "")) return fail();
      while (/[0-9]/.test(text[i] ?? "")) i++;
    }
    if (text[i] === "e" || text[i] === "E") {
      i++;
      if (text[i] === "+" || text[i] === "-") i++;
      if (!/[0-9]/.test(text[i] ?? "")) return fail();
      while (/[0-9]/.test(text[i] ?? "")) i++;
    }
    return i === start ? fail() : undefined;
  }
  function parseLiteral(word: string): number | undefined {
    if (text.slice(i, i + word.length) !== word) return fail();
    i += word.length;
    return undefined;
  }
  function parseValue(): number | undefined {
    skipWs();
    if (i >= n) return fail();
    const c = text[i];
    if (c === '"') return parseString();
    if (c === "{") return parseObject();
    if (c === "[") return parseArray();
    if (c === "-" || /[0-9]/.test(c)) return parseNumber();
    if (c === "t") return parseLiteral("true");
    if (c === "f") return parseLiteral("false");
    if (c === "n") return parseLiteral("null");
    return fail();
  }
  function parseObject(): number | undefined {
    i++; // {
    skipWs();
    if (text[i] === "}") { i++; return undefined; }
    for (;;) {
      skipWs();
      const keyErr = parseString();
      if (keyErr !== undefined) return keyErr;
      skipWs();
      if (text[i] !== ":") return fail();
      i++;
      const valErr = parseValue();
      if (valErr !== undefined) return valErr;
      skipWs();
      if (text[i] === ",") { i++; continue; }
      if (text[i] === "}") { i++; return undefined; }
      return fail();
    }
  }
  function parseArray(): number | undefined {
    i++; // [
    skipWs();
    if (text[i] === "]") { i++; return undefined; }
    for (;;) {
      const valErr = parseValue();
      if (valErr !== undefined) return valErr;
      skipWs();
      if (text[i] === ",") { i++; continue; }
      if (text[i] === "]") { i++; return undefined; }
      return fail();
    }
  }
  const err = parseValue();
  if (err !== undefined) return err;
  skipWs();
  if (i !== n) return i;
  return undefined;
}

/* ------------------------------------------------------------------ */
/* 2. Base64 encode / decode                                           */
/* ------------------------------------------------------------------ */

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function base64Encode(text: string, urlSafe = false): string {
  const bytes = utf8Encode(text);
  const alphabet = urlSafe ? B64_URL : B64;
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += alphabet[b0 >> 2];
    out += alphabet[((b0 & 0x03) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? alphabet[((b1 & 0x0f) << 2) | (b2 >> 6)] : "=";
    out += i + 2 < bytes.length ? alphabet[b2 & 0x3f] : "=";
  }
  if (urlSafe) out = out.replace(/=+$/, "");
  return out;
}

export function base64Decode(encoded: string, urlSafe = false): string {
  const clean = encoded.replace(/\s+/g, "");
  if (clean.length === 0) return "";
  const alphabet = urlSafe ? B64_URL : B64;
  const lookup = new Map<string, number>();
  for (let i = 0; i < alphabet.length; i++) lookup.set(alphabet[i], i);
  const normalized = urlSafe ? clean : clean.replace(/-/g, "+").replace(/_/g, "/");
  if (/[^A-Za-z0-9+/=]/.test(normalized)) throw new Error("Invalid Base64: illegal characters");
  if (normalized.length % 4 === 1) throw new Error("Invalid Base64: bad length");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const bytes: number[] = [];
  for (let i = 0; i < padded.length; i += 4) {
    const c0 = lookup.get(padded[i]);
    const c1 = lookup.get(padded[i + 1]);
    const c2 = padded[i + 2] === "=" ? 0 : lookup.get(padded[i + 2]);
    const c3 = padded[i + 3] === "=" ? 0 : lookup.get(padded[i + 3]);
    if (c0 === undefined || c1 === undefined || c2 === undefined || c3 === undefined) {
      throw new Error("Invalid Base64: illegal characters");
    }
    bytes.push((c0 << 2) | (c1 >> 4));
    if (padded[i + 2] !== "=") bytes.push(((c1 & 0x0f) << 4) | (c2 >> 2));
    if (padded[i + 3] !== "=") bytes.push(((c2 & 0x03) << 6) | c3);
  }
  return utf8Decode(bytes);
}

export function base64UrlDecodeSegment(segment: string): string {
  return base64Decode(segment, true);
}

/* ------------------------------------------------------------------ */
/* 3. UUID generate                                                    */
/* ------------------------------------------------------------------ */

export type UuidVersion = "v4" | "v7";

export function defaultRandomBytes(count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(Math.floor(Math.random() * 256));
  return out;
}

export function uuidGenerate(version: UuidVersion, randomBytes: (count: number) => number[] = defaultRandomBytes, nowMs: number = Date.now()): string {
  const hex = (b: number): string => ("0" + b.toString(16)).slice(-2);
  if (version === "v7") {
    const rand = randomBytes(10);
    const ms = Math.floor(nowMs);
    const timeHex = ("000000000000" + ms.toString(16)).slice(-12);
    const bytes = [
      parseInt(timeHex.slice(0, 2), 16), parseInt(timeHex.slice(2, 4), 16),
      parseInt(timeHex.slice(4, 6), 16), parseInt(timeHex.slice(6, 8), 16),
      parseInt(timeHex.slice(8, 10), 16), parseInt(timeHex.slice(10, 12), 16),
      0x70 | (rand[0] & 0x0f), rand[1],
      0x80 | (rand[2] & 0x3f), rand[3], rand[4], rand[5], rand[6], rand[7], rand[8], rand[9],
    ];
    return [0, 1, 2, 3].map((i) => hex(bytes[i])).join("") + "-" +
      [4, 5].map((i) => hex(bytes[i])).join("") + "-" +
      [6, 7].map((i) => hex(bytes[i])).join("") + "-" +
      [8, 9].map((i) => hex(bytes[i])).join("") + "-" +
      [10, 11, 12, 13, 14, 15].map((i) => hex(bytes[i])).join("");
  }
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  return [0, 1, 2, 3].map((i) => hex(b[i])).join("") + "-" +
    [4, 5].map((i) => hex(b[i])).join("") + "-" +
    [6, 7].map((i) => hex(b[i])).join("") + "-" +
    [8, 9].map((i) => hex(b[i])).join("") + "-" +
    [10, 11, 12, 13, 14, 15].map((i) => hex(b[i])).join("");
}

export function uuidValidate(value: string): { valid: boolean; version?: number } {
  const m = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/i.exec(value.trim());
  if (!m) return { valid: false };
  return { valid: true, version: parseInt(m[3][0], 16) };
}

/* ------------------------------------------------------------------ */
/* 4. URL encode / decode / parse                                      */
/* ------------------------------------------------------------------ */

export function urlEncode(text: string, component: boolean): string {
  return component ? encodeURIComponent(text) : encodeURI(text);
}

export function urlDecode(text: string): string {
  return decodeURIComponent(text);
}

export interface ParsedUrl {
  scheme?: string;
  host?: string;
  port?: string;
  path: string;
  query: Record<string, string | string[]>;
  fragment?: string;
}

export function parseUrl(text: string): ParsedUrl {
  const input = text.trim();
  const result: ParsedUrl = { path: "", query: {} };
  let rest = input;
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//.exec(rest);
  if (schemeMatch) {
    result.scheme = schemeMatch[1].toLowerCase();
    rest = rest.slice(schemeMatch[0].length);
    const slash = rest.indexOf("/");
    const authority = slash === -1 ? rest : rest.slice(0, slash);
    rest = slash === -1 ? "" : rest.slice(slash);
    const at = authority.lastIndexOf("@");
    const hostPort = at === -1 ? authority : authority.slice(at + 1);
    const colon = hostPort.lastIndexOf(":");
    if (colon !== -1 && /^\d+$/.test(hostPort.slice(colon + 1))) {
      result.host = hostPort.slice(0, colon);
      result.port = hostPort.slice(colon + 1);
    } else {
      result.host = hostPort;
    }
  }
  const hash = rest.indexOf("#");
  if (hash !== -1) {
    result.fragment = rest.slice(hash + 1);
    rest = rest.slice(0, hash);
  }
  const q = rest.indexOf("?");
  let path = rest;
  let queryString = "";
  if (q !== -1) {
    path = rest.slice(0, q);
    queryString = rest.slice(q + 1);
  }
  result.path = path;
  if (queryString) {
    for (const pair of queryString.split("&")) {
      if (!pair) continue;
      const eq = pair.indexOf("=");
      const key = decodeURIComponent(eq === -1 ? pair : pair.slice(0, eq));
      const value = eq === -1 ? "" : decodeURIComponent(pair.slice(eq + 1));
      const existing = result.query[key];
      if (existing === undefined) result.query[key] = value;
      else if (Array.isArray(existing)) existing.push(value);
      else result.query[key] = [existing, value];
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* 5. Hash                                                             */
/* ------------------------------------------------------------------ */

export type HashAlgorithm = "sha256" | "md5";

export function hashText(text: string, algorithm: HashAlgorithm): string {
  return algorithm === "sha256" ? sha256Hex(text) : md5Hex(text);
}

export function hashTextBoth(text: string): { sha256: string; md5: string } {
  return { sha256: sha256Hex(text), md5: md5Hex(text) };
}

/* ------------------------------------------------------------------ */
/* 6. Regex test                                                       */
/* ------------------------------------------------------------------ */

export interface RegexMatch {
  match: string;
  index: number;
  groups: (string | undefined)[];
}

export function regexTest(pattern: string, flags: string, text: string): { matches: RegexMatch[]; count: number; truncated: boolean } {
  if (!/^[gimsuy]*$/.test(flags)) throw new Error("Invalid regex flags: only g, i, m, s, u, y are allowed");
  let re: RegExp;
  try {
    re = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
  } catch (error) {
    throw new Error(`Invalid regex: ${error instanceof Error ? error.message : String(error)}`);
  }
  const matches: RegexMatch[] = [];
  let truncated = false;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    matches.push({ match: m[0], index: m.index, groups: Array.from(m).slice(1) });
    if (matches.length >= 100) { truncated = true; break; }
    if (m[0] === "") re.lastIndex++;
  }
  return { matches, count: matches.length, truncated };
}

/* ------------------------------------------------------------------ */
/* 7. Cron explain                                                     */
/* ------------------------------------------------------------------ */

const CRON_MACROS: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_ABBR: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DOW_ABBR: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

interface CronFieldSpec {
  name: string;
  min: number;
  max: number;
  names?: Record<string, number>;
  display?: (value: number) => string;
}

const CRON_FIELDS: CronFieldSpec[] = [
  { name: "minute", min: 0, max: 59 },
  { name: "hour", min: 0, max: 23 },
  { name: "day of month", min: 1, max: 31 },
  { name: "month", min: 1, max: 12, names: MONTH_ABBR, display: (v) => MONTH_NAMES[v - 1] },
  { name: "day of week", min: 0, max: 7, names: DOW_ABBR, display: (v) => DOW_NAMES[v === 7 ? 0 : v] },
];

function explainCronField(field: string, spec: CronFieldSpec): string {
  const resolve = (token: string): number => {
    const lower = token.toLowerCase();
    if (spec.names && lower in spec.names) return spec.names[lower];
    const n = parseInt(token, 10);
    if (Number.isNaN(n)) throw new Error(`Invalid ${spec.name} value: ${token}`);
    return n;
  };
  const show = (v: number): string => (spec.display ? spec.display(v) : String(v));
  if (field === "*") return `every ${spec.name}`;
  const parts = field.split(",");
  const phrases: string[] = [];
  for (const part of parts) {
    const stepSplit = part.split("/");
    const base = stepSplit[0];
    const step = stepSplit.length > 1 ? parseInt(stepSplit[1], 10) : undefined;
    if (step !== undefined && (Number.isNaN(step) || step < 1)) throw new Error(`Invalid step in ${spec.name}: ${part}`);
    if (base === "*") {
      phrases.push(step ? `every ${step} ${spec.name}s` : `every ${spec.name}`);
      continue;
    }
    if (base.includes("-")) {
      const [a, b] = base.split("-");
      const lo = resolve(a);
      const hi = resolve(b);
      if (lo < spec.min || hi > spec.max || lo > hi) throw new Error(`Invalid ${spec.name} range: ${part}`);
      phrases.push(step ? `every ${step} ${spec.name}s from ${show(lo)} through ${show(hi)}` : `${show(lo)} through ${show(hi)}`);
      continue;
    }
    const v = resolve(base);
    if (v < spec.min || v > spec.max) throw new Error(`${spec.name} out of range (${spec.min}-${spec.max}): ${v}`);
    phrases.push(step ? `every ${step} ${spec.name}s starting at ${show(v)}` : show(v));
  }
  return phrases.join(", ");
}

export interface CronExplanation {
  expression: string;
  fields: { minute: string; hour: string; dayOfMonth: string; month: string; dayOfWeek: string };
  summary: string;
  hasSeconds: boolean;
}

export function cronExplain(expression: string): CronExplanation {
  let expr = expression.trim();
  const lower = expr.toLowerCase();
  if (lower in CRON_MACROS) expr = CRON_MACROS[lower];
  const fields = expr.split(/\s+/);
  let hasSeconds = false;
  let core = fields;
  if (fields.length === 6) {
    hasSeconds = true;
    const sec = parseInt(fields[0], 10);
    if (Number.isNaN(sec) || sec < 0 || sec > 59) throw new Error(`Invalid seconds value: ${fields[0]}`);
    core = fields.slice(1);
  }
  if (core.length !== 5) throw new Error("Cron expression must have 5 fields (minute hour day-of-month month day-of-week), optionally with a leading seconds field, or be a macro like @daily");
  const [minute, hour, dom, month, dow] = core.map((f, i) => explainCronField(f, CRON_FIELDS[i]));
  const summary = `Runs at minute ${minute}, hour ${hour}, on day-of-month ${dom}, in month ${month}, on day-of-week ${dow}` +
    (hasSeconds ? `, at second ${fields[0]}` : "") + ".";
  return {
    expression: expr,
    fields: { minute, hour, dayOfMonth: dom, month, dayOfWeek: dow },
    summary,
    hasSeconds,
  };
}

/* ------------------------------------------------------------------ */
/* 8. Timestamp convert                                                */
/* ------------------------------------------------------------------ */

export type TimestampUnit = "auto" | "s" | "ms" | "us" | "ns";

export interface TimestampResult {
  epochMs: number;
  iso: string;
  utc: string;
  local: string;
  date: string;
  time: string;
  relative: string;
  dayOfWeek: string;
}

function relativeDescription(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  const abs = Math.abs(diff);
  const direction = diff < 0 ? "ago" : "from now";
  const units: [string, number][] = [["day", 86400000], ["hour", 3600000], ["minute", 60000], ["second", 1000]];
  for (const [name, size] of units) {
    if (abs >= size) {
      const n = Math.floor(abs / size);
      return `${n} ${name}${n === 1 ? "" : "s"} ${direction}`;
    }
  }
  return "now";
}

export function timestampConvert(input: string, unit: TimestampUnit = "auto", nowMs: number = Date.now()): TimestampResult {
  const raw = input.trim();
  if (!raw) throw new Error("Timestamp input is empty");
  let epochMs: number;
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    const num = parseFloat(raw);
    let u = unit;
    if (u === "auto") {
      const digits = raw.replace(/^-/, "").split(".")[0].length;
      u = digits <= 10 ? "s" : digits <= 13 ? "ms" : digits <= 16 ? "us" : "ns";
    }
    epochMs = u === "s" ? num * 1000 : u === "ms" ? num : u === "us" ? num / 1000 : num / 1000000;
  } else {
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) throw new Error(`Cannot parse as a timestamp or date: ${raw}`);
    epochMs = parsed;
  }
  if (!Number.isFinite(epochMs)) throw new Error("Timestamp is out of range");
  const date = new Date(epochMs);
  if (Number.isNaN(date.getTime())) throw new Error("Timestamp is out of range");
  const pad = (n: number): string => String(n).padStart(2, "0");
  return {
    epochMs: Math.round(epochMs),
    iso: date.toISOString(),
    utc: date.toUTCString(),
    local: date.toLocaleString(),
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
    relative: relativeDescription(epochMs, nowMs),
    dayOfWeek: date.toLocaleDateString(undefined, { weekday: "long" }),
  };
}

/* ------------------------------------------------------------------ */
/* 9. JWT decode (no signature verification)                           */
/* ------------------------------------------------------------------ */

export interface JwtDecoded {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signaturePresent: boolean;
  expiresAt?: string;
  issuedAt?: string;
  expired: boolean;
  signatureVerified: false;
}

export function jwtDecode(token: string, nowMs: number = Date.now()): JwtDecoded {
  const parts = token.trim().split(".");
  if (parts.length !== 3) throw new Error("JWT must have three dot-separated parts (header.payload.signature)");
  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(base64UrlDecodeSegment(parts[0]));
    payload = JSON.parse(base64UrlDecodeSegment(parts[1]));
  } catch {
    throw new Error("JWT header or payload is not valid base64url JSON");
  }
  if (header === null || typeof header !== "object" || Array.isArray(header)) throw new Error("JWT header is not a JSON object");
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) throw new Error("JWT payload is not a JSON object");
  const p = payload as Record<string, unknown>;
  const exp = typeof p.exp === "number" ? p.exp : undefined;
  const iat = typeof p.iat === "number" ? p.iat : undefined;
  return {
    header: header as Record<string, unknown>,
    payload: p,
    signaturePresent: parts[2].length > 0,
    expiresAt: exp !== undefined ? new Date(exp * 1000).toISOString() : undefined,
    issuedAt: iat !== undefined ? new Date(iat * 1000).toISOString() : undefined,
    expired: exp !== undefined ? exp * 1000 < nowMs : false,
    signatureVerified: false,
  };
}

/* ------------------------------------------------------------------ */
/* 10. Color convert                                                   */
/* ------------------------------------------------------------------ */

export interface ColorResult {
  hex: string;
  rgb: { r: number; g: number; b: number };
  rgbString: string;
  hsl: { h: number; s: number; l: number };
  hslString: string;
  hsv: { h: number; s: number; v: number };
  luminance: number;
  contrastOnWhite: number;
  contrastOnBlack: number;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 1000) / 10 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return { h: Math.round(h * 10) / 10, s: Math.round(s * 1000) / 10, l: Math.round(l * 1000) / 10 };
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return { h: Math.round(h * 10) / 10, s: Math.round(s * 1000) / 10, v: Math.round(max * 1000) / 10 };
}

function relativeLuminance(r: number, g: number, b: number): number {
  const f = (c: number): number => {
    const n = c / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  };
  return Math.round((0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)) * 10000) / 10000;
}

function parseColor(input: string): { r: number; g: number; b: number } {
  const text = input.trim();
  const hex = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(text);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    if (h.length === 8) h = h.slice(0, 6);
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/.exec(text);
  if (rgb) {
    const r = parseInt(rgb[1], 10), g = parseInt(rgb[2], 10), b = parseInt(rgb[3], 10);
    if (r > 255 || g > 255 || b > 255) throw new Error("RGB values must be 0-255");
    return { r, g, b };
  }
  const hsl = /^hsla?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)%\s*,\s*(\d+(?:\.\d+)?)%(?:\s*,\s*[\d.]+)?\s*\)$/.exec(text);
  if (hsl) {
    const h = parseFloat(hsl[1]) % 360;
    const s = Math.min(100, parseFloat(hsl[2])) / 100;
    const l = Math.min(100, parseFloat(hsl[3])) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let rn = 0, gn = 0, bn = 0;
    if (h < 60) { rn = c; gn = x; }
    else if (h < 120) { rn = x; gn = c; }
    else if (h < 180) { gn = c; bn = x; }
    else if (h < 240) { gn = x; bn = c; }
    else if (h < 300) { rn = x; bn = c; }
    else { rn = c; bn = x; }
    return { r: Math.round((rn + m) * 255), g: Math.round((gn + m) * 255), b: Math.round((bn + m) * 255) };
  }
  throw new Error("Unsupported color: use #rgb, #rrggbb, rgb(r, g, b), or hsl(h, s%, l%)");
}

export function colorConvert(input: string): ColorResult {
  const { r, g, b } = parseColor(input);
  const hex = "#" + [r, g, b].map((v) => ("0" + v.toString(16)).slice(-2)).join("");
  const hsl = rgbToHsl(r, g, b);
  const hsv = rgbToHsv(r, g, b);
  const lum = relativeLuminance(r, g, b);
  const contrast = (other: number): number => {
    const hi = Math.max(lum, other), lo = Math.min(lum, other);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  };
  return {
    hex,
    rgb: { r, g, b },
    rgbString: `rgb(${r}, ${g}, ${b})`,
    hsl,
    hslString: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`,
    hsv,
    luminance: lum,
    contrastOnWhite: contrast(1),
    contrastOnBlack: contrast(0),
  };
}
