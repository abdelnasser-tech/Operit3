"use strict";
/**
 * Base64 and UTF-8 helpers, pure TypeScript.
 *
 * The ToolPkg runtime (QuickJS) does not guarantee atob/btoa or TextDecoder,
 * so EPUB/ZIP handling and audio base64 use these instead of host globals.
 * Verified against node Buffer in the node tests.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.bytesToBase64 = bytesToBase64;
exports.base64ToBytes = base64ToBytes;
exports.utf8Encode = utf8Encode;
exports.utf8Decode = utf8Decode;
exports.concatBytes = concatBytes;
const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_REVERSE = {};
for (let i = 0; i < BASE64_ALPHABET.length; i++)
    BASE64_REVERSE[BASE64_ALPHABET[i]] = i;
function bytesToBase64(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i];
        const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
        const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        out += BASE64_ALPHABET[b0 >> 2];
        out += BASE64_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)];
        out += i + 1 < bytes.length ? BASE64_ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)] : "=";
        out += i + 2 < bytes.length ? BASE64_ALPHABET[b2 & 0x3f] : "=";
    }
    return out;
}
function base64ToBytes(base64) {
    const stripped = base64.replace(/\s/g, "");
    if (/[^A-Za-z0-9+/=]/.test(stripped))
        throw new Error("Invalid base64: unexpected character");
    const clean = stripped;
    if (clean.length % 4 !== 0)
        throw new Error("Invalid base64: length is not a multiple of 4");
    const out = [];
    for (let i = 0; i < clean.length; i += 4) {
        const c0 = BASE64_REVERSE[clean[i]];
        const c1 = BASE64_REVERSE[clean[i + 1]];
        const c2 = clean[i + 2] === "=" ? 0 : BASE64_REVERSE[clean[i + 2]];
        const c3 = clean[i + 3] === "=" ? 0 : BASE64_REVERSE[clean[i + 3]];
        if (c0 === undefined || c1 === undefined || c2 === undefined || c3 === undefined) {
            throw new Error("Invalid base64: unexpected character");
        }
        out.push((c0 << 2) | (c1 >> 4));
        if (clean[i + 2] !== "=")
            out.push(((c1 & 0x0f) << 4) | (c2 >> 2));
        if (clean[i + 3] !== "=")
            out.push(((c2 & 0x03) << 6) | c3);
    }
    return new Uint8Array(out);
}
function utf8Encode(text) {
    const out = [];
    for (let i = 0; i < text.length; i++) {
        let code = text.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
            const next = text.charCodeAt(i + 1);
            if (next >= 0xdc00 && next <= 0xdfff) {
                code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
                i++;
            }
        }
        if (code < 0x80) {
            out.push(code);
        }
        else if (code < 0x800) {
            out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        }
        else if (code < 0x10000) {
            out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        }
        else {
            out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        }
    }
    return new Uint8Array(out);
}
function utf8Decode(bytes) {
    let out = "";
    let i = 0;
    while (i < bytes.length) {
        const b0 = bytes[i];
        if (b0 < 0x80) {
            out += String.fromCharCode(b0);
            i++;
        }
        else if ((b0 & 0xe0) === 0xc0 && i + 1 < bytes.length) {
            const code = ((b0 & 0x1f) << 6) | (bytes[i + 1] & 0x3f);
            out += String.fromCharCode(code);
            i += 2;
        }
        else if ((b0 & 0xf0) === 0xe0 && i + 2 < bytes.length) {
            const code = ((b0 & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f);
            out += String.fromCharCode(code);
            i += 3;
        }
        else if ((b0 & 0xf8) === 0xf0 && i + 3 < bytes.length) {
            let code = ((b0 & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
            code -= 0x10000;
            out += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff));
            i += 4;
        }
        else {
            out += "\uFFFD";
            i++;
        }
    }
    return out;
}
/** Concatenates byte arrays (used to join MP3 chapter files into one combined file). */
function concatBytes(parts) {
    let total = 0;
    for (const part of parts)
        total += part.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
        out.set(part, offset);
        offset += part.length;
    }
    return out;
}
