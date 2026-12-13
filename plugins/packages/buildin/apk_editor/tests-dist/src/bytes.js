"use strict";
/**
 * Byte helpers for the APK editor inspect slice (com.operit.apk_editor).
 * Pure TypeScript, no dependencies: the ToolPkg runtime has no Node crypto,
 * so CRC32, SHA-1, and SHA-256 are implemented here and verified against
 * node:crypto and known vectors in the node tests.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.u16le = u16le;
exports.u32le = u32le;
exports.i32le = i32le;
exports.u64le = u64le;
exports.bytesEqual = bytesEqual;
exports.hexFromBytes = hexFromBytes;
exports.base64FromBytes = base64FromBytes;
exports.bytesFromBase64 = bytesFromBase64;
exports.utf8Decode = utf8Decode;
exports.utf8Encode = utf8Encode;
exports.crc32 = crc32;
exports.sha256 = sha256;
exports.sha1 = sha1;
function u16le(data, offset) {
    if (offset < 0 || offset + 2 > data.length)
        throw new Error("Read past end of data at offset " + offset);
    return data[offset] | (data[offset + 1] << 8);
}
function u32le(data, offset) {
    if (offset < 0 || offset + 4 > data.length)
        throw new Error("Read past end of data at offset " + offset);
    return (data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16) | (data[offset + 3] << 24)) >>> 0;
}
function i32le(data, offset) {
    return u32le(data, offset) | 0;
}
/** 64-bit little endian as a JS number; throws past the safe integer range. */
function u64le(data, offset) {
    const low = u32le(data, offset);
    const high = u32le(data, offset + 4);
    const value = high * 4294967296 + low;
    if (value > Number.MAX_SAFE_INTEGER)
        throw new Error("64-bit value at offset " + offset + " is too large");
    return value;
}
function bytesEqual(data, offset, expected) {
    if (offset < 0 || offset + expected.length > data.length)
        return false;
    for (let i = 0; i < expected.length; i++)
        if (data[offset + i] !== expected[i])
            return false;
    return true;
}
function hexFromBytes(data, separator = "") {
    let out = "";
    for (let i = 0; i < data.length; i++) {
        if (i > 0)
            out += separator;
        out += data[i].toString(16).padStart(2, "0");
    }
    return out;
}
const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64FromBytes(data) {
    let out = "";
    for (let i = 0; i < data.length; i += 3) {
        const a = data[i];
        const b = i + 1 < data.length ? data[i + 1] : 0;
        const c = i + 2 < data.length ? data[i + 2] : 0;
        out += BASE64_ALPHABET[a >> 2];
        out += BASE64_ALPHABET[((a & 3) << 4) | (b >> 4)];
        out += i + 1 < data.length ? BASE64_ALPHABET[((b & 15) << 2) | (c >> 6)] : "=";
        out += i + 2 < data.length ? BASE64_ALPHABET[c & 63] : "=";
    }
    return out;
}
function bytesFromBase64(text) {
    const clean = text.replace(/\s+/g, "");
    const lookup = new Map();
    for (let i = 0; i < BASE64_ALPHABET.length; i++)
        lookup.set(BASE64_ALPHABET[i], i);
    const out = [];
    let buffer = 0;
    let bits = 0;
    for (const ch of clean) {
        if (ch === "=")
            break;
        const value = lookup.get(ch);
        if (value === undefined)
            throw new Error("Invalid base64 character " + JSON.stringify(ch));
        buffer = (buffer << 6) | value;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push((buffer >> bits) & 0xff);
        }
    }
    return new Uint8Array(out);
}
/** Decodes UTF-8, replacing malformed sequences with U+FFFD like TextDecoder. */
function utf8Decode(data) {
    let out = "";
    let i = 0;
    while (i < data.length) {
        const b0 = data[i];
        if (b0 < 0x80) {
            out += String.fromCharCode(b0);
            i++;
            continue;
        }
        let codePoint;
        let extra;
        if ((b0 & 0xe0) === 0xc0) {
            codePoint = b0 & 0x1f;
            extra = 1;
        }
        else if ((b0 & 0xf0) === 0xe0) {
            codePoint = b0 & 0x0f;
            extra = 2;
        }
        else if ((b0 & 0xf8) === 0xf0) {
            codePoint = b0 & 0x07;
            extra = 3;
        }
        else {
            out += "�";
            i++;
            continue;
        }
        let ok = i + extra < data.length;
        for (let j = 1; j <= extra; j++) {
            const b = data[i + j];
            if ((b & 0xc0) !== 0x80) {
                ok = false;
                break;
            }
            codePoint = (codePoint << 6) | (b & 0x3f);
        }
        if (!ok) {
            out += "�";
            i++;
            continue;
        }
        if (codePoint > 0xffff) {
            const v = codePoint - 0x10000;
            out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
        }
        else {
            out += String.fromCharCode(codePoint);
        }
        i += extra + 1;
    }
    return out;
}
function utf8Encode(text) {
    const out = [];
    for (let i = 0; i < text.length; i++) {
        let codePoint = text.charCodeAt(i);
        if (codePoint >= 0xd800 && codePoint <= 0xdbff && i + 1 < text.length) {
            const low = text.charCodeAt(i + 1);
            if (low >= 0xdc00 && low <= 0xdfff) {
                codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (low - 0xdc00);
                i++;
            }
        }
        if (codePoint < 0x80)
            out.push(codePoint);
        else if (codePoint < 0x800)
            out.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
        else if (codePoint < 0x10000) {
            out.push(0xe0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
        }
        else {
            out.push(0xf0 | (codePoint >> 18), 0x80 | ((codePoint >> 12) & 0x3f), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
        }
    }
    return new Uint8Array(out);
}
// Slicing-by-8 CRC32: whole-APK verification checks hundreds of MB, and
// the byte-at-a-time loop is the bottleneck in a JS runtime.
const CRC_TABLES = (() => {
    const tables = [];
    const first = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        first[n] = c >>> 0;
    }
    tables.push(first);
    for (let t = 1; t < 8; t++) {
        const table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            table[n] = (tables[t - 1][n] >>> 8) ^ first[tables[t - 1][n] & 0xff];
        }
        tables.push(table);
    }
    return tables;
})();
function crc32(data) {
    let crc = 0xffffffff;
    let i = 0;
    const limit = data.length - 8;
    while (i <= limit) {
        const word = (crc ^ (data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24))) >>> 0;
        crc = (CRC_TABLES[7][word & 0xff]
            ^ CRC_TABLES[6][(word >> 8) & 0xff]
            ^ CRC_TABLES[5][(word >> 16) & 0xff]
            ^ CRC_TABLES[4][(word >> 24) & 0xff]
            ^ CRC_TABLES[3][data[i + 4]]
            ^ CRC_TABLES[2][data[i + 5]]
            ^ CRC_TABLES[1][data[i + 6]]
            ^ CRC_TABLES[0][data[i + 7]]) >>> 0;
        i += 8;
    }
    while (i < data.length) {
        crc = CRC_TABLES[0][(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
        i++;
    }
    return (crc ^ 0xffffffff) >>> 0;
}
function rotr(x, n) {
    return ((x >>> n) | (x << (32 - n))) >>> 0;
}
const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
function sha256(data) {
    const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const bitLength = data.length * 8;
    const paddedLength = (((data.length + 9 + 63) >> 6) << 6);
    const msg = new Uint8Array(paddedLength);
    msg.set(data);
    msg[data.length] = 0x80;
    // 64-bit big endian bit length; inputs here are far below 2^32 bits in
    // practice except whole-APK hashing, so write both words properly.
    const high = Math.floor(bitLength / 4294967296);
    const low = bitLength >>> 0;
    msg[paddedLength - 8] = (high >>> 24) & 0xff;
    msg[paddedLength - 7] = (high >>> 16) & 0xff;
    msg[paddedLength - 6] = (high >>> 8) & 0xff;
    msg[paddedLength - 5] = high & 0xff;
    msg[paddedLength - 4] = (low >>> 24) & 0xff;
    msg[paddedLength - 3] = (low >>> 16) & 0xff;
    msg[paddedLength - 2] = (low >>> 8) & 0xff;
    msg[paddedLength - 1] = low & 0xff;
    const w = new Uint32Array(64);
    for (let block = 0; block < paddedLength; block += 64) {
        for (let i = 0; i < 16; i++) {
            const o = block + i * 4;
            w[i] = ((msg[o] << 24) | (msg[o + 1] << 16) | (msg[o + 2] << 8) | msg[o + 3]) >>> 0;
        }
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let [a, b, c, d, e, f, g, hh] = h;
        for (let i = 0; i < 64; i++) {
            const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const temp1 = (hh + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
            const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (s0 + maj) >>> 0;
            hh = g;
            g = f;
            f = e;
            e = (d + temp1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) >>> 0;
        }
        h[0] = (h[0] + a) >>> 0;
        h[1] = (h[1] + b) >>> 0;
        h[2] = (h[2] + c) >>> 0;
        h[3] = (h[3] + d) >>> 0;
        h[4] = (h[4] + e) >>> 0;
        h[5] = (h[5] + f) >>> 0;
        h[6] = (h[6] + g) >>> 0;
        h[7] = (h[7] + hh) >>> 0;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
        out[i * 4] = (h[i] >>> 24) & 0xff;
        out[i * 4 + 1] = (h[i] >>> 16) & 0xff;
        out[i * 4 + 2] = (h[i] >>> 8) & 0xff;
        out[i * 4 + 3] = h[i] & 0xff;
    }
    return out;
}
function sha1(data) {
    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    const bitLength = data.length * 8;
    const paddedLength = (((data.length + 9 + 63) >> 6) << 6);
    const msg = new Uint8Array(paddedLength);
    msg.set(data);
    msg[data.length] = 0x80;
    const high = Math.floor(bitLength / 4294967296);
    const low = bitLength >>> 0;
    msg[paddedLength - 8] = (high >>> 24) & 0xff;
    msg[paddedLength - 7] = (high >>> 16) & 0xff;
    msg[paddedLength - 6] = (high >>> 8) & 0xff;
    msg[paddedLength - 5] = high & 0xff;
    msg[paddedLength - 4] = (low >>> 24) & 0xff;
    msg[paddedLength - 3] = (low >>> 16) & 0xff;
    msg[paddedLength - 2] = (low >>> 8) & 0xff;
    msg[paddedLength - 1] = low & 0xff;
    const w = new Uint32Array(80);
    const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;
    for (let block = 0; block < paddedLength; block += 64) {
        for (let i = 0; i < 16; i++) {
            const o = block + i * 4;
            w[i] = ((msg[o] << 24) | (msg[o + 1] << 16) | (msg[o + 2] << 8) | msg[o + 3]) >>> 0;
        }
        for (let i = 16; i < 80; i++)
            w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
        let a = h0, b = h1, c = h2, d = h3, e = h4;
        for (let i = 0; i < 80; i++) {
            let f, k;
            if (i < 20) {
                f = (b & c) | (~b & d);
                k = 0x5a827999;
            }
            else if (i < 40) {
                f = b ^ c ^ d;
                k = 0x6ed9eba1;
            }
            else if (i < 60) {
                f = (b & c) | (b & d) | (c & d);
                k = 0x8f1bbcdc;
            }
            else {
                f = b ^ c ^ d;
                k = 0xca62c1d6;
            }
            const temp = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
            e = d;
            d = c;
            c = rotl(b, 30);
            b = a;
            a = temp;
        }
        h0 = (h0 + a) >>> 0;
        h1 = (h1 + b) >>> 0;
        h2 = (h2 + c) >>> 0;
        h3 = (h3 + d) >>> 0;
        h4 = (h4 + e) >>> 0;
    }
    const out = new Uint8Array(20);
    [h0, h1, h2, h3, h4].forEach((word, i) => {
        out[i * 4] = (word >>> 24) & 0xff;
        out[i * 4 + 1] = (word >>> 16) & 0xff;
        out[i * 4 + 2] = (word >>> 8) & 0xff;
        out[i * 4 + 3] = word & 0xff;
    });
    return out;
}
