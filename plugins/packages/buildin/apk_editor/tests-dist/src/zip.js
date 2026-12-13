"use strict";
/**
 * ZIP container parsing for APK files: end of central directory (with
 * comment and ZIP64), central directory entries, local headers, extra
 * fields, data descriptors, alignment, and entry extraction (stored and
 * raw deflate). Pure TypeScript, no dependencies.
 *
 * Nothing here trusts declared sizes blindly: extraction refuses entries
 * whose declared uncompressed size is over the caller cap, inflate stops
 * at the declared size, and the CRC is checked before bytes are returned
 * when verifyCrc is on.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.COMPRESSION_METHODS = void 0;
exports.findEndOfCentralDirectory = findEndOfCentralDirectory;
exports.parseZip = parseZip;
exports.extractEntry = extractEntry;
exports.findEntry = findEntry;
exports.globMatch = globMatch;
exports.safeRelativePath = safeRelativePath;
const bytes_js_1 = require("./bytes.js");
const inflate_js_1 = require("./inflate.js");
const EOCD_SIGNATURE = [0x50, 0x4b, 0x05, 0x06];
const ZIP64_EOCD_SIGNATURE = [0x50, 0x4b, 0x06, 0x06];
const ZIP64_LOCATOR_SIGNATURE = [0x50, 0x4b, 0x06, 0x07];
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
exports.COMPRESSION_METHODS = {
    0: "stored", 8: "deflate", 9: "deflate64", 12: "bzip2", 14: "lzma",
    93: "zstd", 95: "xz", 98: "ppmd", 99: "aes",
};
function dosDateTime(date, time) {
    const year = ((date >> 9) & 0x7f) + 1980;
    const month = (date >> 5) & 0x0f;
    const day = date & 0x1f;
    const hour = (time >> 11) & 0x1f;
    const minute = (time >> 5) & 0x3f;
    const second = (time & 0x1f) * 2;
    const pad = (n) => String(n).padStart(2, "0");
    return year + "-" + pad(month) + "-" + pad(day) + "T" + pad(hour) + ":" + pad(minute) + ":" + pad(second);
}
function parseExtraFields(data, offset, length) {
    const fields = [];
    let pos = offset;
    const end = offset + length;
    while (pos + 4 <= end && pos + 4 <= data.length) {
        const id = (0, bytes_js_1.u16le)(data, pos);
        const size = (0, bytes_js_1.u16le)(data, pos + 2);
        const field = { id, size };
        if (id === 0xd935 && size >= 2 && pos + 6 <= data.length) {
            field.alignment = (0, bytes_js_1.u16le)(data, pos + 4);
        }
        fields.push(field);
        pos += 4 + size;
    }
    return fields;
}
function extraFieldData(data, offset, length, wantedId) {
    let pos = offset;
    const end = offset + length;
    while (pos + 4 <= end && pos + 4 <= data.length) {
        const id = (0, bytes_js_1.u16le)(data, pos);
        const size = (0, bytes_js_1.u16le)(data, pos + 2);
        if (id === wantedId)
            return pos + 4;
        pos += 4 + size;
    }
    return -1;
}
/** Finds the end of central directory record, honoring the archive comment. */
function findEndOfCentralDirectory(data) {
    if (data.length < 22)
        throw new Error("File is too small to be a ZIP/APK archive (" + data.length + " bytes)");
    const earliest = Math.max(0, data.length - 22 - 65535);
    for (let pos = data.length - 22; pos >= earliest; pos--) {
        if (!(0, bytes_js_1.bytesEqual)(data, pos, EOCD_SIGNATURE))
            continue;
        const commentLength = (0, bytes_js_1.u16le)(data, pos + 20);
        if (pos + 22 + commentLength === data.length)
            return pos;
    }
    throw new Error("No ZIP end of central directory found; this is not a ZIP/APK archive, or it is truncated");
}
function parseZip(data) {
    const eocd = findEndOfCentralDirectory(data);
    const diskNumber = (0, bytes_js_1.u16le)(data, eocd + 4);
    let entryCount = (0, bytes_js_1.u16le)(data, eocd + 10);
    let centralSize = (0, bytes_js_1.u32le)(data, eocd + 12);
    let centralOffset = (0, bytes_js_1.u32le)(data, eocd + 16);
    const commentLength = (0, bytes_js_1.u16le)(data, eocd + 20);
    const comment = (0, bytes_js_1.utf8Decode)(data.subarray(eocd + 22, eocd + 22 + commentLength));
    let zip64 = false;
    if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
        zip64 = true;
        const locator = eocd - 20;
        if (locator < 0 || !(0, bytes_js_1.bytesEqual)(data, locator, ZIP64_LOCATOR_SIGNATURE)) {
            throw new Error("ZIP64 end of central directory locator is missing");
        }
        const zip64Eocd = (0, bytes_js_1.u64le)(data, locator + 8);
        if (!(0, bytes_js_1.bytesEqual)(data, zip64Eocd, ZIP64_EOCD_SIGNATURE)) {
            throw new Error("ZIP64 end of central directory record is missing at offset " + zip64Eocd);
        }
        entryCount = (0, bytes_js_1.u64le)(data, zip64Eocd + 32);
        centralSize = (0, bytes_js_1.u64le)(data, zip64Eocd + 40);
        centralOffset = (0, bytes_js_1.u64le)(data, zip64Eocd + 48);
    }
    if (centralOffset + centralSize > data.length) {
        throw new Error("Central directory at offset " + centralOffset + " size " + centralSize +
            " runs past the end of the file (" + data.length + " bytes)");
    }
    const entries = [];
    let pos = centralOffset;
    for (let index = 0; index < entryCount; index++) {
        if (pos + 46 > data.length || (0, bytes_js_1.u32le)(data, pos) !== CENTRAL_SIGNATURE) {
            throw new Error("Central directory entry " + index + " is malformed at offset " + pos);
        }
        const versionMadeBy = (0, bytes_js_1.u16le)(data, pos + 4);
        const versionNeeded = (0, bytes_js_1.u16le)(data, pos + 6);
        const flags = (0, bytes_js_1.u16le)(data, pos + 8);
        const method = (0, bytes_js_1.u16le)(data, pos + 10);
        const modTime = (0, bytes_js_1.u16le)(data, pos + 12);
        const modDate = (0, bytes_js_1.u16le)(data, pos + 14);
        const crc = (0, bytes_js_1.u32le)(data, pos + 16);
        let compressedSize = (0, bytes_js_1.u32le)(data, pos + 20);
        let uncompressedSize = (0, bytes_js_1.u32le)(data, pos + 24);
        const nameLength = (0, bytes_js_1.u16le)(data, pos + 28);
        const extraLength = (0, bytes_js_1.u16le)(data, pos + 30);
        const entryCommentLength = (0, bytes_js_1.u16le)(data, pos + 32);
        const externalAttributes = (0, bytes_js_1.u32le)(data, pos + 38);
        let localHeaderOffset = (0, bytes_js_1.u32le)(data, pos + 42);
        const nameStart = pos + 46;
        const name = (0, bytes_js_1.utf8Decode)(data.subarray(nameStart, nameStart + nameLength));
        const extraStart = nameStart + nameLength;
        const extraFields = parseExtraFields(data, extraStart, extraLength);
        const entryComment = (0, bytes_js_1.utf8Decode)(data.subarray(extraStart + extraLength, extraStart + extraLength + entryCommentLength));
        // ZIP64 extra field: values appear in order only for fields set to the
        // 0xffffffff sentinel: uncompressed, compressed, local offset, disk.
        const zip64Data = extraFieldData(data, extraStart, extraLength, 0x0001);
        if (zip64Data >= 0) {
            zip64 = true;
            let cursor = zip64Data;
            if (uncompressedSize === 0xffffffff) {
                uncompressedSize = (0, bytes_js_1.u64le)(data, cursor);
                cursor += 8;
            }
            if (compressedSize === 0xffffffff) {
                compressedSize = (0, bytes_js_1.u64le)(data, cursor);
                cursor += 8;
            }
            if (localHeaderOffset === 0xffffffff) {
                localHeaderOffset = (0, bytes_js_1.u64le)(data, cursor);
                cursor += 8;
            }
        }
        // Local header: name and extra lengths can differ from the central
        // directory (zipalign pads the local extra field), so the data offset
        // must come from the local header, never from the central one.
        let dataOffset = -1;
        let localExtraFields = [];
        if (localHeaderOffset + 30 <= data.length && (0, bytes_js_1.u32le)(data, localHeaderOffset) === LOCAL_SIGNATURE) {
            const localNameLength = (0, bytes_js_1.u16le)(data, localHeaderOffset + 26);
            const localExtraLength = (0, bytes_js_1.u16le)(data, localHeaderOffset + 28);
            dataOffset = localHeaderOffset + 30 + localNameLength + localExtraLength;
            localExtraFields = parseExtraFields(data, localHeaderOffset + 30 + localNameLength, localExtraLength);
        }
        const alignmentField = localExtraFields.find((f) => f.id === 0xd935)?.alignment
            ?? extraFields.find((f) => f.id === 0xd935)?.alignment;
        const alignment = alignmentField && alignmentField > 0 ? alignmentField : 4;
        entries.push({
            name,
            method,
            methodName: exports.COMPRESSION_METHODS[method] ?? "method-" + method,
            flags,
            crc32: crc,
            compressedSize,
            uncompressedSize,
            localHeaderOffset,
            dataOffset,
            isDirectory: name.endsWith("/"),
            encrypted: (flags & 0x0001) !== 0,
            hasDataDescriptor: (flags & 0x0008) !== 0,
            utf8Name: (flags & 0x0800) !== 0,
            versionMadeBy,
            versionNeeded,
            externalAttributes,
            modified: dosDateTime(modDate, modTime),
            comment: entryComment,
            extraFields,
            localExtraFields,
            alignmentPadding: dataOffset >= 0 ? dataOffset % alignment : -1,
        });
        pos = extraStart + extraLength + entryCommentLength;
    }
    const firstLocal = entries.length > 0
        ? Math.min(...entries.map((e) => e.localHeaderOffset))
        : centralOffset;
    return {
        entries,
        comment,
        centralDirectoryOffset: centralOffset,
        centralDirectorySize: centralSize,
        endOfCentralDirectoryOffset: eocd,
        zip64,
        diskNumber,
        prefixBytes: firstLocal,
    };
}
function extractEntry(data, entry, options) {
    if (entry.isDirectory)
        throw new Error("Entry " + entry.name + " is a directory, nothing to extract");
    if (entry.encrypted)
        throw new Error("Entry " + entry.name + " is encrypted; encrypted entries cannot be extracted");
    if (entry.dataOffset < 0) {
        throw new Error("Entry " + entry.name + " has no readable local header at offset " + entry.localHeaderOffset);
    }
    if (entry.uncompressedSize > options.maxBytes) {
        throw new Error("Entry " + entry.name + " is " + entry.uncompressedSize + " bytes uncompressed, over the limit of " +
            options.maxBytes + " bytes; raise max_entry_bytes in APK Editor settings to extract it");
    }
    const compressedEnd = entry.dataOffset + entry.compressedSize;
    if (compressedEnd > data.length) {
        throw new Error("Entry " + entry.name + " data runs past the end of the file (truncated archive)");
    }
    const compressed = data.subarray(entry.dataOffset, compressedEnd);
    let out;
    if (entry.method === 0) {
        out = new Uint8Array(compressed);
    }
    else if (entry.method === 8) {
        out = (0, inflate_js_1.inflateRaw)(compressed, entry.uncompressedSize);
    }
    else {
        throw new Error("Entry " + entry.name + " uses compression method " + entry.method + " (" + entry.methodName +
            "); only stored (0) and deflate (8) can be extracted");
    }
    if (out.length !== entry.uncompressedSize) {
        throw new Error("Entry " + entry.name + " decompressed to " + out.length + " bytes but the central directory declares " +
            entry.uncompressedSize);
    }
    if (options.verifyCrc !== false) {
        const actual = (0, bytes_js_1.crc32)(out);
        if (actual !== entry.crc32) {
            throw new Error("Entry " + entry.name + " CRC32 mismatch: central directory says " +
                entry.crc32.toString(16).padStart(8, "0") + ", extracted data hashes to " +
                actual.toString(16).padStart(8, "0"));
        }
    }
    return out;
}
function findEntry(archive, name) {
    return archive.entries.find((entry) => entry.name === name);
}
/** Glob match with * and ? , case sensitive unless told otherwise. */
function globMatch(pattern, value, caseInsensitive = false) {
    const p = caseInsensitive ? pattern.toLowerCase() : pattern;
    const v = caseInsensitive ? value.toLowerCase() : value;
    let pi = 0;
    let vi = 0;
    let star = -1;
    let starValue = 0;
    while (vi < v.length) {
        if (pi < p.length && (p[pi] === "?" || p[pi] === v[vi])) {
            pi++;
            vi++;
        }
        else if (pi < p.length && p[pi] === "*") {
            star = pi++;
            starValue = vi;
        }
        else if (star >= 0) {
            pi = star + 1;
            vi = ++starValue;
        }
        else
            return false;
    }
    while (pi < p.length && p[pi] === "*")
        pi++;
    return pi === p.length;
}
/**
 * Makes an entry name safe to write under an output directory: rejects
 * absolute paths, drive letters, and any .. segment (zip slip). Returns
 * the cleaned relative path, or null when the name is unsafe.
 */
function safeRelativePath(name) {
    const normalized = name.replace(/\\/g, "/");
    if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized))
        return null;
    const parts = [];
    for (const part of normalized.split("/")) {
        if (part === "" || part === ".")
            continue;
        if (part === "..")
            return null;
        parts.push(part);
    }
    return parts.length > 0 ? parts.join("/") : null;
}
