/**
 * Tavern character card PNG extraction, pure TypeScript.
 *
 * SillyTavern and compatible tools embed the card JSON, base64 encoded, in a
 * PNG text chunk: keyword "chara" for chara_card_v2 and "ccv3" for
 * chara_card_v3. Operit 1 parsed the tEXt/chara chunk
 * (CharacterCardManager.kt); Operit 3 only accepted JSON files, so the most
 * common card file format could not be imported at all.
 *
 * Supported here: tEXt and uncompressed iTXt chunks, ccv3 preferred over
 * chara, base64 or plain JSON payloads. Compressed text chunks (zTXt, or
 * iTXt with the compression flag set) are reported with a clear error
 * instead of failing as a generic parse error, because this package has no
 * inflate implementation and card writers do not compress these chunks.
 * Chunk CRCs are not verified: several card editors rewrite text chunks
 * without fixing CRCs, and the JSON payload is validated by the caller.
 *
 * The ToolPkg runtime (QuickJS) does not guarantee atob or TextDecoder, so
 * base64 and UTF-8 decoding are implemented here, like voice_studio bytes.ts.
 */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_PNG_BYTES = 1024 * 1024 * 1024;
const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_REVERSE: Record<string, number> = {};
for (let i = 0; i < BASE64_ALPHABET.length; i++) BASE64_REVERSE[BASE64_ALPHABET[i]] = i;

/** Reports whether the bytes start with the PNG signature. */
export function isPngBytes(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  return true;
}

/** Decodes base64, tolerating whitespace and missing padding, rejecting other junk. */
export function decodeBase64(base64: string): Uint8Array {
  const stripped = base64.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (/[^A-Za-z0-9+/=]/.test(stripped)) throw new Error("Invalid base64 in Tavern PNG card chunk");
  const unpadded = stripped.replace(/=+$/, "");
  if (unpadded.length % 4 === 1) throw new Error("Invalid base64 length in Tavern PNG card chunk");
  const clean = unpadded + "=".repeat((4 - (unpadded.length % 4)) % 4);
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_REVERSE[clean[i]];
    const c1 = BASE64_REVERSE[clean[i + 1]];
    const c2 = clean[i + 2] === "=" ? 0 : BASE64_REVERSE[clean[i + 2]];
    const c3 = clean[i + 3] === "=" ? 0 : BASE64_REVERSE[clean[i + 3]];
    if (c0 === undefined || c1 === undefined || c2 === undefined || c3 === undefined) {
      throw new Error("Invalid base64 in Tavern PNG card chunk");
    }
    out.push((c0 << 2) | (c1 >> 4));
    if (clean[i + 2] !== "=") out.push(((c1 & 0x0f) << 4) | (c2 >> 2));
    if (clean[i + 3] !== "=") out.push(((c2 & 0x03) << 6) | c3);
  }
  return new Uint8Array(out);
}

/** Decodes UTF-8 bytes, rejecting invalid sequences instead of mojibake. */
export function decodeUtf8(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i];
    let code: number;
    let extra: number;
    if (b0 < 0x80) { code = b0; extra = 0; }
    else if ((b0 & 0xe0) === 0xc0) { code = b0 & 0x1f; extra = 1; }
    else if ((b0 & 0xf0) === 0xe0) { code = b0 & 0x0f; extra = 2; }
    else if ((b0 & 0xf8) === 0xf0) { code = b0 & 0x07; extra = 3; }
    else throw new Error("Tavern PNG card chunk is not valid UTF-8");
    if (i + extra >= bytes.length && extra > 0) throw new Error("Tavern PNG card chunk is not valid UTF-8");
    for (let j = 1; j <= extra; j++) {
      const b = bytes[i + j];
      if ((b & 0xc0) !== 0x80) throw new Error("Tavern PNG card chunk is not valid UTF-8");
      code = (code << 6) | (b & 0x3f);
    }
    if (extra === 1 && code < 0x80 || extra === 2 && code < 0x800 || extra === 3 && (code < 0x10000 || code > 0x10ffff)) {
      throw new Error("Tavern PNG card chunk is not valid UTF-8");
    }
    i += extra + 1;
    if (code <= 0xffff) out += String.fromCharCode(code);
    else {
      const rest = code - 0x10000;
      out += String.fromCharCode(0xd800 + (rest >> 10), 0xdc00 + (rest & 0x3ff));
    }
  }
  return out;
}

