"use strict";
/**
 * Android binary XML (AXML) parsing, as used by AndroidManifest.xml and
 * compiled res/*.xml inside an APK, plus the ResStringPool and Res_value
 * typed-value decoding that resources.arsc shares.
 *
 * Chunk types handled: string pool (UTF-8 and UTF-16), resource map,
 * start/end namespace, start/end element, CDATA. Attribute values are
 * decoded by type: string, reference, attribute reference, float,
 * dimension, fraction, int decimal/hex, boolean, and the four color forms.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.i32le = exports.RES_TABLE_LIBRARY_TYPE = exports.RES_TABLE_TYPE_SPEC_TYPE = exports.RES_TABLE_TYPE_TYPE = exports.RES_TABLE_PACKAGE_TYPE = exports.RES_XML_RESOURCE_MAP_TYPE = exports.RES_XML_CDATA_TYPE = exports.RES_XML_END_ELEMENT_TYPE = exports.RES_XML_START_ELEMENT_TYPE = exports.RES_XML_END_NAMESPACE_TYPE = exports.RES_XML_START_NAMESPACE_TYPE = exports.RES_XML_TYPE = exports.RES_TABLE_TYPE = exports.RES_STRING_POOL_TYPE = void 0;
exports.parseStringPool = parseStringPool;
exports.decodeTypedValue = decodeTypedValue;
exports.parseBinaryXml = parseBinaryXml;
exports.renderBinaryXml = renderBinaryXml;
exports.isBinaryXml = isBinaryXml;
const bytes_js_1 = require("./bytes.js");
Object.defineProperty(exports, "i32le", { enumerable: true, get: function () { return bytes_js_1.i32le; } });
exports.RES_STRING_POOL_TYPE = 0x0001;
exports.RES_TABLE_TYPE = 0x0002;
exports.RES_XML_TYPE = 0x0003;
exports.RES_XML_START_NAMESPACE_TYPE = 0x0100;
exports.RES_XML_END_NAMESPACE_TYPE = 0x0101;
exports.RES_XML_START_ELEMENT_TYPE = 0x0102;
exports.RES_XML_END_ELEMENT_TYPE = 0x0103;
exports.RES_XML_CDATA_TYPE = 0x0104;
exports.RES_XML_RESOURCE_MAP_TYPE = 0x0180;
exports.RES_TABLE_PACKAGE_TYPE = 0x0200;
exports.RES_TABLE_TYPE_TYPE = 0x0201;
exports.RES_TABLE_TYPE_SPEC_TYPE = 0x0202;
exports.RES_TABLE_LIBRARY_TYPE = 0x0203;
const UTF8_FLAG = 1 << 8;
function readLength8(data, offset) {
    const first = data[offset];
    if (first & 0x80)
        return { value: ((first & 0x7f) << 8) | data[offset + 1], next: offset + 2 };
    return { value: first, next: offset + 1 };
}
function readLength16(data, offset) {
    const first = (0, bytes_js_1.u16le)(data, offset);
    if (first & 0x8000) {
        return { value: ((first & 0x7fff) << 16) | (0, bytes_js_1.u16le)(data, offset + 2), next: offset + 4 };
    }
    return { value: first, next: offset + 2 };
}
/** Parses a ResStringPool chunk starting at offset. */
function parseStringPool(data, offset) {
    const type = (0, bytes_js_1.u16le)(data, offset);
    if (type !== exports.RES_STRING_POOL_TYPE) {
        throw new Error("Expected string pool chunk at offset " + offset + ", found type 0x" + type.toString(16));
    }
    const headerSize = (0, bytes_js_1.u16le)(data, offset + 2);
    const stringCount = (0, bytes_js_1.u32le)(data, offset + 8);
    const flags = (0, bytes_js_1.u32le)(data, offset + 16);
    const stringsStart = (0, bytes_js_1.u32le)(data, offset + 20);
    const utf8 = (flags & UTF8_FLAG) !== 0;
    const strings = [];
    for (let i = 0; i < stringCount; i++) {
        const relative = (0, bytes_js_1.u32le)(data, offset + headerSize + i * 4);
        const start = offset + stringsStart + relative;
        if (start >= data.length) {
            strings.push("");
            continue;
        }
        if (utf8) {
            // UTF-8 pool: u8/u16 char length, then u8/u16 byte length, then bytes.
            const charLength = readLength8(data, start);
            const byteLength = readLength8(data, charLength.next);
            const bytesStart = byteLength.next;
            strings.push((0, bytes_js_1.utf8Decode)(data.subarray(bytesStart, bytesStart + byteLength.value)));
        }
        else {
            const length = readLength16(data, start);
            let text = "";
            for (let j = 0; j < length.value; j++) {
                text += String.fromCharCode((0, bytes_js_1.u16le)(data, length.next + j * 2));
            }
            strings.push(text);
        }
    }
    return { strings, utf8 };
}
const DIMENSION_UNITS = ["px", "dp", "sp", "pt", "in", "mm"];
const FRACTION_UNITS = ["%", "%p"];
function complexToFloat(data) {
    // Res_value complex: mantissa in the high 24 bits, radix in bits 4-5.
    const mantissa = (data & 0xffffff00) | 0;
    const radix = (data >> 4) & 0x3;
    const multipliers = [1 / 256, 1 / 32768, 1 / 8388608, 1 / 2147483648];
    return mantissa * multipliers[radix];
}
function decodeTypedValue(dataType, data, stringPool) {
    const signed = data | 0;
    switch (dataType) {
        case 0x00: return { dataType, typeName: "null", data, value: "" };
        case 0x01:
            return {
                dataType, typeName: "reference", data, resourceId: data,
                value: "@" + data.toString(16).padStart(8, "0"),
            };
        case 0x02:
            return {
                dataType, typeName: "attribute", data, resourceId: data,
                value: "?" + data.toString(16).padStart(8, "0"),
            };
        case 0x03: {
            const text = stringPool && data < stringPool.strings.length ? stringPool.strings[data] : "";
            return { dataType, typeName: "string", data, value: text };
        }
        case 0x04: {
            const buffer = new DataView(new ArrayBuffer(4));
            buffer.setUint32(0, data);
            return { dataType, typeName: "float", data, value: String(buffer.getFloat32(0)) };
        }
        case 0x05: {
            const unit = DIMENSION_UNITS[data & 0x0f] ?? "unit" + (data & 0x0f);
            return { dataType, typeName: "dimension", data, value: complexToFloat(data) + unit };
        }
        case 0x06: {
            const unit = FRACTION_UNITS[data & 0x0f] ?? "unit" + (data & 0x0f);
            return { dataType, typeName: "fraction", data, value: complexToFloat(data) * 100 + unit };
        }
        case 0x10: return { dataType, typeName: "int-dec", data, value: String(signed) };
        case 0x11: return { dataType, typeName: "int-hex", data, value: "0x" + data.toString(16) };
        case 0x12: return { dataType, typeName: "boolean", data, value: data !== 0 ? "true" : "false" };
        case 0x1c: return { dataType, typeName: "color-argb8", data, value: "#" + data.toString(16).padStart(8, "0") };
        case 0x1d: return { dataType, typeName: "color-rgb8", data, value: "#" + (data & 0xffffff).toString(16).padStart(6, "0") };
        case 0x1e: return { dataType, typeName: "color-argb4", data, value: "#" + (data & 0xffff).toString(16).padStart(4, "0") };
        case 0x1f: return { dataType, typeName: "color-rgb4", data, value: "#" + (data & 0xfff).toString(16).padStart(3, "0") };
        default:
            return { dataType, typeName: "unknown", data, value: "0x" + data.toString(16) + " (type 0x" + dataType.toString(16) + ")" };
    }
}
const NO_INDEX = 0xffffffff;
function poolString(pool, index) {
    if (index === NO_INDEX || index >= pool.strings.length)
        return null;
    return pool.strings[index];
}
/** Parses a whole binary XML document. Throws with the chunk offset on bad input. */
function parseBinaryXml(data) {
    if (data.length < 8)
        throw new Error("Binary XML is too small (" + data.length + " bytes)");
    const fileType = (0, bytes_js_1.u16le)(data, 0);
    if (fileType !== exports.RES_XML_TYPE) {
        throw new Error("Not Android binary XML: chunk type 0x" + fileType.toString(16) +
            " at offset 0, expected 0x0003. Plain text XML is returned as-is by the tools.");
    }
    const fileSize = (0, bytes_js_1.u32le)(data, 4);
    const limit = Math.min(fileSize > 0 ? fileSize : data.length, data.length);
    let pool = { strings: [], utf8: false };
    let resourceMap = [];
    const namespaces = [];
    const prefixByUri = new Map();
    let root = null;
    const stack = [];
    let offset = (0, bytes_js_1.u16le)(data, 2);
    while (offset + 8 <= limit) {
        const chunkType = (0, bytes_js_1.u16le)(data, offset);
        const headerSize = (0, bytes_js_1.u16le)(data, offset + 2);
        const chunkSize = (0, bytes_js_1.u32le)(data, offset + 4);
        if (chunkSize < 8 || offset + chunkSize > limit + 8) {
            throw new Error("Malformed binary XML chunk type 0x" + chunkType.toString(16) + " at offset " + offset);
        }
        if (chunkType === exports.RES_STRING_POOL_TYPE) {
            pool = parseStringPool(data, offset);
        }
        else if (chunkType === exports.RES_XML_RESOURCE_MAP_TYPE) {
            resourceMap = [];
            for (let i = offset + headerSize; i + 4 <= offset + chunkSize; i += 4) {
                resourceMap.push((0, bytes_js_1.u32le)(data, i));
            }
        }
        else if (chunkType === exports.RES_XML_START_NAMESPACE_TYPE) {
            const prefix = poolString(pool, (0, bytes_js_1.u32le)(data, offset + 16)) ?? "";
            const uri = poolString(pool, (0, bytes_js_1.u32le)(data, offset + 20)) ?? "";
            namespaces.push({ prefix, uri });
            if (uri)
                prefixByUri.set(uri, prefix);
        }
        else if (chunkType === exports.RES_XML_START_ELEMENT_TYPE) {
            const lineNumber = (0, bytes_js_1.u32le)(data, offset + 8);
            const namespaceUri = poolString(pool, (0, bytes_js_1.u32le)(data, offset + 16));
            const name = poolString(pool, (0, bytes_js_1.u32le)(data, offset + 20)) ?? "";
            const attributeStart = (0, bytes_js_1.u16le)(data, offset + 24);
            const attributeSize = (0, bytes_js_1.u16le)(data, offset + 26);
            const attributeCount = (0, bytes_js_1.u16le)(data, offset + 28);
            const attributes = [];
            for (let i = 0; i < attributeCount; i++) {
                const at = offset + 16 + attributeStart + i * attributeSize;
                if (at + 20 > offset + chunkSize)
                    break;
                const attrNs = poolString(pool, (0, bytes_js_1.u32le)(data, at));
                const attrNameIndex = (0, bytes_js_1.u32le)(data, at + 4);
                const attrName = poolString(pool, attrNameIndex) ?? "";
                const rawValue = poolString(pool, (0, bytes_js_1.u32le)(data, at + 8));
                // Res_value: size u16, res0 u8, dataType u8, data u32.
                const dataType = data[at + 15];
                const valueData = (0, bytes_js_1.u32le)(data, at + 16);
                const typedValue = decodeTypedValue(dataType, valueData, pool);
                attributes.push({
                    namespaceUri: attrNs,
                    prefix: attrNs ? prefixByUri.get(attrNs) ?? null : null,
                    name: attrName,
                    resourceId: attrNameIndex < resourceMap.length ? resourceMap[attrNameIndex] : null,
                    rawValue,
                    typedValue,
                    value: rawValue !== null ? rawValue : typedValue.value,
                });
            }
            const element = {
                name,
                namespaceUri,
                prefix: namespaceUri ? prefixByUri.get(namespaceUri) ?? null : null,
                attributes,
                children: [],
                text: "",
                lineNumber,
            };
            const parent = stack[stack.length - 1];
            if (parent)
                parent.children.push(element);
            else if (!root)
                root = element;
            stack.push(element);
        }
        else if (chunkType === exports.RES_XML_END_ELEMENT_TYPE) {
            stack.pop();
        }
        else if (chunkType === exports.RES_XML_CDATA_TYPE) {
            const text = poolString(pool, (0, bytes_js_1.u32le)(data, offset + 16));
            const current = stack[stack.length - 1];
            if (current && text)
                current.text += text;
        }
        // End namespace and unknown chunks are skipped by size.
        offset += chunkSize;
    }
    return { root, namespaces, stringPool: pool, resourceMap };
}
function escapeXml(text) {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}
/** Renders a parsed binary XML tree back to readable XML text. */
function renderBinaryXml(doc, options = {}) {
    if (!doc.root)
        return "";
    const indentUnit = options.indent ?? "    ";
    const lines = ['<?xml version="1.0" encoding="utf-8"?>'];
    function attributeText(attr) {
        let value = attr.value;
        if (attr.typedValue.resourceId !== undefined && options.resolveReference) {
            const resolved = options.resolveReference(attr.typedValue.resourceId);
            if (resolved)
                value = resolved;
        }
        const name = attr.prefix ? attr.prefix + ":" + attr.name : attr.name;
        return name + '="' + escapeXml(value) + '"';
    }
    function walk(element, depth, isRoot) {
        const pad = indentUnit.repeat(depth);
        const tag = element.prefix ? element.prefix + ":" + element.name : element.name;
        const attrs = element.attributes.map(attributeText);
        if (isRoot) {
            for (const ns of doc.namespaces) {
                attrs.unshift("xmlns:" + ns.prefix + '="' + escapeXml(ns.uri) + '"');
            }
        }
        const attrText = attrs.length > 0 ? " " + attrs.join(" ") : "";
        const text = element.text.trim();
        if (element.children.length === 0 && !text) {
            lines.push(pad + "<" + tag + attrText + " />");
            return;
        }
        if (element.children.length === 0) {
            lines.push(pad + "<" + tag + attrText + ">" + escapeXml(text) + "</" + tag + ">");
            return;
        }
        lines.push(pad + "<" + tag + attrText + ">");
        if (text)
            lines.push(pad + indentUnit + escapeXml(text));
        for (const child of element.children)
            walk(child, depth + 1, false);
        lines.push(pad + "</" + tag + ">");
    }
    walk(doc.root, 0, true);
    return lines.join("\n");
}
/** True when the bytes look like Android binary XML rather than text XML. */
function isBinaryXml(data) {
    return data.length >= 2 && (0, bytes_js_1.u16le)(data, 0) === exports.RES_XML_TYPE;
}
