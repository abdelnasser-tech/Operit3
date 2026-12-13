import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import { md5Hex, sha256Hex } from "../src/hash.js";
import {
  base64Decode,
  base64Encode,
  colorConvert,
  cronExplain,
  hashText,
  hashTextBoth,
  jsonFormat,
  jsonValidate,
  jwtDecode,
  parseUrl,
  regexTest,
  timestampConvert,
  urlDecode,
  urlEncode,
  uuidGenerate,
  uuidValidate,
} from "../src/dev_toolkit.js";
import { defaultDevToolkitConfig, normalizeDevToolkitConfig } from "../src/config.js";

test("sha256 and md5 match node:crypto on ASCII, empty, and unicode input", () => {
  for (const text of ["", "hello", "The quick brown fox jumps over the lazy dog", "héllo wörld ✓", "a".repeat(1000)]) {
    assert.equal(sha256Hex(text), crypto.createHash("sha256").update(text, "utf8").digest("hex"));
    assert.equal(md5Hex(text), crypto.createHash("md5").update(text, "utf8").digest("hex"));
  }
  assert.equal(sha256Hex("hello"), "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  assert.equal(md5Hex("hello"), "5d41402abc4b2a76b9719d911017c592");
  assert.deepEqual(hashTextBoth("hello"), {
    sha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    md5: "5d41402abc4b2a76b9719d911017c592",
  });
  assert.equal(hashText("hello", "sha256"), sha256Hex("hello"));
  assert.equal(hashText("hello", "md5"), md5Hex("hello"));
});

test("json format pretty-prints, minifies, sorts keys, and validate reports line and column", () => {
  assert.equal(jsonFormat('{"b":1,"a":{"d":4,"c":3}}', { indent: 2 }).formatted, '{\n  "b": 1,\n  "a": {\n    "d": 4,\n    "c": 3\n  }\n}');
  assert.equal(jsonFormat('{"b":1,"a":2}', { sortKeys: true }).formatted, '{\n  "a": 2,\n  "b": 1\n}');
  assert.equal(jsonFormat('{ "a": 1 }', { minify: true }).formatted, '{"a":1}');
  assert.equal(jsonFormat('[1,2]', { indent: 4 }).formatted, '[\n    1,\n    2\n]');
  assert.throws(() => jsonFormat("{nope", {}), /Unexpected token|Expected property/);
  assert.deepEqual(jsonValidate('{"a":1}'), { valid: true });
  const bad = jsonValidate('{\n  "a": 1,\n  "b": \n}');
  assert.equal(bad.valid, false);
  assert.ok(bad.error);
  assert.equal(bad.line, 4);
  assert.ok(typeof bad.column === "number" && bad.column >= 1);
  assert.equal(jsonValidate('{"a": }').line, 1);
  assert.equal(jsonValidate('[1, 2,]').line, 1);
  assert.equal(jsonValidate('{"a": "unterminated}').line, 1);
  assert.equal(jsonValidate('').valid, false);
});

test("base64 round-trips ASCII and unicode, url-safe variant, and rejects garbage", () => {
  assert.equal(base64Encode("hello"), "aGVsbG8=");
  assert.equal(base64Encode("hello", true), "aGVsbG8");
  assert.equal(base64Decode("aGVsbG8="), "hello");
  assert.equal(base64Decode("aGVsbG8", true), "hello");
  for (const text of ["", "f", "fo", "foo", "héllo ✓", "✓".repeat(50)]) {
    assert.equal(base64Decode(base64Encode(text)), text);
    assert.equal(base64Decode(base64Encode(text, true), true), text);
    assert.equal(base64Encode(text), Buffer.from(text, "utf8").toString("base64"));
  }
  assert.throws(() => base64Decode("!!!"), /Invalid Base64/);
  assert.throws(() => base64Decode("a"), /Invalid Base64/);
});

test("uuid v4 and v7 have the right shape, version, and variant; v7 orders by time", () => {
  const fixed = (n: number) => (count: number): number[] => Array.from({ length: count }, (_, i) => (n + i) % 256);
  const v4 = uuidGenerate("v4", fixed(0));
  assert.match(v4, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(uuidValidate(v4), { valid: true, version: 4 });
  const early = uuidGenerate("v7", fixed(1), 1000);
  const late = uuidGenerate("v7", fixed(1), 2000);
  assert.match(early, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(early < late, "v7 sorts by timestamp");
  assert.deepEqual(uuidValidate(early), { valid: true, version: 7 });
  assert.deepEqual(uuidValidate("not-a-uuid"), { valid: false });
  const random = uuidGenerate("v4");
  assert.notEqual(random, uuidGenerate("v4"));
});

test("url encode/decode round-trips and parse splits scheme, host, port, path, query, fragment", () => {
  assert.equal(urlEncode("hello world & friends", true), "hello%20world%20%26%20friends");
  assert.equal(urlDecode("hello%20world%20%26%20friends"), "hello world & friends");
  assert.equal(urlEncode("https://example.com/a b", false), "https://example.com/a%20b");
  const parsed = parseUrl("https://example.com:8443/a/b?x=1&x=2&y=hello%20world#sec");
  assert.equal(parsed.scheme, "https");
  assert.equal(parsed.host, "example.com");
  assert.equal(parsed.port, "8443");
  assert.equal(parsed.path, "/a/b");
  assert.deepEqual(parsed.query, { x: ["1", "2"], y: "hello world" });
  assert.equal(parsed.fragment, "sec");
  assert.deepEqual(parseUrl("/just/a/path"), { path: "/just/a/path", query: {} });
});

test("regex test finds matches with indices and groups, and rejects bad patterns", () => {
  const result = regexTest("(\\d+)-(\\w+)", "g", "a 12-xy b 34-zz");
  assert.equal(result.count, 2);
  assert.equal(result.matches[0].match, "12-xy");
  assert.equal(result.matches[0].index, 2);
  assert.deepEqual(result.matches[0].groups, ["12", "xy"]);
  assert.equal(result.truncated, false);
  assert.equal(regexTest("z+", "g", "abc").count, 0);
  assert.equal(regexTest("HELLO", "i", "say hello").count, 1);
  assert.throws(() => regexTest("(", "g", "x"), /Invalid regex/);
  assert.throws(() => regexTest("a", "z", "x"), /Invalid regex flags/);
  const many = regexTest("a", "g", "a".repeat(150));
  assert.equal(many.count, 100);
  assert.equal(many.truncated, true);
});

test("cron explain covers fields, ranges, steps, names, seconds, and macros", () => {
  const daily = cronExplain("30 9 * * MON-FRI");
  assert.equal(daily.fields.minute, "30");
  assert.equal(daily.fields.hour, "9");
  assert.equal(daily.fields.dayOfWeek, "Monday through Friday");
  assert.equal(daily.hasSeconds, false);
  assert.match(daily.summary, /Runs at minute 30, hour 9/);
  const stepped = cronExplain("*/15 0-5 * * *");
  assert.equal(stepped.fields.minute, "every 15 minutes");
  assert.equal(stepped.fields.hour, "0 through 5");
  const monthly = cronExplain("0 0 1 JAN,JUN *");
  assert.equal(monthly.fields.month, "January, June");
  assert.equal(cronExplain("@daily").expression, "0 0 * * *");
  assert.equal(cronExplain("@hourly").expression, "0 * * * *");
  const withSeconds = cronExplain("5 30 9 * * *");
  assert.equal(withSeconds.hasSeconds, true);
  assert.match(withSeconds.summary, /at second 5/);
  assert.throws(() => cronExplain("61 * * * *"), /minute out of range/);
  assert.throws(() => cronExplain("* * * *"), /5 fields/);
  assert.throws(() => cronExplain("0 0 * * FOO"), /Invalid day of week/);
});

test("timestamp convert handles seconds/ms/us/ns, ISO input, and relative time", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const fromSeconds = timestampConvert("1796913600", "auto", now);
  assert.equal(fromSeconds.epochMs, 1796913600000);
  assert.equal(fromSeconds.iso, "2026-12-10T14:40:00.000Z");
  assert.equal(timestampConvert("1796913600000", "auto", now).epochMs, 1796913600000);
  assert.equal(timestampConvert("1796913600000000", "auto", now).epochMs, 1796913600000);
  assert.equal(timestampConvert("1796913600000000000", "auto", now).epochMs, 1796913600000);
  assert.equal(timestampConvert("2026-12-10T12:00:00Z", "auto", now).epochMs, now);
  assert.equal(timestampConvert("1796913600", "s", now).relative, "2 hours from now");
  assert.equal(timestampConvert("1796817600", "s", now).relative, "1 day ago");
  assert.equal(timestampConvert(String(now), "ms", now).relative, "now");
  assert.throws(() => timestampConvert("not a date", "auto", now), /Cannot parse/);
  assert.throws(() => timestampConvert("", "auto", now), /empty/);
});

test("jwt decode returns claims and expiry, and never claims verification", () => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: "123", name: "Test", iat: 1796913600, exp: 1796917200 })).toString("base64url");
  const decoded = jwtDecode(`${header}.${payload}.sig`, Date.parse("2026-12-10T12:00:00Z"));
  assert.equal(decoded.header.alg, "HS256");
  assert.equal(decoded.payload.sub, "123");
  assert.equal(decoded.payload.name, "Test");
  assert.equal(decoded.expiresAt, "2026-12-10T15:40:00.000Z");
  assert.equal(decoded.issuedAt, "2026-12-10T14:40:00.000Z");
  assert.equal(decoded.expired, false);
  assert.equal(decoded.signatureVerified, false);
  assert.equal(decoded.signaturePresent, true);
  const expired = jwtDecode(`${header}.${payload}.`, Date.parse("2027-01-01T00:00:00Z"));
  assert.equal(expired.expired, true);
  assert.equal(expired.signaturePresent, false);
  assert.throws(() => jwtDecode("only.two"), /three dot-separated/);
  assert.throws(() => jwtDecode("a.b.c"), /not valid base64url JSON/);
});

