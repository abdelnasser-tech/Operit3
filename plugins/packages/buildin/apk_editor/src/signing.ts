/**
 * APK signing info: the APK Signing Block (v2, v3, v3.1, dependency info,
 * padding), v1 JAR signing files under META-INF, and X.509 certificate
 * parsing (subject, issuer, serial, validity, signature and public key
 * algorithms, SHA-1 and SHA-256 fingerprints).
 *
 * This reports what is present and who signed. It does not verify the
 * v2/v3 content digests over the whole APK; apk_verify covers zip CRCs
 * and v1 manifest digests, and says so plainly.
 */

import { bytesEqual, hexFromBytes, sha1, sha256, u32le, u64le, utf8Decode } from "./bytes.js";
import { findEndOfCentralDirectory, type ZipArchive } from "./zip.js";

export interface CertificateInfo {
  subject: string;
  issuer: string;
  serialHex: string;
  notBefore: string;
  notAfter: string;
  signatureAlgorithm: string;
  publicKeyAlgorithm: string;
  /** RSA modulus bits, or EC curve name, when recognizable. */
  publicKeyDetail: string;
  sha256Fingerprint: string;
  sha1Fingerprint: string;
  derSize: number;
}

export interface SignerInfo {
  scheme: "v2" | "v3" | "v3.1";
  digests: { algorithmId: number; algorithm: string; digestHex: string }[];
  certificates: CertificateInfo[];
  /** v3 and v3.1 only. */
  minSdk?: number;
  maxSdk?: number;
  additionalAttributes: { id: number; size: number }[];
}

export interface SigningBlockInfo {
  present: boolean;
  offset: number;
  size: number;
  pairs: { id: number; idHex: string; name: string; size: number }[];
  signers: SignerInfo[];
  errors: string[];
}

const SIGNING_BLOCK_MAGIC = [
  0x41, 0x50, 0x4b, 0x20, 0x53, 0x69, 0x67, 0x20,
  0x42, 0x6c, 0x6f, 0x63, 0x6b, 0x20, 0x34, 0x32,
]; // "APK Sig Block 42"

const PAIR_NAMES: Record<number, string> = {
  0x7109871a: "v2 signature",
  0xf05368c0: "v3 signature",
  0x1b93ad61: "v3.1 signature",
  0x6dff800d: "dependency info",
  0x42726577: "padding",
  0x504b4453: "verity padding",
};

const DIGEST_ALGORITHMS: Record<number, string> = {
  0x0101: "RSASSA-PSS with SHA2-256",
  0x0102: "RSASSA-PSS with SHA2-512",
  0x0103: "RSASSA-PKCS1-v1_5 with SHA2-256",
  0x0104: "RSASSA-PKCS1-v1_5 with SHA2-512",
  0x0201: "ECDSA with SHA2-256",
  0x0202: "ECDSA with SHA2-512",
  0x0301: "DSA with SHA2-256",
};

/* ---------- DER / X.509 ---------- */

interface DerNode {
  tag: number;
  constructed: boolean;
  /** Offset of the tag byte. */
  start: number;
  /** Offset of the content. */
  contentStart: number;
  contentLength: number;
  /** Offset just past the whole TLV. */
  end: number;
}

function readDer(data: Uint8Array, offset: number): DerNode {
  if (offset >= data.length) throw new Error("DER read past end at offset " + offset);
  const tag = data[offset];
  let pos = offset + 1;
  if ((tag & 0x1f) === 0x1f) {
    // Multi-byte tag number, not used in certificates, skip its bytes.
    while (pos < data.length && (data[pos] & 0x80) !== 0) pos++;
    pos++;
  }
  if (pos >= data.length) throw new Error("Truncated DER length at offset " + offset);
  const firstLength = data[pos++];
  let contentLength: number;
  if ((firstLength & 0x80) === 0) {
    contentLength = firstLength;
  } else {
    const lengthBytes = firstLength & 0x7f;
    if (lengthBytes === 0 || lengthBytes > 4 || pos + lengthBytes > data.length) {
      throw new Error("Unsupported DER length at offset " + offset);
    }
    contentLength = 0;
    for (let i = 0; i < lengthBytes; i++) contentLength = contentLength * 256 + data[pos++];
  }
  const end = pos + contentLength;
  if (end > data.length) throw new Error("DER value at offset " + offset + " runs past the end");
  return { tag, constructed: (tag & 0x20) !== 0, start: offset, contentStart: pos, contentLength, end };
}

