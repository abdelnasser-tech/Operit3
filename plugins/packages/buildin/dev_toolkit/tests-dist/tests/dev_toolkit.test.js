"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = __importDefault(require("node:crypto"));
const hash_js_1 = require("../src/hash.js");
const dev_toolkit_js_1 = require("../src/dev_toolkit.js");
const config_js_1 = require("../src/config.js");
(0, node_test_1.test)("sha256 and md5 match node:crypto on ASCII, empty, and unicode input", () => {
    for (const text of ["", "hello", "The quick brown fox jumps over the lazy dog", "héllo wörld ✓", "a".repeat(1000)]) {
        strict_1.default.equal((0, hash_js_1.sha256Hex)(text), node_crypto_1.default.createHash("sha256").update(text, "utf8").digest("hex"));
        strict_1.default.equal((0, hash_js_1.md5Hex)(text), node_crypto_1.default.createHash("md5").update(text, "utf8").digest("hex"));
    }
    strict_1.default.equal((0, hash_js_1.sha256Hex)("hello"), "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    strict_1.default.equal((0, hash_js_1.md5Hex)("hello"), "5d41402abc4b2a76b9719d911017c592");
    strict_1.default.deepEqual((0, dev_toolkit_js_1.hashTextBoth)("hello"), {
        sha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
        md5: "5d41402abc4b2a76b9719d911017c592",
    });
    strict_1.default.equal((0, dev_toolkit_js_1.hashText)("hello", "sha256"), (0, hash_js_1.sha256Hex)("hello"));
    strict_1.default.equal((0, dev_toolkit_js_1.hashText)("hello", "md5"), (0, hash_js_1.md5Hex)("hello"));
});
(0, node_test_1.test)("json format pretty-prints, minifies, sorts keys, and validate reports line and column", () => {
    strict_1.default.equal((0, dev_toolkit_js_1.jsonFormat)('{"b":1,"a":{"d":4,"c":3}}', { indent: 2 }).formatted, '{\n  "b": 1,\n  "a": {\n    "d": 4,\n    "c": 3\n  }\n}');
    strict_1.default.equal((0, dev_toolkit_js_1.jsonFormat)('{"b":1,"a":2}', { sortKeys: true }).formatted, '{\n  "a": 2,\n  "b": 1\n}');
    strict_1.default.equal((0, dev_toolkit_js_1.jsonFormat)('{ "a": 1 }', { minify: true }).formatted, '{"a":1}');
    strict_1.default.equal((0, dev_toolkit_js_1.jsonFormat)('[1,2]', { indent: 4 }).formatted, '[\n    1,\n    2\n]');
    strict_1.default.throws(() => (0, dev_toolkit_js_1.jsonFormat)("{nope", {}), /Unexpected token|Expected property/);
    strict_1.default.deepEqual((0, dev_toolkit_js_1.jsonValidate)('{"a":1}'), { valid: true });
    const bad = (0, dev_toolkit_js_1.jsonValidate)('{\n  "a": 1,\n  "b": \n}');
    strict_1.default.equal(bad.valid, false);
    strict_1.default.ok(bad.error);
    strict_1.default.equal(bad.line, 4);
    strict_1.default.ok(typeof bad.column === "number" && bad.column >= 1);
    strict_1.default.equal((0, dev_toolkit_js_1.jsonValidate)('{"a": }').line, 1);
    strict_1.default.equal((0, dev_toolkit_js_1.jsonValidate)('[1, 2,]').line, 1);
    strict_1.default.equal((0, dev_toolkit_js_1.jsonValidate)('{"a": "unterminated}').line, 1);
    strict_1.default.equal((0, dev_toolkit_js_1.jsonValidate)('').valid, false);
});
(0, node_test_1.test)("base64 round-trips ASCII and unicode, url-safe variant, and rejects garbage", () => {
    strict_1.default.equal((0, dev_toolkit_js_1.base64Encode)("hello"), "aGVsbG8=");
    strict_1.default.equal((0, dev_toolkit_js_1.base64Encode)("hello", true), "aGVsbG8");
    strict_1.default.equal((0, dev_toolkit_js_1.base64Decode)("aGVsbG8="), "hello");
    strict_1.default.equal((0, dev_toolkit_js_1.base64Decode)("aGVsbG8", true), "hello");
    for (const text of ["", "f", "fo", "foo", "héllo ✓", "✓".repeat(50)]) {
        strict_1.default.equal((0, dev_toolkit_js_1.base64Decode)((0, dev_toolkit_js_1.base64Encode)(text)), text);
        strict_1.default.equal((0, dev_toolkit_js_1.base64Decode)((0, dev_toolkit_js_1.base64Encode)(text, true), true), text);
        strict_1.default.equal((0, dev_toolkit_js_1.base64Encode)(text), Buffer.from(text, "utf8").toString("base64"));
    }
    strict_1.default.throws(() => (0, dev_toolkit_js_1.base64Decode)("!!!"), /Invalid Base64/);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.base64Decode)("a"), /Invalid Base64/);
});
(0, node_test_1.test)("uuid v4 and v7 have the right shape, version, and variant; v7 orders by time", () => {
    const fixed = (n) => (count) => Array.from({ length: count }, (_, i) => (n + i) % 256);
    const v4 = (0, dev_toolkit_js_1.uuidGenerate)("v4", fixed(0));
    strict_1.default.match(v4, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    strict_1.default.deepEqual((0, dev_toolkit_js_1.uuidValidate)(v4), { valid: true, version: 4 });
    const early = (0, dev_toolkit_js_1.uuidGenerate)("v7", fixed(1), 1000);
    const late = (0, dev_toolkit_js_1.uuidGenerate)("v7", fixed(1), 2000);
    strict_1.default.match(early, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    strict_1.default.ok(early < late, "v7 sorts by timestamp");
    strict_1.default.deepEqual((0, dev_toolkit_js_1.uuidValidate)(early), { valid: true, version: 7 });
    strict_1.default.deepEqual((0, dev_toolkit_js_1.uuidValidate)("not-a-uuid"), { valid: false });
    const random = (0, dev_toolkit_js_1.uuidGenerate)("v4");
    strict_1.default.notEqual(random, (0, dev_toolkit_js_1.uuidGenerate)("v4"));
});
(0, node_test_1.test)("url encode/decode round-trips and parse splits scheme, host, port, path, query, fragment", () => {
    strict_1.default.equal((0, dev_toolkit_js_1.urlEncode)("hello world & friends", true), "hello%20world%20%26%20friends");
    strict_1.default.equal((0, dev_toolkit_js_1.urlDecode)("hello%20world%20%26%20friends"), "hello world & friends");
    strict_1.default.equal((0, dev_toolkit_js_1.urlEncode)("https://example.com/a b", false), "https://example.com/a%20b");
    const parsed = (0, dev_toolkit_js_1.parseUrl)("https://example.com:8443/a/b?x=1&x=2&y=hello%20world#sec");
    strict_1.default.equal(parsed.scheme, "https");
    strict_1.default.equal(parsed.host, "example.com");
    strict_1.default.equal(parsed.port, "8443");
    strict_1.default.equal(parsed.path, "/a/b");
    strict_1.default.deepEqual(parsed.query, { x: ["1", "2"], y: "hello world" });
    strict_1.default.equal(parsed.fragment, "sec");
    strict_1.default.deepEqual((0, dev_toolkit_js_1.parseUrl)("/just/a/path"), { path: "/just/a/path", query: {} });
});
(0, node_test_1.test)("regex test finds matches with indices and groups, and rejects bad patterns", () => {
    const result = (0, dev_toolkit_js_1.regexTest)("(\\d+)-(\\w+)", "g", "a 12-xy b 34-zz");
    strict_1.default.equal(result.count, 2);
    strict_1.default.equal(result.matches[0].match, "12-xy");
    strict_1.default.equal(result.matches[0].index, 2);
    strict_1.default.deepEqual(result.matches[0].groups, ["12", "xy"]);
    strict_1.default.equal(result.truncated, false);
    strict_1.default.equal((0, dev_toolkit_js_1.regexTest)("z+", "g", "abc").count, 0);
    strict_1.default.equal((0, dev_toolkit_js_1.regexTest)("HELLO", "i", "say hello").count, 1);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.regexTest)("(", "g", "x"), /Invalid regex/);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.regexTest)("a", "z", "x"), /Invalid regex flags/);
    const many = (0, dev_toolkit_js_1.regexTest)("a", "g", "a".repeat(150));
    strict_1.default.equal(many.count, 100);
    strict_1.default.equal(many.truncated, true);
});
(0, node_test_1.test)("cron explain covers fields, ranges, steps, names, seconds, and macros", () => {
    const daily = (0, dev_toolkit_js_1.cronExplain)("30 9 * * MON-FRI");
    strict_1.default.equal(daily.fields.minute, "30");
    strict_1.default.equal(daily.fields.hour, "9");
    strict_1.default.equal(daily.fields.dayOfWeek, "Monday through Friday");
    strict_1.default.equal(daily.hasSeconds, false);
    strict_1.default.match(daily.summary, /Runs at minute 30, hour 9/);
    const stepped = (0, dev_toolkit_js_1.cronExplain)("*/15 0-5 * * *");
    strict_1.default.equal(stepped.fields.minute, "every 15 minutes");
    strict_1.default.equal(stepped.fields.hour, "0 through 5");
    const monthly = (0, dev_toolkit_js_1.cronExplain)("0 0 1 JAN,JUN *");
    strict_1.default.equal(monthly.fields.month, "January, June");
    strict_1.default.equal((0, dev_toolkit_js_1.cronExplain)("@daily").expression, "0 0 * * *");
    strict_1.default.equal((0, dev_toolkit_js_1.cronExplain)("@hourly").expression, "0 * * * *");
    const withSeconds = (0, dev_toolkit_js_1.cronExplain)("5 30 9 * * *");
    strict_1.default.equal(withSeconds.hasSeconds, true);
    strict_1.default.match(withSeconds.summary, /at second 5/);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.cronExplain)("61 * * * *"), /minute out of range/);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.cronExplain)("* * * *"), /5 fields/);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.cronExplain)("0 0 * * FOO"), /Invalid day of week/);
});
(0, node_test_1.test)("timestamp convert handles seconds/ms/us/ns, ISO input, and relative time", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    const fromSeconds = (0, dev_toolkit_js_1.timestampConvert)("1796913600", "auto", now);
    strict_1.default.equal(fromSeconds.epochMs, 1796913600000);
    strict_1.default.equal(fromSeconds.iso, "2026-12-10T14:40:00.000Z");
    strict_1.default.equal((0, dev_toolkit_js_1.timestampConvert)("1796913600000", "auto", now).epochMs, 1796913600000);
    strict_1.default.equal((0, dev_toolkit_js_1.timestampConvert)("1796913600000000", "auto", now).epochMs, 1796913600000);
    strict_1.default.equal((0, dev_toolkit_js_1.timestampConvert)("1796913600000000000", "auto", now).epochMs, 1796913600000);
    strict_1.default.equal((0, dev_toolkit_js_1.timestampConvert)("2026-12-10T12:00:00Z", "auto", now).epochMs, now);
    strict_1.default.equal((0, dev_toolkit_js_1.timestampConvert)("1796913600", "s", now).relative, "2 hours from now");
    strict_1.default.equal((0, dev_toolkit_js_1.timestampConvert)("1796817600", "s", now).relative, "1 day ago");
    strict_1.default.equal((0, dev_toolkit_js_1.timestampConvert)(String(now), "ms", now).relative, "now");
    strict_1.default.throws(() => (0, dev_toolkit_js_1.timestampConvert)("not a date", "auto", now), /Cannot parse/);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.timestampConvert)("", "auto", now), /empty/);
});
(0, node_test_1.test)("jwt decode returns claims and expiry, and never claims verification", () => {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: "123", name: "Test", iat: 1796913600, exp: 1796917200 })).toString("base64url");
    const decoded = (0, dev_toolkit_js_1.jwtDecode)(`${header}.${payload}.sig`, Date.parse("2026-12-10T12:00:00Z"));
    strict_1.default.equal(decoded.header.alg, "HS256");
    strict_1.default.equal(decoded.payload.sub, "123");
    strict_1.default.equal(decoded.payload.name, "Test");
    strict_1.default.equal(decoded.expiresAt, "2026-12-10T15:40:00.000Z");
    strict_1.default.equal(decoded.issuedAt, "2026-12-10T14:40:00.000Z");
    strict_1.default.equal(decoded.expired, false);
    strict_1.default.equal(decoded.signatureVerified, false);
    strict_1.default.equal(decoded.signaturePresent, true);
    const expired = (0, dev_toolkit_js_1.jwtDecode)(`${header}.${payload}.`, Date.parse("2027-01-01T00:00:00Z"));
    strict_1.default.equal(expired.expired, true);
    strict_1.default.equal(expired.signaturePresent, false);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.jwtDecode)("only.two"), /three dot-separated/);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.jwtDecode)("a.b.c"), /not valid base64url JSON/);
});
(0, node_test_1.test)("color convert agrees across hex, rgb, and hsl for known colors", () => {
    const red = (0, dev_toolkit_js_1.colorConvert)("#ff0000");
    strict_1.default.deepEqual(red.rgb, { r: 255, g: 0, b: 0 });
    strict_1.default.equal(red.rgbString, "rgb(255, 0, 0)");
    strict_1.default.deepEqual(red.hsl, { h: 0, s: 100, l: 50 });
    strict_1.default.deepEqual(red.hsv, { h: 0, s: 100, v: 100 });
    strict_1.default.equal(red.hex, "#ff0000");
    strict_1.default.equal(red.luminance, 0.2126);
    const white = (0, dev_toolkit_js_1.colorConvert)("#fff");
    strict_1.default.equal(white.hex, "#ffffff");
    strict_1.default.equal(white.contrastOnBlack, 21);
    strict_1.default.equal(white.contrastOnWhite, 1);
    const fromRgb = (0, dev_toolkit_js_1.colorConvert)("rgb(0, 128, 0)");
    strict_1.default.equal(fromRgb.hex, "#008000");
    const fromHsl = (0, dev_toolkit_js_1.colorConvert)("hsl(120, 100%, 25%)");
    strict_1.default.equal(fromHsl.hex, "#008000");
    strict_1.default.deepEqual((0, dev_toolkit_js_1.colorConvert)("hsl(0, 0%, 0%)").rgb, { r: 0, g: 0, b: 0 });
    strict_1.default.throws(() => (0, dev_toolkit_js_1.colorConvert)("not a color"), /Unsupported color/);
    strict_1.default.throws(() => (0, dev_toolkit_js_1.colorConvert)("rgb(300, 0, 0)"), /RGB values must be 0-255/);
});
(0, node_test_1.test)("dev toolkit config defaults and normalization clamp invalid values", () => {
    const defaults = (0, config_js_1.defaultDevToolkitConfig)();
    strict_1.default.equal(defaults.defaultHashAlgorithm, "sha256");
    strict_1.default.equal(defaults.defaultUuidVersion, "v4");
    strict_1.default.equal(defaults.jsonIndent, 2);
    strict_1.default.equal(defaults.timestampDefaultUnit, "auto");
    strict_1.default.equal(defaults.base64UrlSafe, false);
    strict_1.default.equal(defaults.colorDefaultFormat, "hex");
    const normalized = (0, config_js_1.normalizeDevToolkitConfig)({
        defaultHashAlgorithm: "md5", defaultUuidVersion: "v7", jsonIndent: 99,
        jsonSortKeys: true, timestampDefaultUnit: "ns", base64UrlSafe: true, colorDefaultFormat: "rgb",
    });
    strict_1.default.equal(normalized.jsonIndent, 8);
    strict_1.default.equal(normalized.defaultHashAlgorithm, "md5");
    strict_1.default.equal(normalized.timestampDefaultUnit, "ns");
    strict_1.default.deepEqual((0, config_js_1.normalizeDevToolkitConfig)({ defaultHashAlgorithm: "sha1", jsonIndent: -1 }), { ...defaults, jsonIndent: 0 });
    strict_1.default.deepEqual((0, config_js_1.normalizeDevToolkitConfig)(null), defaults);
    strict_1.default.deepEqual((0, config_js_1.normalizeDevToolkitConfig)("junk"), defaults);
});
