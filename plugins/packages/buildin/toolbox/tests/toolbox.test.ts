import { test } from "node:test";
import assert from "node:assert/strict";

import {
  base64FromBytes, buildFfmpegCommand, buildFfprobeCommand, bytesFromBase64,
  calculate, convertTable, convertUnit, extractReadable, formatNumber,
  hexDump, hexPatch, hexSearch, listUnits, parseHexBytes, statistics,
  textToBytes,
} from "../src/toolbox.js";
import { defaultToolboxConfig, normalizeToolboxConfig } from "../src/config.js";

function close(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + " != " + expected);
}

test("calculator arithmetic, precedence, power, factorial, implicit multiplication", () => {
  assert.equal(calculate("2+3*4"), 14);
  assert.equal(calculate("(2+3)*4"), 20);
  assert.equal(calculate("2^3^2"), 512);
  assert.equal(calculate("-2^2"), -4);
  assert.equal(calculate("5!"), 120);
  assert.equal(calculate("10%3"), 1);
  close(calculate("2pi"), Math.PI * 2);
  assert.equal(calculate("3(1+2)"), 9);
  assert.equal(calculate("(1+2)(3+4)"), 21);
  close(calculate("sqrt(2)^2"), 2);
  assert.equal(calculate("1.5e3 + .5"), 1500.5);
  assert.equal(calculate("2 * r", { variables: { r: 21 } }), 42);
});

test("calculator trig honors angle unit and functions validate arity", () => {
  close(calculate("sin(30)"), 0.5);
  close(calculate("sin(pi/2)", { angleUnit: "rad" }), 1);
  close(calculate("sin(100)", { angleUnit: "grad" }), 1);
  close(calculate("asin(1)"), 90);
  close(calculate("atan2(1,1)"), 45);
  assert.equal(calculate("log(1000)"), 3);
  close(calculate("log(8,2)"), 3);
  assert.equal(calculate("gcd(12,18)"), 6);
  assert.equal(calculate("lcm(4,6)"), 12);
  assert.equal(calculate("mod(-1,3)"), 2);
  assert.equal(calculate("max(1,9,3)"), 9);
  assert.throws(() => calculate("sin(1,2)"), /takes 1 argument/);
  assert.throws(() => calculate("nope(1)"), /Unknown function/);
  assert.throws(() => calculate("x + 1"), /Unknown name x/);
  assert.throws(() => calculate("2 +"), /Expected a number/);
  assert.throws(() => calculate("2 $ 3"), /Unexpected character/);
  assert.throws(() => calculate(""), /empty/);
  assert.throws(() => calculate("171!"), /factorial/);
});

test("formatNumber notations", () => {
  assert.equal(formatNumber(1234.5678), "1234.5678");
  assert.equal(formatNumber(1 / 3, { significantDigits: 4 }), "0.3333");
  assert.equal(formatNumber(1 / 3, { notation: "fixed", decimalPlaces: 2 }), "0.33");
  assert.equal(formatNumber(12345, { notation: "scientific", decimalPlaces: 2 }), "1.23e+4");
  assert.equal(formatNumber(12345, { notation: "engineering", decimalPlaces: 2 }), "12.35e3");
  assert.equal(formatNumber(0, { notation: "engineering", decimalPlaces: 2 }), "0.00e0");
  assert.equal(formatNumber(Number.NaN), "NaN");
  assert.equal(formatNumber(Infinity), "Infinity");
});

test("statistics full summary", () => {
  const result = statistics([1, 2, 2, 3, 4, 5, 9]);
  assert.equal(result.count, 7);
  assert.equal(result.sum, 26);
  close(result.mean, 26 / 7);
  assert.equal(result.median, 3);
  assert.deepEqual(result.mode, [2]);
  assert.equal(result.min, 1);
  assert.equal(result.max, 9);
  assert.equal(result.range, 8);
  assert.ok(result.varianceSample !== null && result.varianceSample > result.variancePopulation);
  assert.equal(statistics([5]).varianceSample, null);
  assert.throws(() => statistics([]), /at least one/);
  assert.throws(() => statistics([1, Number.NaN]), /finite/);
});

test("unit conversion across categories including temperature", () => {
  close(convertUnit(1, "mi", "km").result, 1.609344);
  close(convertUnit(100, "lb", "kg").result, 45.359237);
  close(convertUnit(32, "f", "c").result, 0);
  close(convertUnit(212, "f", "c").result, 100);
  close(convertUnit(0, "c", "k").result, 273.15);
  close(convertUnit(1, "gib", "gb").result, 1.073741824);
  close(convertUnit(60, "mph", "kmh").result, 96.56064, 1e-6);
  assert.throws(() => convertUnit(1, "kg", "km"), /Cannot convert mass.*length/);
  assert.throws(() => convertUnit(1, "furlong", "m"), /Unknown unit/);
  const units = listUnits();
  assert.ok(units.length.includes("mi"));
  assert.ok(units.temperature.includes("f"));
});

