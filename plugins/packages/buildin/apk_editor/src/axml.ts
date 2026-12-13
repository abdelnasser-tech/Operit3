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

import { i32le, u16le, u32le, utf8Decode } from "./bytes.js";

export const RES_STRING_POOL_TYPE = 0x0001;
export const RES_TABLE_TYPE = 0x0002;
export const RES_XML_TYPE = 0x0003;
export const RES_XML_START_NAMESPACE_TYPE = 0x0100;
export const RES_XML_END_NAMESPACE_TYPE = 0x0101;
export const RES_XML_START_ELEMENT_TYPE = 0x0102;
export const RES_XML_END_ELEMENT_TYPE = 0x0103;
export const RES_XML_CDATA_TYPE = 0x0104;
export const RES_XML_RESOURCE_MAP_TYPE = 0x0180;
export const RES_TABLE_PACKAGE_TYPE = 0x0200;
export const RES_TABLE_TYPE_TYPE = 0x0201;
export const RES_TABLE_TYPE_SPEC_TYPE = 0x0202;
export const RES_TABLE_LIBRARY_TYPE = 0x0203;

const UTF8_FLAG = 1 << 8;

export interface StringPool {
  strings: string[];
  utf8: boolean;
}

function readLength8(data: Uint8Array, offset: number): { value: number; next: number } {
  const first = data[offset];
  if (first & 0x80) return { value: ((first & 0x7f) << 8) | data[offset + 1], next: offset + 2 };
  return { value: first, next: offset + 1 };
}

function readLength16(data: Uint8Array, offset: number): { value: number; next: number } {
  const first = u16le(data, offset);
  if (first & 0x8000) {
    return { value: ((first & 0x7fff) << 16) | u16le(data, offset + 2), next: offset + 4 };
  }
  return { value: first, next: offset + 2 };
}

/** Parses a ResStringPool chunk starting at offset. */
export function parseStringPool(data: Uint8Array, offset: number): StringPool {
  const type = u16le(data, offset);
  if (type !== RES_STRING_POOL_TYPE) {
    throw new Error("Expected string pool chunk at offset " + offset + ", found type 0x" + type.toString(16));
  }
  const headerSize = u16le(data, offset + 2);
  const stringCount = u32le(data, offset + 8);
  const flags = u32le(data, offset + 16);
  const stringsStart = u32le(data, offset + 20);
  const utf8 = (flags & UTF8_FLAG) !== 0;
  const strings: string[] = [];
  for (let i = 0; i < stringCount; i++) {
    const relative = u32le(data, offset + headerSize + i * 4);
    const start = offset + stringsStart + relative;
    if (start >= data.length) { strings.push(""); continue; }
    if (utf8) {
      // UTF-8 pool: u8/u16 char length, then u8/u16 byte length, then bytes.
      const charLength = readLength8(data, start);
      const byteLength = readLength8(data, charLength.next);
      const bytesStart = byteLength.next;
      strings.push(utf8Decode(data.subarray(bytesStart, bytesStart + byteLength.value)));
    } else {
      const length = readLength16(data, start);
      let text = "";
      for (let j = 0; j < length.value; j++) {
        text += String.fromCharCode(u16le(data, length.next + j * 2));
      }
      strings.push(text);
    }
  }
  return { strings, utf8 };
}

export type TypedValueType =
  | "null" | "reference" | "attribute" | "string" | "float" | "dimension"
  | "fraction" | "int-dec" | "int-hex" | "boolean" | "color-argb8"
  | "color-rgb8" | "color-argb4" | "color-rgb4" | "unknown";

export interface TypedValue {
  dataType: number;
  typeName: TypedValueType;
  /** Raw 32-bit data word. */
  data: number;
  /** Decoded display value, before any resource resolution. */
  value: string;
  /** Resource id when the type is reference or attribute. */
  resourceId?: number;
}

const DIMENSION_UNITS = ["px", "dp", "sp", "pt", "in", "mm"];
const FRACTION_UNITS = ["%", "%p"];

function complexToFloat(data: number): number {
  // Res_value complex: mantissa in the high 24 bits, radix in bits 4-5.
  const mantissa = (data & 0xffffff00) | 0;
  const radix = (data >> 4) & 0x3;
  const multipliers = [1 / 256, 1 / 32768, 1 / 8388608, 1 / 2147483648];
  return mantissa * multipliers[radix];
}

