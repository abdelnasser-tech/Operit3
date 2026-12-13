"use strict";
/**
 * resources.arsc (ResTable) parsing: global string pool, packages, type
 * and key string pools, type spec and type chunks with their configs, and
 * simple and complex (bag) entries. Enough to list resources, search
 * string values, and resolve @7f0a0001 references from the manifest to
 * @type/name plus the default-config value.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.describeConfig = describeConfig;
exports.parseResourceTable = parseResourceTable;
exports.resolveResource = resolveResource;
exports.resourceIdHex = resourceIdHex;
const bytes_js_1 = require("./bytes.js");
const axml_js_1 = require("./axml.js");
const NO_ENTRY = 0xffffffff;
const FLAG_COMPLEX = 0x0001;
const FLAG_PUBLIC = 0x0002;
const FLAG_WEAK = 0x0004;
const FLAG_OFFSET16 = 0x0008;
const FLAG_SPARSE = 0x0001;
/** Human config qualifiers from a ResTable_config, common fields only. */
function describeConfig(data, offset, size) {
    if (size < 28)
        return "";
    const parts = [];
    const mcc = (0, bytes_js_1.u16le)(data, offset + 4);
    const mnc = (0, bytes_js_1.u16le)(data, offset + 6);
    if (mcc)
        parts.push("mcc" + mcc);
    if (mnc)
        parts.push("mnc" + mnc);
    const language = (0, bytes_js_1.utf8Decode)(data.subarray(offset + 8, offset + 10)).replace(/\0/g, "");
    const country = (0, bytes_js_1.utf8Decode)(data.subarray(offset + 10, offset + 12)).replace(/\0/g, "");
    if (language)
        parts.push(country ? language + "-r" + country : language);
    const orientation = data[offset + 12];
    if (orientation === 1)
        parts.push("port");
    else if (orientation === 2)
        parts.push("land");
    const density = (0, bytes_js_1.u16le)(data, offset + 14);
    const densities = {
        120: "ldpi", 160: "mdpi", 213: "tvdpi", 240: "hdpi", 320: "xhdpi",
        480: "xxhdpi", 640: "xxxhdpi", 0xffff: "anydpi", 0xfffe: "nodpi",
    };
    if (density)
        parts.push(densities[density] ?? density + "dpi");
    const sdkVersion = size >= 32 ? (0, bytes_js_1.u16le)(data, offset + 24) : 0;
    if (sdkVersion)
        parts.push("v" + sdkVersion);
    const uiMode = size >= 32 ? data[offset + 29] : 0;
    if ((uiMode & 0x30) === 0x20)
        parts.push("night");
    else if ((uiMode & 0x30) === 0x10)
        parts.push("notnight");
    const smallestWidth = size >= 32 ? (0, bytes_js_1.u16le)(data, offset + 30) : 0;
    if (smallestWidth)
        parts.push("sw" + smallestWidth + "dp");
    const width = size >= 36 ? (0, bytes_js_1.u16le)(data, offset + 32) : 0;
    if (width)
        parts.push("w" + width + "dp");
    const height = size >= 36 ? (0, bytes_js_1.u16le)(data, offset + 34) : 0;
    if (height)
        parts.push("h" + height + "dp");
    return parts.join("-");
}
function parseTypeChunk(data, offset, chunkSize, ctx, out) {
    const headerSize = (0, bytes_js_1.u16le)(data, offset + 2);
    const typeId = data[offset + 8];
    const flags = data[offset + 9];
    const entryCount = (0, bytes_js_1.u32le)(data, offset + 12);
    const entriesStart = (0, bytes_js_1.u32le)(data, offset + 16);
    const configSize = (0, bytes_js_1.u32le)(data, offset + 20);
    const config = describeConfig(data, offset + 20, configSize);
    const typeName = typeId >= 1 && typeId - 1 < ctx.typePool.strings.length
        ? ctx.typePool.strings[typeId - 1]
        : "type" + typeId;
    const sparse = (flags & FLAG_SPARSE) !== 0;
    const offset16 = (flags & FLAG_OFFSET16) !== 0;
    for (let i = 0; i < entryCount; i++) {
        let entryIndex = i;
        let entryOffset;
        if (sparse) {
            const at = offset + headerSize + i * 4;
            if (at + 4 > offset + chunkSize)
                break;
            entryIndex = (0, bytes_js_1.u16le)(data, at);
            const rawOffset = (0, bytes_js_1.u16le)(data, at + 2);
            if (rawOffset === 0xffff)
                continue;
            entryOffset = rawOffset * 4;
        }
        else if (offset16) {
            const at = offset + headerSize + i * 2;
            if (at + 2 > offset + chunkSize)
                break;
            const rawOffset = (0, bytes_js_1.u16le)(data, at);
            if (rawOffset === 0xffff)
                continue;
            entryOffset = rawOffset * 4;
        }
        else {
            const at = offset + headerSize + i * 4;
            if (at + 4 > offset + chunkSize)
                break;
            entryOffset = (0, bytes_js_1.u32le)(data, at);
            if (entryOffset === NO_ENTRY)
                continue;
        }
        const at = offset + entriesStart + entryOffset;
        if (at + 8 > offset + chunkSize || at + 8 > data.length)
            continue;
        const entrySize = (0, bytes_js_1.u16le)(data, at);
        const entryFlags = (0, bytes_js_1.u16le)(data, at + 2);
        const keyIndex = (0, bytes_js_1.u32le)(data, at + 4);
        const key = keyIndex < ctx.keyPool.strings.length ? ctx.keyPool.strings[keyIndex] : "";
        const id = ((ctx.pkg.id << 24) | (typeId << 16) | entryIndex) >>> 0;
        const isComplex = (entryFlags & FLAG_COMPLEX) !== 0;
        void entrySize;
        void FLAG_PUBLIC;
        void FLAG_WEAK;
        if (isComplex) {
            // ResTable_map_entry: parent u32, count u32, then count maps of
            // name u32 plus Res_value (8 bytes).
            const count = at + 16 <= data.length ? (0, bytes_js_1.u32le)(data, at + 12) : 0;
            const bag = [];
            for (let j = 0; j < count; j++) {
                const mapAt = at + 16 + j * 12;
                if (mapAt + 12 > data.length)
                    break;
                bag.push({
                    name: (0, bytes_js_1.u32le)(data, mapAt),
                    value: (0, axml_js_1.decodeTypedValue)(data[mapAt + 7], (0, bytes_js_1.u32le)(data, mapAt + 8), ctx.globalPool),
                });
            }
            out.push({
                id, packageId: ctx.pkg.id, packageName: ctx.pkg.name, typeId, typeName,
                entryIndex, key, config, isComplex: true, value: null, bag,
            });
        }
        else {
            const valueAt = at + 8;
            if (valueAt + 8 > data.length)
                continue;
            const value = (0, axml_js_1.decodeTypedValue)(data[valueAt + 3], (0, bytes_js_1.u32le)(data, valueAt + 4), ctx.globalPool);
            out.push({
                id, packageId: ctx.pkg.id, packageName: ctx.pkg.name, typeId, typeName,
                entryIndex, key, config, isComplex: false, value, bag: null,
            });
        }
    }
}
function parsePackage(data, offset, chunkSize, globalPool, table) {
    const headerSize = (0, bytes_js_1.u16le)(data, offset + 2);
    const packageId = (0, bytes_js_1.u32le)(data, offset + 8);
    // Package name is 128 UTF-16 code units at offset + 12.
    let name = "";
    for (let i = 0; i < 128; i++) {
        const ch = (0, bytes_js_1.u16le)(data, offset + 12 + i * 2);
        if (ch === 0)
            break;
        name += String.fromCharCode(ch);
    }
    const typeStringsOffset = (0, bytes_js_1.u32le)(data, offset + 268);
    const keyStringsOffset = (0, bytes_js_1.u32le)(data, offset + 276);
    const emptyPool = { strings: [], utf8: false };
    const typePool = typeStringsOffset > 0 && offset + typeStringsOffset < offset + chunkSize
        ? (0, axml_js_1.parseStringPool)(data, offset + typeStringsOffset)
        : emptyPool;
    const keyPool = keyStringsOffset > 0 && offset + keyStringsOffset < offset + chunkSize
        ? (0, axml_js_1.parseStringPool)(data, offset + keyStringsOffset)
        : emptyPool;
    const pkg = {
        id: packageId,
        name,
        typeNames: typePool.strings,
        keyNames: keyPool.strings,
        typeCount: 0,
        entryCount: 0,
    };
    table.packages.push(pkg);
    const before = table.entries.length;
    let child = offset + headerSize;
    const end = offset + chunkSize;
    while (child + 8 <= end && child + 8 <= data.length) {
        const childType = (0, bytes_js_1.u16le)(data, child);
        const childSize = (0, bytes_js_1.u32le)(data, child + 4);
        if (childSize < 8)
            break;
        if (childType === axml_js_1.RES_TABLE_TYPE_TYPE) {
            parseTypeChunk(data, child, childSize, { pkg, typePool, keyPool, globalPool }, table.entries);
        }
        else if (childType === axml_js_1.RES_TABLE_TYPE_SPEC_TYPE) {
            pkg.typeCount++;
        }
        // String pools and library chunks are skipped by size here; the type
        // and key pools were already read through the header offsets.
        child += childSize;
    }
    pkg.entryCount = table.entries.length - before;
}
/** Parses a whole resources.arsc. Throws on a non-ResTable file. */
function parseResourceTable(data) {
    if (data.length < 12)
        throw new Error("resources.arsc is too small (" + data.length + " bytes)");
    const type = (0, bytes_js_1.u16le)(data, 0);
    if (type !== axml_js_1.RES_TABLE_TYPE) {
        throw new Error("Not a resource table: chunk type 0x" + type.toString(16) + ", expected 0x0002");
    }
    const headerSize = (0, bytes_js_1.u16le)(data, 2);
    const fileSize = (0, bytes_js_1.u32le)(data, 4);
    const limit = Math.min(fileSize > 0 ? fileSize : data.length, data.length);
    const table = { packages: [], entries: [], globalStrings: [] };
    let globalPool = { strings: [], utf8: false };
    let offset = headerSize;
    while (offset + 8 <= limit) {
        const chunkType = (0, bytes_js_1.u16le)(data, offset);
        const chunkSize = (0, bytes_js_1.u32le)(data, offset + 4);
        if (chunkSize < 8 || offset + chunkSize > limit + 8) {
            throw new Error("Malformed resource table chunk type 0x" + chunkType.toString(16) + " at offset " + offset);
        }
        if (chunkType === axml_js_1.RES_STRING_POOL_TYPE) {
            globalPool = (0, axml_js_1.parseStringPool)(data, offset);
            table.globalStrings = globalPool.strings;
        }
        else if (chunkType === axml_js_1.RES_TABLE_PACKAGE_TYPE) {
            parsePackage(data, offset, chunkSize, globalPool, table);
        }
        offset += chunkSize;
    }
    return table;
}
/**
 * Resolves a resource id to "@type/key" plus, for string resources, the
 * default-config value. Returns null when the id is not in the table
 * (framework ids 0x01xxxxxx are not in an app table).
 */
function resolveResource(table, resourceId) {
    const matches = table.entries.filter((entry) => entry.id === resourceId);
    if (matches.length === 0)
        return null;
    const preferred = matches.find((entry) => entry.config === "") ?? matches[0];
    const base = "@" + preferred.typeName + "/" + preferred.key;
    if (preferred.value && preferred.value.typeName === "string" && preferred.value.value) {
        return base + " (" + preferred.value.value + ")";
    }
    return base;
}
function resourceIdHex(id) {
    return "0x" + id.toString(16).padStart(8, "0");
}