test("hex dump, search, patch, base64 round trip", () => {
  const bytes = textToBytes("Hello, Operit!");
  assert.equal(base64FromBytes(bytes), Buffer.from("Hello, Operit!", "utf8").toString("base64"));
  assert.deepEqual(bytesFromBase64(base64FromBytes(bytes)), bytes);
  const dump = hexDump(bytes, { bytesPerLine: 8 });
  assert.ok(dump.startsWith("00000000  48 65 6c 6c 6f 2c 20 4f  |Hello, O|"));
  assert.ok(hexDump(bytes, { uppercase: true, showAscii: false }).includes("48 65 6C"));
  assert.deepEqual(hexSearch(bytes, textToBytes("Operit")), [7]);
  assert.deepEqual(hexSearch(bytes, parseHexBytes("6c 6c")), [2]);
  assert.deepEqual(parseHexBytes("0xDE,ad-be_ef"), [0xde, 0xad, 0xbe, 0xef]);
  assert.throws(() => parseHexBytes("abc"), /even number/);
  const patched = hexPatch(bytes, 7, textToBytes("World!"));
  assert.equal(patched.oldHex, "4f 70 65 72 69 74");
  assert.equal(Buffer.from(patched.bytes).toString("utf8"), "Hello, World!!");
  assert.throws(() => hexPatch(bytes, 12, [1, 2, 3]), /allow_extend/);
  const extended = hexPatch(bytes, 14, [0x21], true);
  assert.equal(extended.extended, true);
  assert.equal(extended.bytes.length, 15);
});

test("table conversion csv, json, markdown, tsv with quoting and inference", () => {
  const csv = 'name,score,passed\n"Ada, A.",9.5,true\nBob,7,false\n';
  const toJson = convertTable(csv, "csv", "json", {});
  assert.equal(toJson.rows, 2);
  assert.deepEqual(toJson.columns, ["name", "score", "passed"]);
  assert.deepEqual(JSON.parse(toJson.text), [
    { name: "Ada, A.", score: 9.5, passed: true },
    { name: "Bob", score: 7, passed: false },
  ]);
  const back = convertTable(toJson.text, "json", "csv", {});
  assert.ok(back.text.includes('"Ada, A.",9.5,true'));
  const markdown = convertTable(csv, "csv", "markdown", {});
  assert.ok(markdown.text.includes("| name | score | passed |"));
  assert.ok(markdown.text.includes("| Ada, A. | 9.5 | true |"));
  const fromMarkdown = convertTable(markdown.text, "markdown", "json", {});
  assert.equal(JSON.parse(fromMarkdown.text)[0].name, "Ada, A.");
  const tsv = convertTable("a\tb\n1\t2", "tsv", "json", {});
  assert.deepEqual(JSON.parse(tsv.text), [{ a: 1, b: 2 }]);
  const noHeader = convertTable("1,2\n3,4", "csv", "json", { headerRow: false });
  assert.deepEqual(JSON.parse(noHeader.text)[0], { column_1: 1, column_2: 2 });
  const noInfer = convertTable(csv, "csv", "json", { inferTypes: false });
  assert.equal(JSON.parse(noInfer.text)[0].score, "9.5");
  const semicolon = convertTable("a;b\n1;2", "csv", "json", { delimiter: ";" });
  assert.deepEqual(JSON.parse(semicolon.text), [{ a: 1, b: 2 }]);
  assert.throws(() => convertTable("{nope", "json", "csv", {}), /Invalid JSON/);
  assert.throws(() => convertTable('"unterminated', "csv", "json", {}), /Unterminated/);
});