test("color convert agrees across hex, rgb, and hsl for known colors", () => {
  const red = colorConvert("#ff0000");
  assert.deepEqual(red.rgb, { r: 255, g: 0, b: 0 });
  assert.equal(red.rgbString, "rgb(255, 0, 0)");
  assert.deepEqual(red.hsl, { h: 0, s: 100, l: 50 });
  assert.deepEqual(red.hsv, { h: 0, s: 100, v: 100 });
  assert.equal(red.hex, "#ff0000");
  assert.equal(red.luminance, 0.2126);
  const white = colorConvert("#fff");
  assert.equal(white.hex, "#ffffff");
  assert.equal(white.contrastOnBlack, 21);
  assert.equal(white.contrastOnWhite, 1);
  const fromRgb = colorConvert("rgb(0, 128, 0)");
  assert.equal(fromRgb.hex, "#008000");
  const fromHsl = colorConvert("hsl(120, 100%, 25%)");
  assert.equal(fromHsl.hex, "#008000");
  assert.deepEqual(colorConvert("hsl(0, 0%, 0%)").rgb, { r: 0, g: 0, b: 0 });
  assert.throws(() => colorConvert("not a color"), /Unsupported color/);
  assert.throws(() => colorConvert("rgb(300, 0, 0)"), /RGB values must be 0-255/);
});