function derChildren(data: Uint8Array, node: DerNode): DerNode[] {
  const children: DerNode[] = [];
  let pos = node.contentStart;
  while (pos < node.end) {
    const child = readDer(data, pos);
    children.push(child);
    pos = child.end;
  }
  return children;
}

function decodeOid(data: Uint8Array, node: DerNode): string {
  const bytes = data.subarray(node.contentStart, node.end);
  if (bytes.length === 0) return "";
  const parts = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let value = 0;
  for (let i = 1; i < bytes.length; i++) {
    value = value * 128 + (bytes[i] & 0x7f);
    if ((bytes[i] & 0x80) === 0) { parts.push(value); value = 0; }
  }
  return parts.join(".");
}

const OID_NAMES: Record<string, string> = {
  "1.2.840.113549.1.1.1": "RSA",
  "1.2.840.113549.1.1.5": "SHA1withRSA",
  "1.2.840.113549.1.1.11": "SHA256withRSA",
  "1.2.840.113549.1.1.12": "SHA384withRSA",
  "1.2.840.113549.1.1.13": "SHA512withRSA",
  "1.2.840.113549.1.1.14": "SHA224withRSA",
  "1.2.840.113549.1.1.10": "RSASSA-PSS",
  "1.2.840.10045.2.1": "EC",
  "1.2.840.10045.4.1": "ECDSAwithSHA1",
  "1.2.840.10045.4.3.1": "ECDSAwithSHA224",
  "1.2.840.10045.4.3.2": "ECDSAwithSHA256",
  "1.2.840.10045.4.3.3": "ECDSAwithSHA384",
  "1.2.840.10045.4.3.4": "ECDSAwithSHA512",
  "1.2.840.10040.4.1": "DSA",
  "1.2.840.10040.4.3": "DSAwithSHA1",
  "2.16.840.1.101.3.4.3.2": "DSAwithSHA256",
  "1.3.101.112": "Ed25519",
  "1.3.101.113": "Ed448",
  "1.2.840.10045.3.1.7": "P-256",
  "1.3.132.0.34": "P-384",
  "1.3.132.0.35": "P-521",
};

const RDN_NAMES: Record<string, string> = {
  "2.5.4.3": "CN", "2.5.4.4": "SN", "2.5.4.5": "serialNumber",
  "2.5.4.6": "C", "2.5.4.7": "L", "2.5.4.8": "ST", "2.5.4.9": "street",
  "2.5.4.10": "O", "2.5.4.11": "OU", "2.5.4.12": "title",
  "2.5.4.17": "postalCode", "2.5.4.42": "GN",
  "1.2.840.113549.1.9.1": "emailAddress",
  "0.9.2342.19200300.100.1.25": "DC",
  "0.9.2342.19200300.100.1.1": "UID",
};

function decodeDerString(data: Uint8Array, node: DerNode): string {
  const bytes = data.subarray(node.contentStart, node.end);
  if (node.tag === 0x1e) { // BMPString, UTF-16BE
    let text = "";
    for (let i = 0; i + 1 < bytes.length; i += 2) text += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    return text;
  }
  if (node.tag === 0x14) { // TeletexString, treat as latin1
    let text = "";
    for (const b of bytes) text += String.fromCharCode(b);
    return text;
  }
  return utf8Decode(bytes);
}

function decodeName(data: Uint8Array, node: DerNode): string {
  const parts: string[] = [];
  for (const rdn of derChildren(data, node)) {
    for (const atv of derChildren(data, rdn)) {
      const pair = derChildren(data, atv);
      if (pair.length < 2) continue;
      const oid = decodeOid(data, pair[0]);
      parts.push((RDN_NAMES[oid] ?? oid) + "=" + decodeDerString(data, pair[1]));
    }
  }
  return parts.join(", ");
}

