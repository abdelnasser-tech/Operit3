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

import { bytesEqual, crc32, u16le, u32le, u64le, utf8Decode } from "./bytes.js";
import { inflateRaw } from "./inflate.js";

export interface ZipExtraField {
  id: number;
  size: number;
  /** Alignment in bytes for the Android zipalign extra field (0xd935). */
  alignment?: number;
}

export interface ZipEntry {
  name: string;
  method: number;
  methodName: string;
  flags: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  /** Offset where the entry data starts, after the local header. */
  dataOffset: number;
  isDirectory: boolean;
  encrypted: boolean;
  hasDataDescriptor: boolean;
  utf8Name: boolean;
  versionMadeBy: number;
  versionNeeded: number;
  externalAttributes: number;
  /** DOS date/time from the central directory, as an ISO-like string. */
  modified: string;
  comment: string;
  extraFields: ZipExtraField[];
  localExtraFields: ZipExtraField[];
  /** dataOffset modulo alignment; 0 means aligned. Stored entries only. */
  alignmentPadding: number;
}

export interface ZipArchive {
  entries: ZipEntry[];
  comment: string;
  centralDirectoryOffset: number;
  centralDirectorySize: number;
  endOfCentralDirectoryOffset: number;
  zip64: boolean;
  diskNumber: number;
  /** Bytes before the first local header (self-extracting prefix). */
  prefixBytes: number;
}

const EOCD_SIGNATURE = [0x50, 0x4b, 0x05, 0x06];
const ZIP64_EOCD_SIGNATURE = [0x50, 0x4b, 0x06, 0x06];
const ZIP64_LOCATOR_SIGNATURE = [0x50, 0x4b, 0x06, 0x07];
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

export const COMPRESSION_METHODS: Record<number, string> = {
  0: "stored", 8: "deflate", 9: "deflate64", 12: "bzip2", 14: "lzma",
  93: "zstd", 95: "xz", 98: "ppmd", 99: "aes",
};

function dosDateTime(date: number, time: number): string {
  const year = ((date >> 9) & 0x7f) + 1980;
  const month = (date >> 5) & 0x0f;
  const day = date & 0x1f;
  const hour = (time >> 11) & 0x1f;
  const minute = (time >> 5) & 0x3f;
  const second = (time & 0x1f) * 2;
  const pad = (n: number) => String(n).padStart(2, "0");
  return year + "-" + pad(month) + "-" + pad(day) + "T" + pad(hour) + ":" + pad(minute) + ":" + pad(second);
}

function parseExtraFields(data: Uint8Array, offset: number, length: number): ZipExtraField[] {
  const fields: ZipExtraField[] = [];
  let pos = offset;
  const end = offset + length;
  while (pos + 4 <= end && pos + 4 <= data.length) {
    const id = u16le(data, pos);
    const size = u16le(data, pos + 2);
    const field: ZipExtraField = { id, size };
    if (id === 0xd935 && size >= 2 && pos + 6 <= data.length) {
      field.alignment = u16le(data, pos + 4);
    }
    fields.push(field);
    pos += 4 + size;
  }
  return fields;
}

function extraFieldData(data: Uint8Array, offset: number, length: number, wantedId: number): number {
  let pos = offset;
  const end = offset + length;
  while (pos + 4 <= end && pos + 4 <= data.length) {
    const id = u16le(data, pos);
    const size = u16le(data, pos + 2);
    if (id === wantedId) return pos + 4;
    pos += 4 + size;
  }
  return -1;
}

/** Finds the end of central directory record, honoring the archive comment. */
export function findEndOfCentralDirectory(data: Uint8Array): number {
  if (data.length < 22) throw new Error("File is too small to be a ZIP/APK archive (" + data.length + " bytes)");
  const earliest = Math.max(0, data.length - 22 - 65535);
  for (let pos = data.length - 22; pos >= earliest; pos--) {
    if (!bytesEqual(data, pos, EOCD_SIGNATURE)) continue;
    const commentLength = u16le(data, pos + 20);
    if (pos + 22 + commentLength === data.length) return pos;
  }
  throw new Error("No ZIP end of central directory found; this is not a ZIP/APK archive, or it is truncated");
}