/** Reads one NUL-terminated latin1 field, returning the value and the next offset. */
function readKeyword(data: Uint8Array, start: number): { keyword: string; next: number } | null {
  let end = start;
  while (end < data.length && data[end] !== 0) end++;
  if (end >= data.length) return null;
  let keyword = "";
  for (let i = start; i < end; i++) keyword += String.fromCharCode(data[i]);
  return { keyword, next: end + 1 };
}

/**
 * Extracts the embedded Tavern card JSON from PNG bytes.
 * Throws with the exact reason when the file is not a PNG, has no card
 * chunk, or only has a compressed card chunk.
 */
export function extractTavernCardJson(bytes: Uint8Array): string {
  if (bytes.length > MAX_PNG_BYTES) throw new Error("Tavern PNG file is larger than 1024 MB");
  if (!isPngBytes(bytes)) throw new Error("Not a PNG file: missing PNG signature");
  const found: Record<string, string> = {};
  let compressedCardChunk = false;
  let offset = PNG_SIGNATURE.length;
  while (offset + 8 <= bytes.length) {
    const length = ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
    let type = "";
    for (let i = 0; i < 4; i++) type += String.fromCharCode(bytes[offset + 4 + i]);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) throw new Error(`Truncated PNG chunk ${type}`);
    if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
      const data = bytes.subarray(dataStart, dataEnd);
      const head = readKeyword(data, 0);
      if (head !== null && (head.keyword === "chara" || head.keyword === "ccv3")) {
        if (type === "zTXt") compressedCardChunk = true;
        else if (type === "tEXt") {
          // tEXt text is latin1 by spec, but the card payload is ASCII base64
          // (or plain JSON), so a byte-for-byte read is exact.
          let text = "";
          for (let i = head.next; i < data.length; i++) text += String.fromCharCode(data[i]);
          if (found[head.keyword] === undefined) found[head.keyword] = text;
        } else {
          // iTXt: keyword, compression flag, compression method, language,
          // translated keyword, then UTF-8 text.
          const flag = data[head.next];
          if (flag !== 0) compressedCardChunk = true;
          else {
            const language = readKeyword(data, head.next + 2);
            const translated = language === null ? null : readKeyword(data, language.next);
            if (translated !== null && found[head.keyword] === undefined) {
              found[head.keyword] = decodeUtf8(data.subarray(translated.next));
            }
          }
        }
      }
    }
    if (type === "IEND") break;
    offset = dataEnd + 4;
  }
  const payload = found.ccv3 ?? found.chara;
  if (payload === undefined) {
    if (compressedCardChunk) {
      throw new Error("Tavern PNG card chunk is compressed (zTXt/iTXt), which is not supported. Re-export the card as Tavern JSON, or as a PNG with an uncompressed chara/ccv3 chunk.");
    }
    throw new Error("PNG has no Tavern character card chunk (chara or ccv3). It is a plain image, not a character card.");
  }
  const trimmed = payload.trim();
  if (trimmed.startsWith("{")) return trimmed;
  return decodeUtf8(decodeBase64(trimmed));
}

/**
 * Accepts a PNG card passed as text: a data:image/png;base64 URL or raw
 * base64 PNG (the iVBORw0KGgo prefix every PNG encodes to). Returns the
 * card JSON, or null when the content is not PNG-shaped at all, so JSON
 * imports keep their existing error behavior.
 */
export function tavernCardJsonFromPngText(content: string): string | null {
  const trimmed = content.trim();
  const dataUrl = /^data:image\/png;base64,([\s\S]+)$/i.exec(trimmed);
  if (dataUrl !== null) return extractTavernCardJson(decodeBase64(dataUrl[1]));
  if (/^iVBORw0KGgo/.test(trimmed) && /^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    return extractTavernCardJson(decodeBase64(trimmed));
  }
  return null;
}