function decodeTime(data: Uint8Array, node: DerNode): string {
  const text = utf8Decode(data.subarray(node.contentStart, node.end));
  // UTCTime YYMMDDHHMMSSZ, GeneralizedTime YYYYMMDDHHMMSSZ.
  const pattern = node.tag === 0x18
    ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/
    : /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/;
  const match = pattern.exec(text);
  if (!match) return text;
  let year = parseInt(match[1], 10);
  if (match[1].length === 2) year += year < 50 ? 2000 : 1900;
  return year + "-" + match[2] + "-" + match[3] + "T" + match[4] + ":" + match[5] + ":" + match[6] + "Z";
}

/** Parses one X.509 certificate in DER form. */
export function parseCertificate(der: Uint8Array): CertificateInfo {
  const cert = readDer(der, 0);
  const parts = derChildren(der, cert);
  if (parts.length < 3) throw new Error("Certificate has " + parts.length + " top level parts, expected 3");
  const tbs = derChildren(der, parts[0]);
  let index = 0;
  if (tbs[0] && (tbs[0].tag & 0xe0) === 0xa0) index = 1; // [0] version
  const serial = tbs[index++];
  const signature = tbs[index++];
  const issuer = tbs[index++];
  const validity = tbs[index++];
  const subject = tbs[index++];
  const spki = tbs[index++];

  const validityTimes = derChildren(der, validity);
  const signatureOid = decodeOid(der, derChildren(der, signature)[0]);
  const spkiParts = derChildren(der, spki);
  const keyOid = decodeOid(der, derChildren(der, spkiParts[0])[0]);

  let publicKeyDetail = "";
  try {
    if (keyOid === "1.2.840.113549.1.1.1" && spkiParts[1]) {
      // BIT STRING wrapping RSAPublicKey SEQUENCE of modulus, exponent.
      const bitString = spkiParts[1];
      const rsaKey = readDer(der, bitString.contentStart + 1);
      const modulus = derChildren(der, rsaKey)[0];
      let modulusBytes = der.subarray(modulus.contentStart, modulus.end);
      while (modulusBytes.length > 1 && modulusBytes[0] === 0) modulusBytes = modulusBytes.subarray(1);
      const leadingBits = modulusBytes.length > 0 ? 8 - Math.floor(Math.log2(modulusBytes[0])) - 1 : 0;
      publicKeyDetail = (modulusBytes.length * 8 - leadingBits) + " bit";
    } else if (keyOid === "1.2.840.10045.2.1") {
      const params = derChildren(der, spkiParts[0])[1];
      if (params && params.tag === 0x06) {
        const curveOid = decodeOid(der, params);
        publicKeyDetail = OID_NAMES[curveOid] ?? curveOid;
      }
    }
  } catch {
    publicKeyDetail = "";
  }

  return {
    subject: decodeName(der, subject),
    issuer: decodeName(der, issuer),
    serialHex: hexFromBytes(der.subarray(serial.contentStart, serial.end)),
    notBefore: validityTimes[0] ? decodeTime(der, validityTimes[0]) : "",
    notAfter: validityTimes[1] ? decodeTime(der, validityTimes[1]) : "",
    signatureAlgorithm: OID_NAMES[signatureOid] ?? signatureOid,
    publicKeyAlgorithm: OID_NAMES[keyOid] ?? keyOid,
    publicKeyDetail,
    sha256Fingerprint: hexFromBytes(sha256(der), ":"),
    sha1Fingerprint: hexFromBytes(sha1(der), ":"),
    derSize: der.length,
  };
}

/* ---------- APK Signing Block ---------- */

function readLengthPrefixed(data: Uint8Array, offset: number, end: number): { start: number; end: number; next: number } {
  if (offset + 4 > end) throw new Error("Length prefixed field runs past its container at offset " + offset);
  const length = u32le(data, offset);
  const start = offset + 4;
  if (start + length > end) throw new Error("Length prefixed field at offset " + offset + " is truncated");
  return { start, end: start + length, next: start + length };
}

/**
 * Real apksigner output wraps the signer content in one more
 * length-prefixed layer than the spec summary suggests, and wraps each
 * digest record the same way. Verified against a signed APK on disk:
 * signer LP, inner LP spanning the whole signer, then signed data,
 * signatures, and public key. Unwrap a layer only when it spans its
 * whole container, so both forms parse.
 */
