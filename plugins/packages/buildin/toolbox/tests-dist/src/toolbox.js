"use strict";
/**
 * Toolbox pure core: calculator, statistics, unit conversion, hex editing,
 * table conversion, readable page extraction, and ffmpeg command building.
 * No host calls live here, so every function is unit tested in Node.
 * Host wiring (files, network, terminal) is in packages/toolbox_tools.ts.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.CALCULATOR_CONSTANTS = exports.CALCULATOR_FUNCTIONS = void 0;
exports.calculate = calculate;
exports.formatNumber = formatNumber;
exports.statistics = statistics;
exports.listUnits = listUnits;
exports.convertUnit = convertUnit;
exports.bytesFromBase64 = bytesFromBase64;
exports.base64FromBytes = base64FromBytes;
exports.parseHexBytes = parseHexBytes;
exports.hexDump = hexDump;
exports.hexSearch = hexSearch;
exports.hexPatch = hexPatch;
exports.textToBytes = textToBytes;
exports.parseDelimited = parseDelimited;
exports.parseTable = parseTable;
exports.formatTable = formatTable;
exports.convertTable = convertTable;
exports.decodeEntities = decodeEntities;
exports.extractReadable = extractReadable;
exports.shellQuote = shellQuote;
exports.buildFfmpegCommand = buildFfmpegCommand;
exports.buildFfprobeCommand = buildFfprobeCommand;
const CONSTANTS = {
    pi: Math.PI,
    tau: Math.PI * 2,
    e: Math.E,
    phi: (1 + Math.sqrt(5)) / 2,
};
function toRadians(value, unit) {
    if (unit === "deg")
        return (value * Math.PI) / 180;
    if (unit === "grad")
        return (value * Math.PI) / 200;
    return value;
}
function fromRadians(value, unit) {
    if (unit === "deg")
        return (value * 180) / Math.PI;
    if (unit === "grad")
        return (value * 200) / Math.PI;
    return value;
}
function factorial(value) {
    if (!Number.isInteger(value) || value < 0 || value > 170) {
        throw new Error("factorial needs an integer from 0 to 170, got " + value);
    }
    let result = 1;
    for (let i = 2; i <= value; i++)
        result *= i;
    return result;
}
function gcd(a, b) {
    let x = Math.abs(Math.round(a));
    let y = Math.abs(Math.round(b));
    while (y !== 0) {
        const t = x % y;
        x = y;
        y = t;
    }
    return x;
}
function arity(name, args, min, max) {
    if (args.length < min || args.length > max) {
        throw new Error(name + " takes " + (min === max ? String(min) : min + " to " + max) +
            " argument(s), got " + args.length);
    }
}
const FUNCTIONS = {
    sin: (a, u) => { arity("sin", a, 1, 1); return Math.sin(toRadians(a[0], u)); },
    cos: (a, u) => { arity("cos", a, 1, 1); return Math.cos(toRadians(a[0], u)); },
    tan: (a, u) => { arity("tan", a, 1, 1); return Math.tan(toRadians(a[0], u)); },
    asin: (a, u) => { arity("asin", a, 1, 1); return fromRadians(Math.asin(a[0]), u); },
    acos: (a, u) => { arity("acos", a, 1, 1); return fromRadians(Math.acos(a[0]), u); },
    atan: (a, u) => { arity("atan", a, 1, 1); return fromRadians(Math.atan(a[0]), u); },
    atan2: (a, u) => { arity("atan2", a, 2, 2); return fromRadians(Math.atan2(a[0], a[1]), u); },
    sinh: (a) => { arity("sinh", a, 1, 1); return Math.sinh(a[0]); },
    cosh: (a) => { arity("cosh", a, 1, 1); return Math.cosh(a[0]); },
    tanh: (a) => { arity("tanh", a, 1, 1); return Math.tanh(a[0]); },
    sqrt: (a) => { arity("sqrt", a, 1, 1); return Math.sqrt(a[0]); },
    cbrt: (a) => { arity("cbrt", a, 1, 1); return Math.cbrt(a[0]); },
    abs: (a) => { arity("abs", a, 1, 1); return Math.abs(a[0]); },
    ln: (a) => { arity("ln", a, 1, 1); return Math.log(a[0]); },
    log: (a) => {
        arity("log", a, 1, 2);
        return a.length === 2 ? Math.log(a[0]) / Math.log(a[1]) : Math.log10(a[0]);
    },
    log2: (a) => { arity("log2", a, 1, 1); return Math.log2(a[0]); },
    log10: (a) => { arity("log10", a, 1, 1); return Math.log10(a[0]); },
    exp: (a) => { arity("exp", a, 1, 1); return Math.exp(a[0]); },
    floor: (a) => { arity("floor", a, 1, 1); return Math.floor(a[0]); },
    ceil: (a) => { arity("ceil", a, 1, 1); return Math.ceil(a[0]); },
    round: (a) => {
        arity("round", a, 1, 2);
        const places = a.length === 2 ? a[1] : 0;
        const factor = Math.pow(10, places);
        return Math.round(a[0] * factor) / factor;
    },
    trunc: (a) => { arity("trunc", a, 1, 1); return Math.trunc(a[0]); },
    sign: (a) => { arity("sign", a, 1, 1); return Math.sign(a[0]); },
    min: (a) => { arity("min", a, 1, 1000); return Math.min(...a); },
    max: (a) => { arity("max", a, 1, 1000); return Math.max(...a); },
    pow: (a) => { arity("pow", a, 2, 2); return Math.pow(a[0], a[1]); },
    hypot: (a) => { arity("hypot", a, 1, 1000); return Math.hypot(...a); },
    gcd: (a) => { arity("gcd", a, 2, 1000); return a.reduce(gcd); },
    lcm: (a) => {
        arity("lcm", a, 2, 1000);
        return a.reduce((acc, v) => (acc === 0 || v === 0 ? 0 : Math.abs(acc * v) / gcd(acc, v)));
    },
    mod: (a) => { arity("mod", a, 2, 2); return ((a[0] % a[1]) + a[1]) % a[1]; },
    fact: (a) => { arity("fact", a, 1, 1); return factorial(a[0]); },
    deg: (a) => { arity("deg", a, 1, 1); return (a[0] * 180) / Math.PI; },
    rad: (a) => { arity("rad", a, 1, 1); return (a[0] * Math.PI) / 180; },
};
exports.CALCULATOR_FUNCTIONS = Object.keys(FUNCTIONS).sort();
exports.CALCULATOR_CONSTANTS = Object.keys(CONSTANTS).sort();
function tokenize(expression) {
    const tokens = [];
    let i = 0;
    while (i < expression.length) {
        const ch = expression[i];
        if (/\s/.test(ch)) {
            i++;
            continue;
        }
        if (/[0-9.]/.test(ch)) {
            const match = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(expression.slice(i));
            if (!match)
                throw new Error("Invalid number at position " + i);
            tokens.push({ kind: "number", text: match[0], value: Number(match[0]), pos: i });
            i += match[0].length;
            continue;
        }
        if (/[A-Za-z_]/.test(ch)) {
            const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(expression.slice(i));
            tokens.push({ kind: "name", text: match[0].toLowerCase(), pos: i });
            i += match[0].length;
            continue;
        }
        if ("+-*/%^".includes(ch)) {
            tokens.push({ kind: "op", text: ch, pos: i });
            i++;
            continue;
        }
        if (ch === "(") {
            tokens.push({ kind: "lparen", text: ch, pos: i });
            i++;
            continue;
        }
        if (ch === ")") {
            tokens.push({ kind: "rparen", text: ch, pos: i });
            i++;
            continue;
        }
        if (ch === ",") {
            tokens.push({ kind: "comma", text: ch, pos: i });
            i++;
            continue;
        }
        if (ch === "!") {
            tokens.push({ kind: "bang", text: ch, pos: i });
            i++;
            continue;
        }
        throw new Error("Unexpected character " + JSON.stringify(ch) + " at position " + i);
    }
    return tokens;
}
/**
 * Safe expression evaluator: no eval, no property access, only the named
 * constants, functions, and caller supplied variables. Supports implicit
 * multiplication (2pi, 3(1+2), (1+2)(3+4)), right associative power,
 * postfix factorial, and deg, rad, or grad trig.
 */
