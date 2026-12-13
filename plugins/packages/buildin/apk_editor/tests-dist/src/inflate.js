"use strict";
/**
 * Raw DEFLATE decoder (RFC 1951), pure TypeScript, no dependencies.
 *
 * APK files are ZIP archives whose entries are stored (method 0) or
 * raw-deflated (method 8). Copied from voice_studio, which verified it
 * against node:zlib; each ToolPkg packs standalone, so it cannot import
 * across packages. The ToolPkg runtime exposes pako.inflate, but
 * only for zlib-wrapped data, not raw deflate, so ZIP entries need this
 * decoder instead. It is verified against node:zlib in the node tests.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.inflateRaw = inflateRaw;
class BitReader {
    constructor(data) {
        this.data = data;
        this.pos = 0;
    }
    read(count) {
        let value = 0;
        for (let i = 0; i < count; i++) {
            const byteIndex = this.pos >> 3;
            if (byteIndex >= this.data.length)
                throw new Error("DEFLATE stream ended early");
            const bit = (this.data[byteIndex] >> (this.pos & 7)) & 1;
            value |= bit << i;
            this.pos++;
        }
        return value;
    }
    alignToByte() {
        this.pos = (this.pos + 7) & ~7;
    }
    bytePos() {
        return this.pos >> 3;
    }
}
/** Builds a canonical Huffman table from per-symbol code lengths. */
function buildHuffman(lengths) {
    const counts = new Array(16).fill(0);
    for (const len of lengths) {
        if (len < 0 || len > 15)
            throw new Error("Invalid DEFLATE code length");
        counts[len]++;
    }
    counts[0] = 0;
    const offsets = new Array(16).fill(0);
    for (let len = 1; len < 16; len++)
        offsets[len] = offsets[len - 1] + counts[len - 1];
    const symbols = new Array(lengths.length).fill(0);
    for (let symbol = 0; symbol < lengths.length; symbol++) {
        const len = lengths[symbol];
        if (len !== 0) {
            symbols[offsets[len]] = symbol;
            offsets[len]++;
        }
    }
    return { counts, symbols };
}
function decodeSymbol(reader, table) {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
        code |= reader.read(1);
        const count = table.counts[len];
        if (code - count < first)
            return table.symbols[index + (code - first)];
        index += count;
        first += count;
        first <<= 1;
        code <<= 1;
    }
    throw new Error("Invalid DEFLATE Huffman code");
}
const LENGTH_BASE = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
    35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
];
const LENGTH_EXTRA = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
    3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
    257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
    8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
    7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const CLEN_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
function inflateBlock(reader, literalTable, distTable, out, maxOutput) {
    for (;;) {
        const symbol = decodeSymbol(reader, literalTable);
        if (symbol === 256)
            return;
        if (out.length > maxOutput)
            throw new Error("DEFLATE output exceeds the declared size limit");
        if (symbol < 256) {
            out.push(symbol);
            continue;
        }
        const lengthIndex = symbol - 257;
        if (lengthIndex < 0 || lengthIndex >= LENGTH_BASE.length)
            throw new Error("Invalid DEFLATE length code");
        const length = LENGTH_BASE[lengthIndex] + reader.read(LENGTH_EXTRA[lengthIndex]);
        const distSymbol = decodeSymbol(reader, distTable);
        if (distSymbol < 0 || distSymbol >= DIST_BASE.length)
            throw new Error("Invalid DEFLATE distance code");
        const distance = DIST_BASE[distSymbol] + reader.read(DIST_EXTRA[distSymbol]);
        if (distance > out.length)
            throw new Error("DEFLATE distance goes before the start of the data");
        for (let i = 0; i < length; i++)
            out.push(out[out.length - distance]);
    }
}
/** Decodes one raw-DEFLATE stream. Throws on malformed input or when the output grows past maxOutput, so a zip bomb entry cannot expand without bound. */
function inflateRaw(data, maxOutput = Number.MAX_SAFE_INTEGER) {
    const reader = new BitReader(data);
    const out = [];
    for (;;) {
        const isFinal = reader.read(1);
        const blockType = reader.read(2);
        if (blockType === 0) {
            reader.alignToByte();
            const start = reader.bytePos();
            if (start + 4 > data.length)
                throw new Error("DEFLATE stored block is truncated");
            const len = data[start] | (data[start + 1] << 8);
            const nlen = data[start + 2] | (data[start + 3] << 8);
            if (len !== (~nlen & 0xffff))
                throw new Error("DEFLATE stored block length check failed");
            if (start + 4 + len > data.length)
                throw new Error("DEFLATE stored block is truncated");
            if (out.length + len > maxOutput)
                throw new Error("DEFLATE output exceeds the declared size limit");
            for (let i = 0; i < len; i++)
                out.push(data[start + 4 + i]);
            // Skip past the stored bytes by re-creating the reader position.
            const consumed = start + 4 + len;
            // BitReader position is in bits; rebuild by consuming bytes.
            while (reader.bytePos() < consumed)
                reader.read(8);
        }
        else if (blockType === 1) {
            const literalLengths = new Array(288).fill(0);
            for (let i = 0; i < 144; i++)
                literalLengths[i] = 8;
            for (let i = 144; i < 256; i++)
                literalLengths[i] = 9;
            for (let i = 256; i < 280; i++)
                literalLengths[i] = 7;
            for (let i = 280; i < 288; i++)
                literalLengths[i] = 8;
            const distLengths = new Array(30).fill(5);
            inflateBlock(reader, buildHuffman(literalLengths), buildHuffman(distLengths), out, maxOutput);
        }
        else if (blockType === 2) {
            const hlit = reader.read(5) + 257;
            const hdist = reader.read(5) + 1;
            const hclen = reader.read(4) + 4;
            const clenLengths = new Array(19).fill(0);
            for (let i = 0; i < hclen; i++)
                clenLengths[CLEN_ORDER[i]] = reader.read(3);
            const clenTable = buildHuffman(clenLengths);
            const lengths = new Array(hlit + hdist).fill(0);
            let i = 0;
            while (i < hlit + hdist) {
                const symbol = decodeSymbol(reader, clenTable);
                if (symbol < 16) {
                    lengths[i] = symbol;
                    i++;
                }
                else if (symbol === 16) {
                    if (i === 0)
                        throw new Error("DEFLATE repeat code with no previous length");
                    const repeat = reader.read(2) + 3;
                    for (let j = 0; j < repeat; j++)
                        lengths[i + j] = lengths[i - 1];
                    i += repeat;
                }
                else if (symbol === 17) {
                    i += reader.read(3) + 3;
                }
                else if (symbol === 18) {
                    i += reader.read(7) + 11;
                }
                else {
                    throw new Error("Invalid DEFLATE code-length code");
                }
            }
            if (i > hlit + hdist)
                throw new Error("DEFLATE code lengths overflow");
            const literalTable = buildHuffman(lengths.slice(0, hlit));
            const distTable = buildHuffman(lengths.slice(hlit));
            inflateBlock(reader, literalTable, distTable, out, maxOutput);
        }
        else {
            throw new Error("Invalid DEFLATE block type");
        }
        if (isFinal === 1)
            break;
    }
    return new Uint8Array(out);
}
