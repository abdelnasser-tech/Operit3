"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const toolbox_js_1 = require("../src/toolbox.js");
const config_js_1 = require("../src/config.js");
function close(actual, expected, tolerance = 1e-9) {
    strict_1.default.ok(Math.abs(actual - expected) < tolerance, actual + " != " + expected);
}
(0, node_test_1.test)("calculator arithmetic, precedence, power, factorial, implicit multiplication", () => {
    strict_1.default.equal((0, toolbox_js_1.calculate)("2+3*4"), 14);
    strict_1.default.equal((0, toolbox_js_1.calculate)("(2+3)*4"), 20);
    strict_1.default.equal((0, toolbox_js_1.calculate)("2^3^2"), 512);
    strict_1.default.equal((0, toolbox_js_1.calculate)("-2^2"), -4);
    strict_1.default.equal((0, toolbox_js_1.calculate)("5!"), 120);
    strict_1.default.equal((0, toolbox_js_1.calculate)("10%3"), 1);
    close((0, toolbox_js_1.calculate)("2pi"), Math.PI * 2);
    strict_1.default.equal((0, toolbox_js_1.calculate)("3(1+2)"), 9);
    strict_1.default.equal((0, toolbox_js_1.calculate)("(1+2)(3+4)"), 21);
    close((0, toolbox_js_1.calculate)("sqrt(2)^2"), 2);
    strict_1.default.equal((0, toolbox_js_1.calculate)("1.5e3 + .5"), 1500.5);
    strict_1.default.equal((0, toolbox_js_1.calculate)("2 * r", { variables: { r: 21 } }), 42);
});
(0, node_test_1.test)("calculator trig honors angle unit and functions validate arity", () => {
    close((0, toolbox_js_1.calculate)("sin(30)"), 0.5);
    close((0, toolbox_js_1.calculate)("sin(pi/2)", { angleUnit: "rad" }), 1);
    close((0, toolbox_js_1.calculate)("sin(100)", { angleUnit: "grad" }), 1);
    close((0, toolbox_js_1.calculate)("asin(1)"), 90);
    close((0, toolbox_js_1.calculate)("atan2(1,1)"), 45);
    strict_1.default.equal((0, toolbox_js_1.calculate)("log(1000)"), 3);
    close((0, toolbox_js_1.calculate)("log(8,2)"), 3);
    strict_1.default.equal((0, toolbox_js_1.calculate)("gcd(12,18)"), 6);
    strict_1.default.equal((0, toolbox_js_1.calculate)("lcm(4,6)"), 12);
    strict_1.default.equal((0, toolbox_js_1.calculate)("mod(-1,3)"), 2);
    strict_1.default.equal((0, toolbox_js_1.calculate)("max(1,9,3)"), 9);
    strict_1.default.throws(() => (0, toolbox_js_1.calculate)("sin(1,2)"), /takes 1 argument/);
    strict_1.default.throws(() => (0, toolbox_js_1.calculate)("nope(1)"), /Unknown function/);
    strict_1.default.throws(() => (0, toolbox_js_1.calculate)("x + 1"), /Unknown name x/);
    strict_1.default.throws(() => (0, toolbox_js_1.calculate)("2 +"), /Expected a number/);
    strict_1.default.throws(() => (0, toolbox_js_1.calculate)("2 $ 3"), /Unexpected character/);
    strict_1.default.throws(() => (0, toolbox_js_1.calculate)(""), /empty/);
    strict_1.default.throws(() => (0, toolbox_js_1.calculate)("171!"), /factorial/);
});
(0, node_test_1.test)("formatNumber notations", () => {
    strict_1.default.equal((0, toolbox_js_1.formatNumber)(1234.5678), "1234.5678");
    strict_1.default.equal((0, toolbox_js_1.formatNumber)(1 / 3, { significantDigits: 4 }), "0.3333");
    strict_1.default.equal((0, toolbox_js_1.formatNumber)(1 / 3, { notation: "fixed", decimalPlaces: 2 }), "0.33");
    strict_1.default.equal((0, toolbox_js_1.formatNumber)(12345, { notation: "scientific", decimalPlaces: 2 }), "1.23e+4");
    strict_1.default.equal((0, toolbox_js_1.formatNumber)(12345, { notation: "engineering", decimalPlaces: 2 }), "12.35e3");
    strict_1.default.equal((0, toolbox_js_1.formatNumber)(0, { notation: "engineering", decimalPlaces: 2 }), "0.00e0");
    strict_1.default.equal((0, toolbox_js_1.formatNumber)(Number.NaN), "NaN");
    strict_1.default.equal((0, toolbox_js_1.formatNumber)(Infinity), "Infinity");
});
(0, node_test_1.test)("statistics full summary", () => {
    const result = (0, toolbox_js_1.statistics)([1, 2, 2, 3, 4, 5, 9]);
    strict_1.default.equal(result.count, 7);
    strict_1.default.equal(result.sum, 26);
    close(result.mean, 26 / 7);
    strict_1.default.equal(result.median, 3);
    strict_1.default.deepEqual(result.mode, [2]);
    strict_1.default.equal(result.min, 1);
    strict_1.default.equal(result.max, 9);
    strict_1.default.equal(result.range, 8);
    strict_1.default.ok(result.varianceSample !== null && result.varianceSample > result.variancePopulation);
    strict_1.default.equal((0, toolbox_js_1.statistics)([5]).varianceSample, null);
    strict_1.default.throws(() => (0, toolbox_js_1.statistics)([]), /at least one/);
    strict_1.default.throws(() => (0, toolbox_js_1.statistics)([1, Number.NaN]), /finite/);
});
(0, node_test_1.test)("unit conversion across categories including temperature", () => {
    close((0, toolbox_js_1.convertUnit)(1, "mi", "km").result, 1.609344);
    close((0, toolbox_js_1.convertUnit)(100, "lb", "kg").result, 45.359237);
    close((0, toolbox_js_1.convertUnit)(32, "f", "c").result, 0);
    close((0, toolbox_js_1.convertUnit)(212, "f", "c").result, 100);
    close((0, toolbox_js_1.convertUnit)(0, "c", "k").result, 273.15);
    close((0, toolbox_js_1.convertUnit)(1, "gib", "gb").result, 1.073741824);
    close((0, toolbox_js_1.convertUnit)(60, "mph", "kmh").result, 96.56064, 1e-6);
    strict_1.default.throws(() => (0, toolbox_js_1.convertUnit)(1, "kg", "km"), /Cannot convert mass.*length/);
    strict_1.default.throws(() => (0, toolbox_js_1.convertUnit)(1, "furlong", "m"), /Unknown unit/);
    const units = (0, toolbox_js_1.listUnits)();
    strict_1.default.ok(units.length.includes("mi"));
    strict_1.default.ok(units.temperature.includes("f"));
});
(0, node_test_1.test)("hex dump, search, patch, base64 round trip", () => {
    const bytes = (0, toolbox_js_1.textToBytes)("Hello, Operit!");
    strict_1.default.equal((0, toolbox_js_1.base64FromBytes)(bytes), Buffer.from("Hello, Operit!", "utf8").toString("base64"));
    strict_1.default.deepEqual((0, toolbox_js_1.bytesFromBase64)((0, toolbox_js_1.base64FromBytes)(bytes)), bytes);
    const dump = (0, toolbox_js_1.hexDump)(bytes, { bytesPerLine: 8 });
    strict_1.default.ok(dump.startsWith("00000000  48 65 6c 6c 6f 2c 20 4f  |Hello, O|"));
    strict_1.default.ok((0, toolbox_js_1.hexDump)(bytes, { uppercase: true, showAscii: false }).includes("48 65 6C"));
    strict_1.default.deepEqual((0, toolbox_js_1.hexSearch)(bytes, (0, toolbox_js_1.textToBytes)("Operit")), [7]);
    strict_1.default.deepEqual((0, toolbox_js_1.hexSearch)(bytes, (0, toolbox_js_1.parseHexBytes)("6c 6c")), [2]);
    strict_1.default.deepEqual((0, toolbox_js_1.parseHexBytes)("0xDE,ad-be_ef"), [0xde, 0xad, 0xbe, 0xef]);
    strict_1.default.throws(() => (0, toolbox_js_1.parseHexBytes)("abc"), /even number/);
    const patched = (0, toolbox_js_1.hexPatch)(bytes, 7, (0, toolbox_js_1.textToBytes)("World!"));
    strict_1.default.equal(patched.oldHex, "4f 70 65 72 69 74");
    strict_1.default.equal(Buffer.from(patched.bytes).toString("utf8"), "Hello, World!!");
    strict_1.default.throws(() => (0, toolbox_js_1.hexPatch)(bytes, 12, [1, 2, 3]), /allow_extend/);
    const extended = (0, toolbox_js_1.hexPatch)(bytes, 14, [0x21], true);
    strict_1.default.equal(extended.extended, true);
    strict_1.default.equal(extended.bytes.length, 15);
});
(0, node_test_1.test)("table conversion csv, json, markdown, tsv with quoting and inference", () => {
    const csv = 'name,score,passed\n"Ada, A.",9.5,true\nBob,7,false\n';
    const toJson = (0, toolbox_js_1.convertTable)(csv, "csv", "json", {});
    strict_1.default.equal(toJson.rows, 2);
    strict_1.default.deepEqual(toJson.columns, ["name", "score", "passed"]);
    strict_1.default.deepEqual(JSON.parse(toJson.text), [
        { name: "Ada, A.", score: 9.5, passed: true },
        { name: "Bob", score: 7, passed: false },
    ]);
    const back = (0, toolbox_js_1.convertTable)(toJson.text, "json", "csv", {});
    strict_1.default.ok(back.text.includes('"Ada, A.",9.5,true'));
    const markdown = (0, toolbox_js_1.convertTable)(csv, "csv", "markdown", {});
    strict_1.default.ok(markdown.text.includes("| name | score | passed |"));
    strict_1.default.ok(markdown.text.includes("| Ada, A. | 9.5 | true |"));
    const fromMarkdown = (0, toolbox_js_1.convertTable)(markdown.text, "markdown", "json", {});
    strict_1.default.equal(JSON.parse(fromMarkdown.text)[0].name, "Ada, A.");
    const tsv = (0, toolbox_js_1.convertTable)("a\tb\n1\t2", "tsv", "json", {});
    strict_1.default.deepEqual(JSON.parse(tsv.text), [{ a: 1, b: 2 }]);
    const noHeader = (0, toolbox_js_1.convertTable)("1,2\n3,4", "csv", "json", { headerRow: false });
    strict_1.default.deepEqual(JSON.parse(noHeader.text)[0], { column_1: 1, column_2: 2 });
    const noInfer = (0, toolbox_js_1.convertTable)(csv, "csv", "json", { inferTypes: false });
    strict_1.default.equal(JSON.parse(noInfer.text)[0].score, "9.5");
    const semicolon = (0, toolbox_js_1.convertTable)("a;b\n1;2", "csv", "json", { delimiter: ";" });
    strict_1.default.deepEqual(JSON.parse(semicolon.text), [{ a: 1, b: 2 }]);
    strict_1.default.throws(() => (0, toolbox_js_1.convertTable)("{nope", "json", "csv", {}), /Invalid JSON/);
    strict_1.default.throws(() => (0, toolbox_js_1.convertTable)('"unterminated', "csv", "json", {}), /Unterminated/);
});
(0, node_test_1.test)("reader extraction strips chrome and keeps article structure", () => {
    const html = "<html><head><title>Test &amp; Title</title>" +
        '<meta name="description" content="A description"></head><body>' +
        "<nav><a href=\"/home\">Home</a></nav>" +
        "<article><h1>Heading</h1><p>First paragraph with <b>bold</b> text.</p>" +
        "<ul><li>One</li><li>Two</li></ul>" +
        '<p>See <a href="/more">more</a>.</p><img src="/pic.png"></article>' +
        "<footer>Footer junk</footer><script>var x = 1;</script></body></html>";
    const result = (0, toolbox_js_1.extractReadable)(html, {
        includeLinks: true, includeImageLinks: true, baseUrl: "https://example.com/page",
    });
    strict_1.default.equal(result.title, "Test & Title");
    strict_1.default.equal(result.description, "A description");
    strict_1.default.ok(result.text.includes("# Heading"));
    strict_1.default.ok(result.text.includes("First paragraph with bold text."));
    strict_1.default.ok(result.text.includes("- One"));
    strict_1.default.ok(!result.text.includes("Footer junk"));
    strict_1.default.ok(!result.text.includes("var x"));
    strict_1.default.ok(result.links.some((link) => link.url === "https://example.com/more"));
    strict_1.default.deepEqual(result.imageLinks, ["https://example.com/pic.png"]);
    const capped = (0, toolbox_js_1.extractReadable)("<p>" + "word ".repeat(1000) + "</p>", { maxChars: 1000 });
    strict_1.default.equal(capped.truncated, true);
    strict_1.default.ok(capped.text.includes("[Truncated at 1000 characters]"));
});
(0, node_test_1.test)("ffmpeg command building exposes every option and quotes paths", () => {
    const convert = (0, toolbox_js_1.buildFfmpegCommand)({
        preset: "convert", input: "in file.mp4", output: "out.mp4",
        videoCodec: "libx264", crf: 23, encoderPreset: "slow",
        audioCodec: "aac", audioBitrate: "128k", overwrite: true,
    });
    strict_1.default.equal(convert, "ffmpeg -y -i 'in file.mp4' -c:v libx264 -crf 23 -preset slow -c:a aac -b:a 128k out.mp4");
    const trim = (0, toolbox_js_1.buildFfmpegCommand)({
        preset: "trim", input: "a.mp4", output: "b.mp4", startSeconds: 5, durationSeconds: 10,
    });
    strict_1.default.equal(trim, "ffmpeg -n -ss 5 -i a.mp4 -t 10 b.mp4");
    const resize = (0, toolbox_js_1.buildFfmpegCommand)({ preset: "resize", input: "a.mp4", output: "b.mp4", width: 1280 });
    strict_1.default.ok(resize.includes("-vf scale=1280:-2"));
    strict_1.default.throws(() => (0, toolbox_js_1.buildFfmpegCommand)({ preset: "resize", input: "a.mp4", output: "b.mp4" }), /needs width/);
    const gif = (0, toolbox_js_1.buildFfmpegCommand)({
        preset: "gif", input: "a.mp4", output: "b.gif", fps: 12, width: 480, durationSeconds: 3,
    });
    strict_1.default.ok(gif.includes("fps=12,scale=480:-2:flags=lanczos"));
    strict_1.default.ok(gif.includes("-loop 0"));
    const thumb = (0, toolbox_js_1.buildFfmpegCommand)({
        preset: "thumbnail", input: "a.mp4", output: "t.jpg", timestampSeconds: 2.5,
    });
    strict_1.default.equal(thumb, "ffmpeg -n -ss 2.5 -i a.mp4 -frames:v 1 t.jpg");
    const audio = (0, toolbox_js_1.buildFfmpegCommand)({
        preset: "extract_audio", input: "a.mp4", output: "a.mp3", audioCodec: "libmp3lame",
        extraArgs: "-q:a 2",
    });
    strict_1.default.equal(audio, "ffmpeg -n -i a.mp4 -vn -c:a libmp3lame -q:a 2 a.mp3");
    strict_1.default.throws(() => (0, toolbox_js_1.buildFfmpegCommand)({ preset: "convert", input: "a", output: "b", crf: 99 }), /crf must be from 0 to 51/);
    strict_1.default.throws(() => (0, toolbox_js_1.buildFfmpegCommand)({ preset: "convert", input: "a", output: "b", videoCodec: "x; rm -rf" }), /plain token/);
    strict_1.default.equal((0, toolbox_js_1.buildFfprobeCommand)("ffprobe", "a b.mp4"), "ffprobe -v error -show_format -show_streams -of json 'a b.mp4'");
});
(0, node_test_1.test)("config normalization keeps large values and rejects bad enum values", () => {
    const cfg = (0, config_js_1.normalizeToolboxConfig)({
        angleUnit: "parsecs",
        decimalPlaces: 99,
        hexBytesPerLine: 24,
        hexMaxBytes: 10,
        convertDelimiter: "~",
        readerMaxChars: 5,
        ffmpegBinary: "  ",
        ffmpegTimeoutMs: 99999999,
    });
    strict_1.default.equal(cfg.angleUnit, "deg");
    strict_1.default.equal(cfg.decimalPlaces, 15);
    strict_1.default.equal(cfg.hexBytesPerLine, 16);
    strict_1.default.equal(cfg.hexMaxBytes, 10);
    strict_1.default.equal(cfg.convertDelimiter, ",");
    strict_1.default.equal(cfg.readerMaxChars, 5);
    strict_1.default.equal(cfg.ffmpegBinary, "ffmpeg");
    strict_1.default.equal(cfg.ffmpegTimeoutMs, 99999999);
    strict_1.default.deepEqual((0, config_js_1.normalizeToolboxConfig)(null), (0, config_js_1.defaultToolboxConfig)());
    strict_1.default.deepEqual((0, config_js_1.normalizeToolboxConfig)("junk"), (0, config_js_1.defaultToolboxConfig)());
});