function unwrapSpanningLayer(
  data: Uint8Array,
  start: number,
  end: number,
): { start: number; end: number } {
  if (start + 4 <= end && u32le(data, start) === end - start - 4) {
    return { start: start + 4, end };
  }
  return { start, end };
}

function parseSigner(
  data: Uint8Array,
  start: number,
  end: number,
  scheme: SignerInfo["scheme"],
): SignerInfo {
  // Signer: length-prefixed signed data, length-prefixed signatures,
  // length-prefixed public key. Signed data: digests sequence, certificates
  // sequence, then v3 min/max SDK, then additional attributes sequence.
  const signer = unwrapSpanningLayer(data, start, end);
  const signedData = readLengthPrefixed(data, signer.start, signer.end);
  const digestsSeq = readLengthPrefixed(data, signedData.start, signedData.end);
  const digests: SignerInfo["digests"] = [];
  let pos = digestsSeq.start;
  while (pos < digestsSeq.end) {
    const digestEntry = readLengthPrefixed(data, pos, digestsSeq.end);
    const digest = unwrapSpanningLayer(data, digestEntry.start, digestEntry.end);
    const algorithmId = u32le(data, digest.start);
    const digestBytes = readLengthPrefixed(data, digest.start + 4, digest.end);
    digests.push({
      algorithmId,
      algorithm: DIGEST_ALGORITHMS[algorithmId] ?? "algorithm 0x" + algorithmId.toString(16),
      digestHex: hexFromBytes(data.subarray(digestBytes.start, digestBytes.end)),
    });
    pos = digestEntry.next;
  }

  const certsSeq = readLengthPrefixed(data, digestsSeq.next, signedData.end);
  const certificates: CertificateInfo[] = [];
  pos = certsSeq.start;
  while (pos < certsSeq.end) {
    const cert = readLengthPrefixed(data, pos, certsSeq.end);
    certificates.push(parseCertificate(data.subarray(cert.start, cert.end)));
    pos = cert.next;
  }

  let cursor = certsSeq.next;
  let minSdk: number | undefined;
  let maxSdk: number | undefined;
  if (scheme !== "v2") {
    minSdk = u32le(data, cursor);
    maxSdk = u32le(data, cursor + 4);
    cursor += 8;
  }
  const attributes: SignerInfo["additionalAttributes"] = [];
  if (cursor + 4 <= signedData.end) {
    const attrsSeq = readLengthPrefixed(data, cursor, signedData.end);
    pos = attrsSeq.start;
    while (pos < attrsSeq.end) {
      const attr = readLengthPrefixed(data, pos, attrsSeq.end);
      attributes.push({ id: u32le(data, attr.start), size: attr.end - attr.start - 4 });
      pos = attr.next;
    }
  }
  return { scheme, digests, certificates, minSdk, maxSdk, additionalAttributes: attributes };
}

function parseSigners(
  data: Uint8Array,
  start: number,
  end: number,
  scheme: SignerInfo["scheme"],
  out: SignerInfo[],
  errors: string[],
): void {
  let pos = start;
  while (pos < end) {
    try {
      const signer = readLengthPrefixed(data, pos, end);
      out.push(parseSigner(data, signer.start, signer.end, scheme));
      pos = signer.next;
    } catch (error) {
      errors.push(scheme + " signer at offset " + pos + ": " + (error instanceof Error ? error.message : String(error)));
      break;
    }
  }
}