test("dev toolkit config defaults and normalization clamp invalid values", () => {
  const defaults = defaultDevToolkitConfig();
  assert.equal(defaults.defaultHashAlgorithm, "sha256");
  assert.equal(defaults.defaultUuidVersion, "v4");
  assert.equal(defaults.jsonIndent, 2);
  assert.equal(defaults.timestampDefaultUnit, "auto");
  assert.equal(defaults.base64UrlSafe, false);
  assert.equal(defaults.colorDefaultFormat, "hex");
  const normalized = normalizeDevToolkitConfig({
    defaultHashAlgorithm: "md5", defaultUuidVersion: "v7", jsonIndent: 99,
    jsonSortKeys: true, timestampDefaultUnit: "ns", base64UrlSafe: true, colorDefaultFormat: "rgb",
  });
  assert.equal(normalized.jsonIndent, 10);
  assert.equal(normalized.defaultHashAlgorithm, "md5");
  assert.equal(normalized.timestampDefaultUnit, "ns");
  assert.deepEqual(normalizeDevToolkitConfig({ defaultHashAlgorithm: "sha1", jsonIndent: -1 }), { ...defaults, jsonIndent: 0 });
  assert.deepEqual(normalizeDevToolkitConfig(null), defaults);
  assert.deepEqual(normalizeDevToolkitConfig("junk"), defaults);
});