function calculate(expression, options = {}) {
    const unit = options.angleUnit ?? "deg";
    const variables = options.variables ?? {};
    const tokens = tokenize(expression);
    if (tokens.length === 0)
        throw new Error("Expression is empty");
    let index = 0;
    function peek() { return tokens[index]; }
    function fail(message) {
        const token = peek();
        return new Error(message + (token ? " at position " + token.pos : " at end of expression"));
    }
    function parseExpression() {
        let value = parseTerm();
        for (;;) {
            const token = peek();
            if (token?.kind === "op" && (token.text === "+" || token.text === "-")) {
                index++;
                const rhs = parseTerm();
                value = token.text === "+" ? value + rhs : value - rhs;
            }
            else
                return value;
        }
    }
    function startsFactor(token) {
        return token !== undefined &&
            (token.kind === "number" || token.kind === "name" || token.kind === "lparen");
    }
    function parseTerm() {
        let value = parseUnary();
        for (;;) {
            const token = peek();
            if (token?.kind === "op" && (token.text === "*" || token.text === "/" || token.text === "%")) {
                index++;
                const rhs = parseUnary();
                if (token.text === "*")
                    value *= rhs;
                else if (token.text === "/")
                    value /= rhs;
                else
                    value %= rhs;
            }
            else if (startsFactor(token)) {
                value *= parseUnary();
            }
            else
                return value;
        }
    }
    function parseUnary() {
        const token = peek();
        if (token?.kind === "op" && token.text === "-") {
            index++;
            return -parseUnary();
        }
        if (token?.kind === "op" && token.text === "+") {
            index++;
            return parseUnary();
        }
        return parsePower();
    }
    function parsePower() {
        const base = parsePostfix();
        const token = peek();
        if (token?.kind === "op" && token.text === "^") {
            index++;
            return Math.pow(base, parseUnary());
        }
        return base;
    }
    function parsePostfix() {
        let value = parsePrimary();
        while (peek()?.kind === "bang") {
            index++;
            value = factorial(value);
        }
        return value;
    }
    function parsePrimary() {
        const token = peek();
        if (!token)
            throw fail("Expected a number, name, or (");
        if (token.kind === "number") {
            index++;
            return token.value;
        }
        if (token.kind === "lparen") {
            index++;
            const value = parseExpression();
            if (peek()?.kind !== "rparen")
                throw fail("Expected )");
            index++;
            return value;
        }
        if (token.kind === "name") {
            index++;
            if (peek()?.kind === "lparen") {
                const fn = FUNCTIONS[token.text];
                if (!fn)
                    throw new Error("Unknown function " + token.text + " at position " + token.pos);
                index++;
                const args = [];
                if (peek()?.kind !== "rparen") {
                    args.push(parseExpression());
                    while (peek()?.kind === "comma") {
                        index++;
                        args.push(parseExpression());
                    }
                }
                if (peek()?.kind !== "rparen")
                    throw fail("Expected ) after " + token.text + " arguments");
                index++;
                return fn(args, unit);
            }
            if (token.text in CONSTANTS)
                return CONSTANTS[token.text];
            if (token.text in variables) {
                const value = variables[token.text];
                if (typeof value !== "number" || !Number.isFinite(value)) {
                    throw new Error("Variable " + token.text + " is not a finite number");
                }
                return value;
            }
            throw new Error("Unknown name " + token.text + " at position " + token.pos);
        }
        throw fail("Expected a number, name, or (");
    }
    const result = parseExpression();
    if (index < tokens.length)
        throw fail("Unexpected " + JSON.stringify(tokens[index].text));
    return result;
}
function formatNumber(value, options = {}) {
    if (Number.isNaN(value))
        return "NaN";
    if (!Number.isFinite(value))
        return value > 0 ? "Infinity" : "-Infinity";
    const notation = options.notation ?? "auto";
    const places = Math.min(15, Math.max(0, Math.floor(options.decimalPlaces ?? 10)));
    const significant = Math.min(17, Math.max(1, Math.floor(options.significantDigits ?? 12)));
    if (notation === "fixed")
        return value.toFixed(places);
    if (notation === "scientific")
        return value.toExponential(places);
    if (notation === "engineering") {
        if (value === 0)
            return (0).toFixed(places) + "e0";
        const exponent = Math.floor(Math.log10(Math.abs(value)) / 3) * 3;
        const mantissa = value / Math.pow(10, exponent);
        return mantissa.toFixed(places) + "e" + exponent;
    }
    if (value === 0)
        return "0";
    const rounded = Number(value.toPrecision(significant));
    return String(rounded);
}
function quantile(sorted, q) {
    const pos = (sorted.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    return sorted[base + 1] !== undefined
        ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
        : sorted[base];
}
function statistics(values) {
    if (!Array.isArray(values) || values.length === 0) {
        throw new Error("statistics needs at least one value");
    }
    for (const value of values) {
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw new Error("statistics values must all be finite numbers");
        }
    }
    const sorted = [...values].sort((a, b) => a - b);
    const count = sorted.length;
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    const mean = sum / count;
    const squared = sorted.reduce((acc, v) => acc + (v - mean) * (v - mean), 0);
    const variancePopulation = squared / count;
    const varianceSample = count > 1 ? squared / (count - 1) : null;
    const frequencies = new Map();
    for (const value of sorted)
        frequencies.set(value, (frequencies.get(value) ?? 0) + 1);
    const topFrequency = Math.max(...frequencies.values());
    const mode = topFrequency > 1
        ? [...frequencies.entries()].filter(([, n]) => n === topFrequency).map(([v]) => v)
        : [];
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    return {
        count,
        sum,
        mean,
        median: quantile(sorted, 0.5),
        mode,
        min: sorted[0],
        max: sorted[count - 1],
        range: sorted[count - 1] - sorted[0],
        variancePopulation,
        varianceSample,
        stdevPopulation: Math.sqrt(variancePopulation),
        stdevSample: varianceSample === null ? null : Math.sqrt(varianceSample),
        q1,
        q3,
        iqr: q3 - q1,
    };
}
const UNITS = {};
function defineUnits(category, defs) {
    for (const [name, factor] of Object.entries(defs))
        UNITS[name] = { category, factor };
}
defineUnits("length", {
    mm: 0.001, cm: 0.01, m: 1, km: 1000,
    in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344, nmi: 1852,
});
defineUnits("mass", {
    mg: 0.000001, g: 0.001, kg: 1, t: 1000,
    oz: 0.028349523125, lb: 0.45359237, st: 6.35029318, ton_us: 907.18474,
});
defineUnits("volume", {
    ml: 0.001, l: 1, m3: 1000,
    tsp: 0.00492892159375, tbsp: 0.01478676478125, floz: 0.0295735295625,
    cup: 0.2365882365, pt: 0.473176473, qt: 0.946352946, gal: 3.785411784, gal_uk: 4.54609,
});
defineUnits("time", {
    ms: 0.001, s: 1, min: 60, h: 3600, day: 86400, week: 604800, year: 31557600,
});
defineUnits("speed", {
    mps: 1, kmh: 1 / 3.6, mph: 0.44704, knot: 1852 / 3600, fps: 0.3048,
});
defineUnits("area", {
    mm2: 0.000001, cm2: 0.0001, m2: 1, ha: 10000, km2: 1000000,
    in2: 0.00064516, ft2: 0.09290304, acre: 4046.8564224, mi2: 2589988.110336,
});
defineUnits("data", {
    b: 1, kb: 1000, mb: 1000000, gb: 1000000000, tb: 1000000000000,
    kib: 1024, mib: 1048576, gib: 1073741824, tib: 1099511627776, bit: 0.125,
});
defineUnits("energy", {
    j: 1, kj: 1000, cal: 4.184, kcal: 4184, wh: 3600, kwh: 3600000, btu: 1055.05585262,
});
defineUnits("pressure", {
    pa: 1, kpa: 1000, bar: 100000, atm: 101325, psi: 6894.757293168, mmhg: 133.322387415,
});
defineUnits("angle", {
    deg: 1, rad: 180 / Math.PI, grad: 0.9, turn: 360, arcmin: 1 / 60, arcsec: 1 / 3600,
});
UNITS.c = { category: "temperature", factor: 1, toBase: (v) => v, fromBase: (v) => v };
UNITS.f = {
    category: "temperature", factor: 1,
    toBase: (v) => ((v - 32) * 5) / 9,
    fromBase: (v) => (v * 9) / 5 + 32,
};
UNITS.k = {
    category: "temperature", factor: 1,
    toBase: (v) => v - 273.15,
    fromBase: (v) => v + 273.15,
};
function listUnits() {
    var _a;
    const byCategory = {};
    for (const [name, def] of Object.entries(UNITS)) {
        (byCategory[_a = def.category] ?? (byCategory[_a] = [])).push(name);
    }
    for (const names of Object.values(byCategory))
        names.sort();
    return byCategory;
}
function convertUnit(value, from, to) {
    const fromDef = UNITS[from.toLowerCase()];
    const toDef = UNITS[to.toLowerCase()];
    if (!fromDef)
        throw new Error("Unknown unit " + JSON.stringify(from) + "; use unit_list");
    if (!toDef)
        throw new Error("Unknown unit " + JSON.stringify(to) + "; use unit_list");
    if (fromDef.category !== toDef.category) {
        throw new Error("Cannot convert " + fromDef.category + " (" + from + ") to " +
            toDef.category + " (" + to + ")");
    }
    if (!Number.isFinite(value))
        throw new Error("value must be a finite number");
    const base = fromDef.toBase ? fromDef.toBase(value) : value * fromDef.factor;
    const result = toDef.fromBase ? toDef.fromBase(base) : base / toDef.factor;
    return { value, from: from.toLowerCase(), to: to.toLowerCase(), category: fromDef.category, result };
}
/* ------------------------------------------------------------------ */
/* Hex editor core                                                     */
/* ------------------------------------------------------------------ */
const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function bytesFromBase64(base64) {
    const clean = base64.replace(/\s+/g, "");
    if (clean.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(clean)) {
        throw new Error("Input is not valid base64");
    }
    const bytes = [];
    for (let i = 0; i < clean.length; i += 4) {
        const chunk = clean.slice(i, i + 4);
        const padding = chunk.endsWith("==") ? 2 : chunk.endsWith("=") ? 1 : 0;
        const values = [...chunk].map((ch) => (ch === "=" ? 0 : BASE64_ALPHABET.indexOf(ch)));
        const triple = (values[0] << 18) | (values[1] << 12) | (values[2] << 6) | values[3];
        bytes.push((triple >> 16) & 0xff);
        if (padding < 2)
            bytes.push((triple >> 8) & 0xff);
        if (padding < 1)
            bytes.push(triple & 0xff);
    }
    return bytes;
}
function base64FromBytes(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i];
        const b = bytes[i + 1];
        const c = bytes[i + 2];
        out += BASE64_ALPHABET[a >> 2];
        out += BASE64_ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)];
        out += b === undefined ? "=" : BASE64_ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)];
        out += c === undefined ? "=" : BASE64_ALPHABET[c & 63];
    }
    return out;
}
function parseHexBytes(text) {
    const clean = text.replace(/0x/gi, "").replace(/[\s,;:_-]/g, "");
    if (clean.length === 0)
        throw new Error("Hex byte string is empty");
    if (clean.length % 2 !== 0)
        throw new Error("Hex byte string must have an even number of digits");
    if (/[^0-9a-fA-F]/.test(clean))
        throw new Error("Hex byte string contains non-hex characters");
    const bytes = [];
    for (let i = 0; i < clean.length; i += 2)
        bytes.push(parseInt(clean.slice(i, i + 2), 16));
    return bytes;
}
function hexDump(bytes, options = {}) {
    const offset = Math.max(0, Math.floor(options.offset ?? 0));
    const length = options.length === undefined
        ? bytes.length - offset
        : Math.max(0, Math.floor(options.length));
    const requestedPerLine = options.bytesPerLine ?? 16;
    const perLine = [8, 16, 32].includes(requestedPerLine) ? requestedPerLine : 16;
    const upper = options.uppercase === true;
    const showAscii = options.showAscii !== false;
    const slice = bytes.slice(offset, offset + length);
    const lines = [];
    for (let i = 0; i < slice.length; i += perLine) {
        const row = slice.slice(i, i + perLine);
        const address = (offset + i).toString(16).padStart(8, "0");
        let hex = row.map((b) => b.toString(16).padStart(2, "0")).join(" ");
        if (upper)
            hex = hex.toUpperCase();
        const padded = hex.padEnd(perLine * 3 - 1, " ");
        if (showAscii) {
            const ascii = row.map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : ".")).join("");
            lines.push(address + "  " + padded + "  |" + ascii + "|");
        }
        else {
            lines.push(address + "  " + hex);
        }
    }
    return lines.join("\n");
}
function hexSearch(bytes, pattern, maxMatches = 100) {
    if (pattern.length === 0)
        throw new Error("Search pattern is empty");
    const matches = [];
    for (let i = 0; i + pattern.length <= bytes.length && matches.length < maxMatches; i++) {
        let hit = true;
        for (let j = 0; j < pattern.length; j++) {
            if (bytes[i + j] !== pattern[j]) {
                hit = false;
                break;
            }
        }
        if (hit)
            matches.push(i);
    }
    return matches;
}
/** Patches bytes in place. Extending past the end only when allowExtend. */
function hexPatch(bytes, offset, patch, allowExtend = false) {
    if (!Number.isInteger(offset) || offset < 0)
        throw new Error("offset must be a non-negative integer");
    if (patch.length === 0)
        throw new Error("Patch byte string is empty");
    const end = offset + patch.length;
    if (end > bytes.length && !allowExtend) {
        throw new Error("Patch ends at " + end + " but the file is " + bytes.length +
            " bytes; pass allow_extend to grow it");
    }
    const next = [...bytes];
    const old = next.slice(offset, Math.min(end, next.length));
    while (next.length < end)
        next.push(0);
    for (let i = 0; i < patch.length; i++)
        next[offset + i] = patch[i];
    const toHex = (list) => list.map((b) => b.toString(16).padStart(2, "0")).join(" ");
    return {
        bytes: next,
        offset,
        oldHex: toHex(old),
        newHex: toHex(patch),
        extended: end > bytes.length,
    };
}
function textToBytes(text) {
    const bytes = [];
    for (let i = 0; i < text.length; i++) {
        let code = text.charCodeAt(i);
        if (code < 0x80)
            bytes.push(code);
        else if (code < 0x800)
            bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
            const low = text.charCodeAt(++i);
            code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
            bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        }
        else {
            bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        }
    }
    return bytes;
}
function inferCell(text) {
    if (text === "")
        return null;
    if (/^(true|false)$/i.test(text))
        return text.toLowerCase() === "true";
    if (/^(null|~)$/i.test(text))
        return null;
    if (/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
        const value = Number(text);
        if (Number.isFinite(value))
            return value;
    }
    return text;
}
/** RFC 4180 style delimited parser: quotes, doubled quotes, embedded newlines. */
function parseDelimited(text, delimiter) {
    const rows = [];
    let row = [];
    let cell = "";
    let inQuotes = false;
    let i = 0;
    const source = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    while (i < source.length) {
        const ch = source[i];
        if (inQuotes) {
            if (ch === '"') {
                if (source[i + 1] === '"') {
                    cell += '"';
                    i += 2;
                    continue;
                }
                inQuotes = false;
                i++;
                continue;
            }
            cell += ch;
            i++;
            continue;
        }
        if (ch === '"' && cell === "") {
            inQuotes = true;
            i++;
            continue;
        }
        if (ch === delimiter) {
            row.push(cell);
            cell = "";
            i++;
            continue;
        }
        if (ch === "\n") {
            row.push(cell);
            rows.push(row);
            row = [];
            cell = "";
            i++;
            continue;
        }
        cell += ch;
        i++;
    }
    if (inQuotes)
        throw new Error("Unterminated quoted cell in delimited input");
    if (cell !== "" || row.length > 0) {
        row.push(cell);
        rows.push(row);
    }
    return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}