/** Locates and parses the APK Signing Block, when one is present. */
export function parseSigningBlock(data: Uint8Array, archive?: ZipArchive): SigningBlockInfo {
  const empty: SigningBlockInfo = { present: false, offset: -1, size: 0, pairs: [], signers: [], errors: [] };
  const centralOffset = archive ? archive.centralDirectoryOffset : (() => {
    const eocd = findEndOfCentralDirectory(data);
    return u32le(data, eocd + 16);
  })();
  // Footer: size u64, magic 16 bytes, immediately before the central directory.
  const footer = centralOffset - 24;
  if (footer < 0 || !bytesEqual(data, footer + 8, SIGNING_BLOCK_MAGIC)) return empty;
  const blockSize = u64le(data, footer);
  const blockStart = centralOffset - blockSize - 8;
  if (blockStart < 0) {
    return { ...empty, present: true, errors: ["Signing block size " + blockSize + " runs before the start of the file"] };
  }
  const leadingSize = u64le(data, blockStart);
  const info: SigningBlockInfo = {
    present: true,
    offset: blockStart,
    size: blockSize + 8,
    pairs: [],
    signers: [],
    errors: [],
  };
  if (leadingSize !== blockSize) {
    info.errors.push("Signing block leading size " + leadingSize + " does not match footer size " + blockSize);
  }
  let pos = blockStart + 8;
  const pairsEnd = footer;
  while (pos + 12 <= pairsEnd) {
    const pairLength = u64le(data, pos);
    if (pairLength < 4 || pos + 8 + pairLength > pairsEnd) {
      info.errors.push("Signing block pair at offset " + pos + " has invalid length " + pairLength);
      break;
    }
    const id = u32le(data, pos + 8);
    const valueStart = pos + 12;
    const valueEnd = pos + 8 + pairLength;
    info.pairs.push({
      id,
      idHex: "0x" + id.toString(16).padStart(8, "0"),
      name: PAIR_NAMES[id] ?? "unknown pair",
      size: pairLength - 4,
    });
    if (id === 0x7109871a) parseSigners(data, valueStart, valueEnd, "v2", info.signers, info.errors);
    else if (id === 0xf05368c0) parseSigners(data, valueStart, valueEnd, "v3", info.signers, info.errors);
    else if (id === 0x1b93ad61) parseSigners(data, valueStart, valueEnd, "v3.1", info.signers, info.errors);
    pos = valueEnd;
  }
  return info;
}

/* ---------- v1 JAR signing ---------- */

export interface JarManifestSection {
  name: string | null;
  attributes: Record<string, string>;
}

export interface V1SigningInfo {
  present: boolean;
  manifestFile: string | null;
  signatureFiles: string[];
  certificateFiles: string[];
  sections: JarManifestSection[];
  certificates: CertificateInfo[];
  errors: string[];
}

/** Parses a JAR manifest or signature file, unfolding continuation lines. */
export function parseJarManifest(text: string): JarManifestSection[] {
  const unfolded: string[] = [];
  for (const line of text.split(/\r\n|\n|\r/)) {
    if (line.startsWith(" ") && unfolded.length > 0) unfolded[unfolded.length - 1] += line.slice(1);
    else unfolded.push(line);
  }
  const sections: JarManifestSection[] = [];
  let current: JarManifestSection = { name: null, attributes: {} };
  const flush = () => {
    if (current.name !== null || Object.keys(current.attributes).length > 0) sections.push(current);
    current = { name: null, attributes: {} };
  };
  for (const line of unfolded) {
    if (line === "") { flush(); continue; }
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (key === "Name") current.name = value;
    else current.attributes[key] = value;
  }
  flush();
  return sections;
}

/**
 * Extracts X.509 certificates from a PKCS#7 SignedData blob (the .RSA,
 * .DSA, or .EC file in META-INF). Walks ContentInfo, then SignedData,
 * then the optional [0] certificate set.
 */
export function certificatesFromPkcs7(data: Uint8Array): CertificateInfo[] {
  const contentInfo = readDer(data, 0);
  const parts = derChildren(data, contentInfo);
  if (parts.length < 2) throw new Error("PKCS#7 ContentInfo has no content");
  const explicit = parts[1];
  const signedData = readDer(data, explicit.contentStart);
  const certificates: CertificateInfo[] = [];
  for (const child of derChildren(data, signedData)) {
    if ((child.tag & 0xe0) !== 0xa0) continue;
    let pos = child.contentStart;
    while (pos < child.end) {
      const cert = readDer(data, pos);
      if (cert.tag === 0x30) {
        certificates.push(parseCertificate(data.subarray(cert.start, cert.end)));
      }
      pos = cert.end;
    }
  }
  return certificates;
}

export function isV1SignatureFile(name: string): boolean {
  return /^META-INF\/[^/]+\.SF$/i.test(name);
}

export function isV1CertificateFile(name: string): boolean {
  return /^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(name);
}