export function parseZip(data: Uint8Array): ZipArchive {
  const eocd = findEndOfCentralDirectory(data);
  const diskNumber = u16le(data, eocd + 4);
  let entryCount = u16le(data, eocd + 10);
  let centralSize = u32le(data, eocd + 12);
  let centralOffset = u32le(data, eocd + 16);
  const commentLength = u16le(data, eocd + 20);
  const comment = utf8Decode(data.subarray(eocd + 22, eocd + 22 + commentLength));
  let zip64 = false;

  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    zip64 = true;
    const locator = eocd - 20;
    if (locator < 0 || !bytesEqual(data, locator, ZIP64_LOCATOR_SIGNATURE)) {
      throw new Error("ZIP64 end of central directory locator is missing");
    }
    const zip64Eocd = u64le(data, locator + 8);
    if (!bytesEqual(data, zip64Eocd, ZIP64_EOCD_SIGNATURE)) {
      throw new Error("ZIP64 end of central directory record is missing at offset " + zip64Eocd);
    }
    entryCount = u64le(data, zip64Eocd + 32);
    centralSize = u64le(data, zip64Eocd + 40);
    centralOffset = u64le(data, zip64Eocd + 48);
  }
  if (centralOffset + centralSize > data.length) {
    throw new Error(
      "Central directory at offset " + centralOffset + " size " + centralSize +
      " runs past the end of the file (" + data.length + " bytes)",
    );
  }

  const entries: ZipEntry[] = [];
  let pos = centralOffset;
  for (let index = 0; index < entryCount; index++) {
    if (pos + 46 > data.length || u32le(data, pos) !== CENTRAL_SIGNATURE) {
      throw new Error("Central directory entry " + index + " is malformed at offset " + pos);
    }
    const versionMadeBy = u16le(data, pos + 4);
    const versionNeeded = u16le(data, pos + 6);
    const flags = u16le(data, pos + 8);
    const method = u16le(data, pos + 10);
    const modTime = u16le(data, pos + 12);
    const modDate = u16le(data, pos + 14);
    const crc = u32le(data, pos + 16);
    let compressedSize = u32le(data, pos + 20);
    let uncompressedSize = u32le(data, pos + 24);
    const nameLength = u16le(data, pos + 28);
    const extraLength = u16le(data, pos + 30);
    const entryCommentLength = u16le(data, pos + 32);
    const externalAttributes = u32le(data, pos + 38);
    let localHeaderOffset = u32le(data, pos + 42);
    const nameStart = pos + 46;
    const name = utf8Decode(data.subarray(nameStart, nameStart + nameLength));
    const extraStart = nameStart + nameLength;
    const extraFields = parseExtraFields(data, extraStart, extraLength);
    const entryComment = utf8Decode(
      data.subarray(extraStart + extraLength, extraStart + extraLength + entryCommentLength),
    );

    // ZIP64 extra field: values appear in order only for fields set to the
    // 0xffffffff sentinel: uncompressed, compressed, local offset, disk.
    const zip64Data = extraFieldData(data, extraStart, extraLength, 0x0001);
    if (zip64Data >= 0) {
      zip64 = true;
      let cursor = zip64Data;
      if (uncompressedSize === 0xffffffff) { uncompressedSize = u64le(data, cursor); cursor += 8; }
      if (compressedSize === 0xffffffff) { compressedSize = u64le(data, cursor); cursor += 8; }
      if (localHeaderOffset === 0xffffffff) { localHeaderOffset = u64le(data, cursor); cursor += 8; }
    }

    // Local header: name and extra lengths can differ from the central
    // directory (zipalign pads the local extra field), so the data offset
    // must come from the local header, never from the central one.
    let dataOffset = -1;
    let localExtraFields: ZipExtraField[] = [];
    if (localHeaderOffset + 30 <= data.length && u32le(data, localHeaderOffset) === LOCAL_SIGNATURE) {
      const localNameLength = u16le(data, localHeaderOffset + 26);
      const localExtraLength = u16le(data, localHeaderOffset + 28);
      dataOffset = localHeaderOffset + 30 + localNameLength + localExtraLength;
      localExtraFields = parseExtraFields(
        data, localHeaderOffset + 30 + localNameLength, localExtraLength,
      );
    }

    const alignmentField = localExtraFields.find((f) => f.id === 0xd935)?.alignment
      ?? extraFields.find((f) => f.id === 0xd935)?.alignment;
    const alignment = alignmentField && alignmentField > 0 ? alignmentField : 4;

    entries.push({
      name,
      method,
      methodName: COMPRESSION_METHODS[method] ?? "method-" + method,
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

export interface ExtractOptions {
  /** Refuse entries whose declared uncompressed size exceeds this. */
  maxBytes: number;
  /** Check the CRC32 after decompression. Default true. */
  verifyCrc?: boolean;
}

export function extractEntry(data: Uint8Array, entry: ZipEntry, options: ExtractOptions): Uint8Array {
  if (entry.isDirectory) throw new Error("Entry " + entry.name + " is a directory, nothing to extract");
  if (entry.encrypted) throw new Error("Entry " + entry.name + " is encrypted; encrypted entries cannot be extracted");
  if (entry.dataOffset < 0) {
    throw new Error("Entry " + entry.name + " has no readable local header at offset " + entry.localHeaderOffset);
  }
  if (entry.uncompressedSize > options.maxBytes) {
    throw new Error(
      "Entry " + entry.name + " is " + entry.uncompressedSize + " bytes uncompressed, over the limit of " +
      options.maxBytes + " bytes; raise max_entry_bytes in APK Editor settings to extract it",
    );
  }
  const compressedEnd = entry.dataOffset + entry.compressedSize;
  if (compressedEnd > data.length) {
    throw new Error("Entry " + entry.name + " data runs past the end of the file (truncated archive)");
  }
  const compressed = data.subarray(entry.dataOffset, compressedEnd);
  let out: Uint8Array;
  if (entry.method === 0) {
    out = new Uint8Array(compressed);
  } else if (entry.method === 8) {
    out = inflateRaw(compressed, entry.uncompressedSize);
  } else {
    throw new Error(
      "Entry " + entry.name + " uses compression method " + entry.method + " (" + entry.methodName +
      "); only stored (0) and deflate (8) can be extracted",
    );
  }
  if (out.length !== entry.uncompressedSize) {
    throw new Error(
      "Entry " + entry.name + " decompressed to " + out.length + " bytes but the central directory declares " +
      entry.uncompressedSize,
    );
  }
  if (options.verifyCrc !== false) {
    const actual = crc32(out);
    if (actual !== entry.crc32) {
      throw new Error(
        "Entry " + entry.name + " CRC32 mismatch: central directory says " +
        entry.crc32.toString(16).padStart(8, "0") + ", extracted data hashes to " +
        actual.toString(16).padStart(8, "0"),
      );
    }
  }
  return out;
}

export function findEntry(archive: ZipArchive, name: string): ZipEntry | undefined {
  return archive.entries.find((entry) => entry.name === name);
}

/** Glob match with * and ? , case sensitive unless told otherwise. */
export function globMatch(pattern: string, value: string, caseInsensitive = false): boolean {
  const p = caseInsensitive ? pattern.toLowerCase() : pattern;
  const v = caseInsensitive ? value.toLowerCase() : value;
  let pi = 0;
  let vi = 0;
  let star = -1;
  let starValue = 0;
  while (vi < v.length) {
    if (pi < p.length && (p[pi] === "?" || p[pi] === v[vi])) { pi++; vi++; }
    else if (pi < p.length && p[pi] === "*") { star = pi++; starValue = vi; }
    else if (star >= 0) { pi = star + 1; vi = ++starValue; }
    else return false;
  }
  while (pi < p.length && p[pi] === "*") pi++;
  return pi === p.length;
}

/**
 * Makes an entry name safe to write under an output directory: rejects
 * absolute paths, drive letters, and any .. segment (zip slip). Returns
 * the cleaned relative path, or null when the name is unsafe.
 */
export function safeRelativePath(name: string): string | null {
  const normalized = name.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) return null;
  const parts: string[] = [];
  for (const part of normalized.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") return null;
    parts.push(part);
  }
  return parts.length > 0 ? parts.join("/") : null;
}