test("reader extraction strips chrome and keeps article structure", () => {
  const html = "<html><head><title>Test &amp; Title</title>" +
    '<meta name="description" content="A description"></head><body>' +
    "<nav><a href=\"/home\">Home</a></nav>" +
    "<article><h1>Heading</h1><p>First paragraph with <b>bold</b> text.</p>" +
    "<ul><li>One</li><li>Two</li></ul>" +
    '<p>See <a href="/more">more</a>.</p><img src="/pic.png"></article>' +
    "<footer>Footer junk</footer><script>var x = 1;</script></body></html>";
  const result = extractReadable(html, {
    includeLinks: true, includeImageLinks: true, baseUrl: "https://example.com/page",
  });
  assert.equal(result.title, "Test & Title");
  assert.equal(result.description, "A description");
  assert.ok(result.text.includes("# Heading"));
  assert.ok(result.text.includes("First paragraph with bold text."));
  assert.ok(result.text.includes("- One"));
  assert.ok(!result.text.includes("Footer junk"));
  assert.ok(!result.text.includes("var x"));
  assert.ok(result.links.some((link) => link.url === "https://example.com/more"));
  assert.deepEqual(result.imageLinks, ["https://example.com/pic.png"]);
  const capped = extractReadable("<p>" + "word ".repeat(1000) + "</p>", { maxChars: 1000 });
  assert.equal(capped.truncated, true);
  assert.ok(capped.text.includes("[Truncated at 1000 characters]"));
});

test("ffmpeg command building exposes every option and quotes paths", () => {
  const convert = buildFfmpegCommand({
    preset: "convert", input: "in file.mp4", output: "out.mp4",
    videoCodec: "libx264", crf: 23, encoderPreset: "slow",
    audioCodec: "aac", audioBitrate: "128k", overwrite: true,
  });
  assert.equal(
    convert,
    "ffmpeg -y -i 'in file.mp4' -c:v libx264 -crf 23 -preset slow -c:a aac -b:a 128k out.mp4",
  );
  const trim = buildFfmpegCommand({
    preset: "trim", input: "a.mp4", output: "b.mp4", startSeconds: 5, durationSeconds: 10,
  });
  assert.equal(trim, "ffmpeg -n -ss 5 -i a.mp4 -t 10 b.mp4");
  const resize = buildFfmpegCommand({ preset: "resize", input: "a.mp4", output: "b.mp4", width: 1280 });
  assert.ok(resize.includes("-vf scale=1280:-2"));
  assert.throws(
    () => buildFfmpegCommand({ preset: "resize", input: "a.mp4", output: "b.mp4" }),
    /needs width/,
  );
  const gif = buildFfmpegCommand({
    preset: "gif", input: "a.mp4", output: "b.gif", fps: 12, width: 480, durationSeconds: 3,
  });
  assert.ok(gif.includes("fps=12,scale=480:-2:flags=lanczos"));
  assert.ok(gif.includes("-loop 0"));
  const thumb = buildFfmpegCommand({
    preset: "thumbnail", input: "a.mp4", output: "t.jpg", timestampSeconds: 2.5,
  });
  assert.equal(thumb, "ffmpeg -n -ss 2.5 -i a.mp4 -frames:v 1 t.jpg");
  const audio = buildFfmpegCommand({
    preset: "extract_audio", input: "a.mp4", output: "a.mp3", audioCodec: "libmp3lame",
    extraArgs: "-q:a 2",
  });
  assert.equal(audio, "ffmpeg -n -i a.mp4 -vn -c:a libmp3lame -q:a 2 a.mp3");
  assert.throws(
    () => buildFfmpegCommand({ preset: "convert", input: "a", output: "b", crf: 99 }),
    /crf must be from 0 to 51/,
  );
  assert.throws(
    () => buildFfmpegCommand({ preset: "convert", input: "a", output: "b", videoCodec: "x; rm -rf" }),
    /plain token/,
  );
  assert.equal(
    buildFfprobeCommand("ffprobe", "a b.mp4"),
    "ffprobe -v error -show_format -show_streams -of json 'a b.mp4'",
  );
});

test("config normalization keeps large values and rejects bad enum values", () => {
  const cfg = normalizeToolboxConfig({
    angleUnit: "parsecs",
    decimalPlaces: 99,
    hexBytesPerLine: 24,
    hexMaxBytes: 10,
    convertDelimiter: "~",
    readerMaxChars: 5,
    ffmpegBinary: "  ",
    ffmpegTimeoutMs: 99999999,
  });
  assert.equal(cfg.angleUnit, "deg");
  assert.equal(cfg.decimalPlaces, 15);
  assert.equal(cfg.hexBytesPerLine, 16);
  assert.equal(cfg.hexMaxBytes, 10);
  assert.equal(cfg.convertDelimiter, ",");
  assert.equal(cfg.readerMaxChars, 5);
  assert.equal(cfg.ffmpegBinary, "ffmpeg");
  assert.equal(cfg.ffmpegTimeoutMs, 99999999);
  assert.deepEqual(normalizeToolboxConfig(null), defaultToolboxConfig());
  assert.deepEqual(normalizeToolboxConfig("junk"), defaultToolboxConfig());
});