function rowsToRecords(rows, options) {
    if (rows.length === 0)
        return [];
    const headerRow = options.headerRow !== false;
    const width = Math.max(...rows.map((r) => r.length));
    const headers = headerRow
        ? rows[0].map((h, i) => (h.trim() === "" ? "column_" + (i + 1) : h.trim()))
        : Array.from({ length: width }, (_, i) => "column_" + (i + 1));
    const seen = new Map();
    const uniqueHeaders = headers.map((h) => {
        const count = (seen.get(h) ?? 0) + 1;
        seen.set(h, count);
        return count > 1 ? h + "_" + count : h;
    });
    const body = headerRow ? rows.slice(1) : rows;
    return body.map((cells) => {
        const record = {};
        uniqueHeaders.forEach((header, i) => {
            const raw = cells[i] ?? "";
            record[header] = options.inferTypes === false ? raw : inferCell(raw);
        });
        return record;
    });
}
function parseMarkdownTable(text) {
    const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("|"));
    if (lines.length < 2)
        throw new Error("No markdown table found (lines must start with |)");
    const splitRow = (line) => line.replace(/^\|/, "").replace(/\|$/, "").split("|")
        .map((cell) => cell.trim().replace(/\\\|/g, "|"));
    const rows = lines.map(splitRow);
    const isSeparator = (cells) => cells.every((c) => /^:?-{3,}:?$/.test(c));
    return rows.filter((cells) => !isSeparator(cells));
}
function parseTable(text, format, options = {}) {
    if (format === "json") {
        let parsed;
        try {
            parsed = JSON.parse(text);
        }
        catch (error) {
            throw new Error("Invalid JSON input: " + (error instanceof Error ? error.message : String(error)));
        }
        if (!Array.isArray(parsed))
            throw new Error("JSON table input must be an array of objects or arrays");
        return parsed.map((entry, index) => {
            if (Array.isArray(entry)) {
                const record = {};
                entry.forEach((cell, i) => {
                    record["column_" + (i + 1)] =
                        typeof cell === "string" || typeof cell === "number" ||
                            typeof cell === "boolean" || cell === null ? cell : JSON.stringify(cell);
                });
                return record;
            }
            if (entry !== null && typeof entry === "object") {
                const record = {};
                for (const [key, cell] of Object.entries(entry)) {
                    record[key] =
                        typeof cell === "string" || typeof cell === "number" ||
                            typeof cell === "boolean" || cell === null ? cell : JSON.stringify(cell);
                }
                return record;
            }
            throw new Error("JSON table row " + index + " is not an object or array");
        });
    }
    if (format === "markdown")
        return rowsToRecords(parseMarkdownTable(text), options);
    const delimiter = format === "tsv" ? "\t" : (options.delimiter ?? ",");
    return rowsToRecords(parseDelimited(text, delimiter), options);
}
function cellText(cell) {
    if (cell === null || cell === undefined)
        return "";
    return String(cell);
}
function formatTable(records, format, options = {}) {
    if (format === "json") {
        const indent = Math.min(8, Math.max(0, Math.floor(options.jsonIndent ?? 2)));
        return JSON.stringify(records, null, indent);
    }
    const headers = [];
    for (const record of records) {
        for (const key of Object.keys(record))
            if (!headers.includes(key))
                headers.push(key);
    }
    if (headers.length === 0)
        return "";
    const headerRow = options.headerRow !== false;
    if (format === "markdown") {
        const escape = (value) => value.replace(/\|/g, "\\|").replace(/\n/g, " ");
        const lines = [];
        lines.push("| " + headers.map(escape).join(" | ") + " |");
        lines.push("| " + headers.map(() => "---").join(" | ") + " |");
        for (const record of records) {
            lines.push("| " + headers.map((h) => escape(cellText(record[h] ?? null))).join(" | ") + " |");
        }
        return lines.join("\n");
    }
    const delimiter = format === "tsv" ? "\t" : (options.delimiter ?? ",");
    const quote = (value) => value.includes(delimiter) || value.includes('"') || value.includes("\n")
        ? '"' + value.replace(/"/g, '""') + '"'
        : value;
    const lines = [];
    if (headerRow)
        lines.push(headers.map(quote).join(delimiter));
    for (const record of records) {
        lines.push(headers.map((h) => quote(cellText(record[h] ?? null))).join(delimiter));
    }
    return lines.join("\n");
}
function convertTable(text, from, to, options = {}) {
    const records = parseTable(text, from, options);
    const columns = [];
    for (const record of records) {
        for (const key of Object.keys(record))
            if (!columns.includes(key))
                columns.push(key);
    }
    return { text: formatTable(records, to, options), rows: records.length, columns, from, to };
}
const ENTITIES = {
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
    mdash: "-", ndash: "-", hellip: "...", copy: "(c)", reg: "(r)", trade: "(tm)",
};
function decodeEntities(text) {
    return text
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
        .replace(/&([a-zA-Z]+);/g, (whole, name) => ENTITIES[name.toLowerCase()] ?? whole);
}
function resolveUrl(url, baseUrl) {
    if (!baseUrl || /^[a-z][a-z0-9+.-]*:/i.test(url))
        return url;
    const base = /^(https?:\/\/[^/?#]+)([^?#]*)/i.exec(baseUrl);
    if (!base)
        return url;
    if (url.startsWith("//"))
        return base[1].split(":")[0] + ":" + url;
    if (url.startsWith("/"))
        return base[1] + url;
    const directory = base[2].slice(0, base[2].lastIndexOf("/") + 1) || "/";
    const segments = (directory + url).split("/");
    const resolved = [];
    for (const segment of segments) {
        if (segment === ".")
            continue;
        if (segment === "..")
            resolved.pop();
        else
            resolved.push(segment);
    }
    return base[1] + resolved.join("/");
}
function extractReadable(html, options = {}) {
    const maxChars = Math.min(200000, Math.max(1000, Math.floor(options.maxChars ?? 30000)));
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, " ").trim() : "";
    const descriptionMatch = /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i.exec(html) ??
        /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i.exec(html);
    const description = descriptionMatch ? decodeEntities(descriptionMatch[1]).trim() : "";
    const links = [];
    const linkPattern = /<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let linkMatch;
    while ((linkMatch = linkPattern.exec(html)) !== null && links.length < 200) {
        const url = linkMatch[1].trim();
        if (!url || url.startsWith("#") || /^javascript:/i.test(url))
            continue;
        const text = decodeEntities(linkMatch[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
        links.push({ text: text || url, url: resolveUrl(url, options.baseUrl) });
    }
    const imageLinks = [];
    const imagePattern = /<img\s[^>]*src=["']([^"']+)["']/gi;
    let imageMatch;
    while ((imageMatch = imagePattern.exec(html)) !== null && imageLinks.length < 100) {
        const url = imageMatch[1].trim();
        if (url && !url.startsWith("data:"))
            imageLinks.push(resolveUrl(url, options.baseUrl));
    }
    let body = html
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<(script|style|noscript|svg|iframe|form|nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, " ")
        .replace(/<head\b[\s\S]*?<\/head>/gi, " ");
    const articleMatch = /<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(body);
    if (articleMatch && articleMatch[2].replace(/<[^>]+>/g, "").trim().length > 200) {
        body = articleMatch[2];
    }
    body = body
        .replace(/<h([1-6])[^>]*>/gi, (_, level) => "\n\n" + "#".repeat(Number(level)) + " ")
        .replace(/<\/h[1-6]>/gi, "\n")
        .replace(/<li[^>]*>/gi, "\n- ")
        .replace(/<\/(p|div|section|article|main|tr|blockquote|pre|ul|ol|table)>/gi, "\n\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, " ");
    let text = decodeEntities(body)
        .split("\n")
        .map((line) => line.replace(/[ \t]+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    const originalLength = text.length;
    let truncated = false;
    if (text.length > maxChars) {
        text = text.slice(0, maxChars) + "\n\n[Truncated at " + maxChars + " characters]";
        truncated = true;
    }
    return {
        title,
        description,
        text,
        links: options.includeLinks ? links : [],
        imageLinks: options.includeImageLinks ? imageLinks : [],
        truncated,
        originalLength,
    };
}
function shellQuote(value) {
    if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(value))
        return value;
    return "'" + value.replace(/'/g, "'\\''") + "'";
}
function checkToken(name, value) {
    if (value === undefined || value === "")
        return undefined;
    if (!/^[A-Za-z0-9_.:+-]+$/.test(value)) {
        throw new Error(name + " must be a plain token like libx264 or 128k, got " + JSON.stringify(value));
    }
    return value;
}
function checkRange(name, value, min, max) {
    if (value === undefined)
        return undefined;
    if (!Number.isFinite(value) || value < min || value > max) {
        throw new Error(name + " must be from " + min + " to " + max + ", got " + value);
    }
    return value;
}
/**
 * Builds one ffmpeg command. Only options the caller set become flags,
 * plus the preset's defining flags, so nothing is silently defaulted.
 * extraArgs is appended verbatim before the output path: it is the
 * caller's own shell text, same trust level as the terminal tool.
 */
function buildFfmpegCommand(options) {
    if (!options.input)
        throw new Error("ffmpeg input path is required");
    if (!options.output)
        throw new Error("ffmpeg output path is required");
    const binary = (options.binary ?? "ffmpeg").trim() || "ffmpeg";
    const parts = [shellQuote(binary)];
    if (options.overwrite)
        parts.push("-y");
    else
        parts.push("-n");
    const start = checkRange("start_seconds", options.startSeconds, 0, 864000);
    const duration = checkRange("duration_seconds", options.durationSeconds, 0.01, 864000);
    const timestamp = checkRange("timestamp_seconds", options.timestampSeconds, 0, 864000);
    const crf = checkRange("crf", options.crf, 0, 51);
    const fps = checkRange("fps", options.fps, 0.01, 240);
    const width = checkRange("width", options.width, 2, 16384);
    const height = checkRange("height", options.height, 2, 16384);
    const videoCodec = checkToken("video_codec", options.videoCodec);
    const audioCodec = checkToken("audio_codec", options.audioCodec);
    const encoderPreset = checkToken("encoder_preset", options.encoderPreset);
    const videoBitrate = checkToken("video_bitrate", options.videoBitrate);
    const audioBitrate = checkToken("audio_bitrate", options.audioBitrate);
    if (options.preset === "thumbnail") {
        parts.push("-ss", String(timestamp ?? 0));
    }
    else if (options.preset === "trim" && start !== undefined) {
        parts.push("-ss", String(start));
    }
    parts.push("-i", shellQuote(options.input));
    if (options.preset === "trim" && duration !== undefined) {
        parts.push("-t", String(duration));
    }
    const scaleFilter = () => {
        if (width === undefined && height === undefined)
            return null;
        const w = width === undefined ? -2 : Math.round(width);
        const h = height === undefined ? -2 : Math.round(height);
        return "scale=" + w + ":" + h;
    };
    switch (options.preset) {
        case "convert":
        case "trim":
        case "resize": {
            if (options.preset === "resize" && width === undefined && height === undefined) {
                throw new Error("resize preset needs width, height, or both");
            }
            const scale = scaleFilter();
            if (scale)
                parts.push("-vf", shellQuote(scale));
            if (fps !== undefined)
                parts.push("-r", String(fps));
            if (videoCodec)
                parts.push("-c:v", videoCodec);
            if (crf !== undefined)
                parts.push("-crf", String(Math.round(crf)));
            if (encoderPreset)
                parts.push("-preset", encoderPreset);
            if (videoBitrate)
                parts.push("-b:v", videoBitrate);
            if (audioCodec)
                parts.push("-c:a", audioCodec);
            if (audioBitrate)
                parts.push("-b:a", audioBitrate);
            break;
        }
        case "extract_audio": {
            parts.push("-vn");
            if (audioCodec)
                parts.push("-c:a", audioCodec);
            if (audioBitrate)
                parts.push("-b:a", audioBitrate);
            break;
        }
        case "gif": {
            const filters = [];
            if (fps !== undefined)
                filters.push("fps=" + fps);
            const scale = scaleFilter();
            if (scale)
                filters.push(scale + ":flags=lanczos");
            if (filters.length > 0)
                parts.push("-vf", shellQuote(filters.join(",")));
            if (duration !== undefined)
                parts.push("-t", String(duration));
            parts.push("-loop", "0");
            break;
        }
        case "thumbnail": {
            const scale = scaleFilter();
            if (scale)
                parts.push("-vf", shellQuote(scale));
            parts.push("-frames:v", "1");
            break;
        }
        case "extract_frames": {
            if (fps !== undefined)
                parts.push("-vf", shellQuote("fps=" + fps));
            break;
        }
        case "custom":
            break;
        default:
            throw new Error("Unknown ffmpeg preset " + JSON.stringify(options.preset));
    }
    if (options.extraArgs && options.extraArgs.trim() !== "") {
        parts.push(options.extraArgs.trim());
    }
    parts.push(shellQuote(options.output));
    return parts.join(" ");
}
function buildFfprobeCommand(binary, input) {
    if (!input)
        throw new Error("ffprobe input path is required");
    const name = (binary ?? "ffprobe").trim() || "ffprobe";
    return [
        shellQuote(name),
        "-v", "error",
        "-show_format",
        "-show_streams",
        "-of", "json",
        shellQuote(input),
    ].join(" ");
}