export function decodeTypedValue(
  dataType: number,
  data: number,
  stringPool: StringPool | null,
): TypedValue {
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

export interface XmlAttribute {
  namespaceUri: string | null;
  /** Prefix bound to the namespace at this point, e.g. android. */
  prefix: string | null;
  name: string;
  /** Android framework attribute id from the resource map, when present. */
  resourceId: number | null;
  rawValue: string | null;
  typedValue: TypedValue;
  /** Display value: raw string when present, else the decoded typed value. */
  value: string;
}

export interface XmlElement {
  name: string;
  namespaceUri: string | null;
  prefix: string | null;
  attributes: XmlAttribute[];
  children: XmlElement[];
  text: string;
  lineNumber: number;
}

export interface BinaryXml {
  root: XmlElement | null;
  namespaces: { prefix: string; uri: string }[];
  stringPool: StringPool;
  resourceMap: number[];
}

const NO_INDEX = 0xffffffff;

function poolString(pool: StringPool, index: number): string | null {
  if (index === NO_INDEX || index >= pool.strings.length) return null;
  return pool.strings[index];
}

/** Parses a whole binary XML document. Throws with the chunk offset on bad input. */
export function parseBinaryXml(data: Uint8Array): BinaryXml {
  if (data.length < 8) throw new Error("Binary XML is too small (" + data.length + " bytes)");
  const fileType = u16le(data, 0);
  if (fileType !== RES_XML_TYPE) {
    throw new Error(
      "Not Android binary XML: chunk type 0x" + fileType.toString(16) +
      " at offset 0, expected 0x0003. Plain text XML is returned as-is by the tools.",
    );
  }
  const fileSize = u32le(data, 4);
  const limit = Math.min(fileSize > 0 ? fileSize : data.length, data.length);

  let pool: StringPool = { strings: [], utf8: false };
  let resourceMap: number[] = [];
  const namespaces: { prefix: string; uri: string }[] = [];
  const prefixByUri = new Map<string, string>();
  let root: XmlElement | null = null;
  const stack: XmlElement[] = [];

  let offset = u16le(data, 2);
  while (offset + 8 <= limit) {
    const chunkType = u16le(data, offset);
    const headerSize = u16le(data, offset + 2);
    const chunkSize = u32le(data, offset + 4);
    if (chunkSize < 8 || offset + chunkSize > limit + 8) {
      throw new Error("Malformed binary XML chunk type 0x" + chunkType.toString(16) + " at offset " + offset);
    }
    if (chunkType === RES_STRING_POOL_TYPE) {
      pool = parseStringPool(data, offset);
    } else if (chunkType === RES_XML_RESOURCE_MAP_TYPE) {
      resourceMap = [];
      for (let i = offset + headerSize; i + 4 <= offset + chunkSize; i += 4) {
        resourceMap.push(u32le(data, i));
      }
    } else if (chunkType === RES_XML_START_NAMESPACE_TYPE) {
      const prefix = poolString(pool, u32le(data, offset + 16)) ?? "";
      const uri = poolString(pool, u32le(data, offset + 20)) ?? "";
      namespaces.push({ prefix, uri });
      if (uri) prefixByUri.set(uri, prefix);
    } else if (chunkType === RES_XML_START_ELEMENT_TYPE) {
      const lineNumber = u32le(data, offset + 8);
      const namespaceUri = poolString(pool, u32le(data, offset + 16));
      const name = poolString(pool, u32le(data, offset + 20)) ?? "";
      const attributeStart = u16le(data, offset + 24);
      const attributeSize = u16le(data, offset + 26);
      const attributeCount = u16le(data, offset + 28);
      const attributes: XmlAttribute[] = [];
      for (let i = 0; i < attributeCount; i++) {
        const at = offset + 16 + attributeStart + i * attributeSize;
        if (at + 20 > offset + chunkSize) break;
        const attrNs = poolString(pool, u32le(data, at));
        const attrNameIndex = u32le(data, at + 4);
        const attrName = poolString(pool, attrNameIndex) ?? "";
        const rawValue = poolString(pool, u32le(data, at + 8));
        // Res_value: size u16, res0 u8, dataType u8, data u32.
        const dataType = data[at + 15];
        const valueData = u32le(data, at + 16);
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
      const element: XmlElement = {
        name,
        namespaceUri,
        prefix: namespaceUri ? prefixByUri.get(namespaceUri) ?? null : null,
        attributes,
        children: [],
        text: "",
        lineNumber,
      };
      const parent = stack[stack.length - 1];
      if (parent) parent.children.push(element);
      else if (!root) root = element;
      stack.push(element);
    } else if (chunkType === RES_XML_END_ELEMENT_TYPE) {
      stack.pop();
    } else if (chunkType === RES_XML_CDATA_TYPE) {
      const text = poolString(pool, u32le(data, offset + 16));
      const current = stack[stack.length - 1];
      if (current && text) current.text += text;
    }
    // End namespace and unknown chunks are skipped by size.
    offset += chunkSize;
  }
  return { root, namespaces, stringPool: pool, resourceMap };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface RenderXmlOptions {
  /** Resolve @7f0a0001 style references to @type/name or the string value. */
  resolveReference?: (resourceId: number) => string | null;
  indent?: string;
}

/** Renders a parsed binary XML tree back to readable XML text. */
export function renderBinaryXml(doc: BinaryXml, options: RenderXmlOptions = {}): string {
  if (!doc.root) return "";
  const indentUnit = options.indent ?? "    ";
  const lines: string[] = ['<?xml version="1.0" encoding="utf-8"?>'];

  function attributeText(attr: XmlAttribute): string {
    let value = attr.value;
    if (attr.typedValue.resourceId !== undefined && options.resolveReference) {
      const resolved = options.resolveReference(attr.typedValue.resourceId);
      if (resolved) value = resolved;
    }
    const name = attr.prefix ? attr.prefix + ":" + attr.name : attr.name;
    return name + '="' + escapeXml(value) + '"';
  }

  function walk(element: XmlElement, depth: number, isRoot: boolean): void {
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
    if (text) lines.push(pad + indentUnit + escapeXml(text));
    for (const child of element.children) walk(child, depth + 1, false);
    lines.push(pad + "</" + tag + ">");
  }

  walk(doc.root, 0, true);
  return lines.join("\n");
}

/** True when the bytes look like Android binary XML rather than text XML. */
export function isBinaryXml(data: Uint8Array): boolean {
  return data.length >= 2 && u16le(data, 0) === RES_XML_TYPE;
}

export { i32le };
