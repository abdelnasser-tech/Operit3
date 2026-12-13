"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_zlib_1 = require("node:zlib");
const node_crypto_1 = require("node:crypto");
const bytes_js_1 = require("../src/bytes.js");
const inflate_js_1 = require("../src/inflate.js");
const zip_js_1 = require("../src/zip.js");
const axml_js_1 = require("../src/axml.js");
const arsc_js_1 = require("../src/arsc.js");
const signing_js_1 = require("../src/signing.js");
const apk_js_1 = require("../src/apk.js");
const config_js_1 = require("../src/config.js");
/* ---------- synthetic builders ---------- */
function u16(n) { return [n & 0xff, (n >> 8) & 0xff]; }
function u32(n) {
    return [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
}
function u64(n) { return [...u32(n >>> 0), ...u32(Math.floor(n / 4294967296))]; }
function pad4(bytes) {
    while (bytes.length % 4 !== 0)
        bytes.push(0);
    return bytes;
}
function buildZip(specs, options = {}) {
    const out = [];
    const centrals = [];
    for (const spec of specs) {
        const nameBytes = (0, bytes_js_1.utf8Encode)(spec.name);
        const method = spec.method ?? 0;
        const compressed = method === 8
            ? new Uint8Array((0, node_zlib_1.deflateRawSync)(Buffer.from(spec.data)))
            : spec.data;
        const crc = (0, bytes_js_1.crc32)(spec.data);
        const localOffset = out.length;
        // Alignment padding goes in the local extra field, like zipalign.
        let extra = [];
        if (spec.align) {
            const base = localOffset + 30 + nameBytes.length;
            const padding = (spec.align - (base % spec.align)) % spec.align;
            const extraLength = padding >= 4 ? padding : padding + spec.align;
            extra = [...u16(0xd935), ...u16(extraLength - 4), ...u16(spec.align)];
            while (extra.length < extraLength)
                extra.push(0);
        }
        const flags = spec.flags ?? 0x0800;
        out.push(...u32(0x04034b50), ...u16(20), ...u16(flags), ...u16(method), ...u16(0), ...u16(0x5821), ...u32(crc), ...u32(compressed.length), ...u32(spec.data.length), ...u16(nameBytes.length), ...u16(extra.length), ...nameBytes, ...extra, ...compressed);
        if (flags & 0x0008) {
            out.push(...u32(0x08074b50), ...u32(crc), ...u32(compressed.length), ...u32(spec.data.length));
        }
        const commentBytes = (0, bytes_js_1.utf8Encode)(spec.comment ?? "");
        centrals.push([
            ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(flags), ...u16(method),
            ...u16(0), ...u16(0x5821), ...u32(crc),
            ...u32(compressed.length), ...u32(spec.data.length),
            ...u16(nameBytes.length), ...u16(0), ...u16(commentBytes.length),
            ...u16(0), ...u16(0), ...u32(0), ...u32(localOffset),
            ...nameBytes, ...commentBytes,
        ]);
    }
    if (options.signingBlock)
        out.push(...options.signingBlock);
    const centralOffset = out.length;
    for (const central of centrals)
        out.push(...central);
    const centralSize = out.length - centralOffset;
    const comment = (0, bytes_js_1.utf8Encode)(options.comment ?? "");
    out.push(...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(specs.length), ...u16(specs.length), ...u32(centralSize), ...u32(centralOffset), ...u16(comment.length), ...comment);
    return new Uint8Array(out);
}
/** ResStringPool chunk, UTF-8 or UTF-16. */
function stringPool(strings, utf8) {
    const offsets = [];
    const data = [];
    for (const text of strings) {
        offsets.push(data.length);
        if (utf8) {
            const bytes = (0, bytes_js_1.utf8Encode)(text);
            const length8 = (n) => (n >= 0x80 ? [0x80 | (n >> 8), n & 0xff] : [n]);
            data.push(...length8(text.length), ...length8(bytes.length), ...bytes, 0);
        }
        else {
            if (text.length >= 0x8000)
                data.push(...u16(0x8000 | (text.length >> 16)), ...u16(text.length & 0xffff));
            else
                data.push(...u16(text.length));
            for (let i = 0; i < text.length; i++)
                data.push(...u16(text.charCodeAt(i)));
            data.push(...u16(0));
        }
    }
    while (data.length % 4 !== 0)
        data.push(0);
    const headerSize = 28;
    const stringsStart = headerSize + strings.length * 4;
    const size = stringsStart + data.length;
    return [
        ...u16(0x0001), ...u16(headerSize), ...u32(size),
        ...u32(strings.length), ...u32(0), ...u32(utf8 ? 0x100 : 0),
        ...u32(stringsStart), ...u32(0),
        ...offsets.flatMap(u32),
        ...data,
    ];
}
const ANDROID_NS = "http://schemas.android.com/apk/res/android";
function buildAxml(root, utf8Pool) {
    const strings = [];
    const indexOf = (text) => {
        let index = strings.indexOf(text);
        if (index < 0) {
            strings.push(text);
            index = strings.length - 1;
        }
        return index;
    };
    indexOf("android");
    indexOf(ANDROID_NS);
    const collect = (element) => {
        indexOf(element.name);
        for (const attr of element.attrs ?? []) {
            if (attr.ns)
                indexOf(attr.ns);
            indexOf(attr.name);
            if (attr.raw !== undefined)
                indexOf(attr.raw);
        }
        if (element.text)
            indexOf(element.text);
        for (const child of element.children ?? [])
            collect(child);
    };
    collect(root);
    const chunks = [];
    chunks.push(stringPool(strings, utf8Pool));
    // Resource map: only versionCode and name get framework ids in this fixture.
    const resourceMap = strings.map((text) => text === "versionCode" ? 0x0101021b : text === "name" ? 0x01010003 : 0);
    chunks.push([
        ...u16(0x0180), ...u16(8), ...u32(8 + resourceMap.length * 4),
        ...resourceMap.flatMap(u32),
    ]);
    const nodeHeader = (type, size) => [
        ...u16(type), ...u16(16), ...u32(size), ...u32(1), ...u32(0xffffffff),
    ];
    chunks.push([
        ...nodeHeader(0x0100, 24), ...u32(indexOf("android")), ...u32(indexOf(ANDROID_NS)),
    ]);
    const emit = (element) => {
        const attrs = element.attrs ?? [];
        const size = 36 + attrs.length * 20;
        const chunk = [
            ...nodeHeader(0x0102, size),
            ...u32(0xffffffff), ...u32(indexOf(element.name)),
            ...u16(20), ...u16(20), ...u16(attrs.length),
            ...u16(0), ...u16(0), ...u16(0),
        ];
        for (const attr of attrs) {
            chunk.push(...u32(attr.ns ? indexOf(attr.ns) : 0xffffffff), ...u32(indexOf(attr.name)), ...u32(attr.raw !== undefined ? indexOf(attr.raw) : 0xffffffff), ...u16(8), 0, attr.type, ...u32(attr.data));
        }
        chunks.push(chunk);
        if (element.text) {
            chunks.push([
                ...nodeHeader(0x0104, 28), ...u32(indexOf(element.text)),
                ...u16(8), 0, 0x03, ...u32(indexOf(element.text)),
            ]);
        }
        for (const child of element.children ?? [])
            emit(child);
        chunks.push([
            ...nodeHeader(0x0103, 24), ...u32(0xffffffff), ...u32(indexOf(element.name)),
        ]);
    };
    emit(root);
    chunks.push([
        ...nodeHeader(0x0101, 24), ...u32(indexOf("android")), ...u32(indexOf(ANDROID_NS)),
    ]);
    const body = chunks.flat();
    return new Uint8Array([...u16(0x0003), ...u16(8), ...u32(8 + body.length), ...body]);
}
function manifestFixture(utf8Pool = true) {
    const a = (name, raw) => ({ ns: ANDROID_NS, name, raw, type: 0x03, data: 0 });
    const str = (name, value) => {
        // data index filled by raw string lookup is not done by the parser for
        // raw values; raw wins, so data can stay 0 in this fixture.
        return a(name, value);
    };
    return buildAxml({
        name: "manifest",
        attrs: [
            { ns: null, name: "package", raw: "com.example.app", type: 0x03, data: 0 },
            { ns: ANDROID_NS, name: "versionCode", type: 0x10, data: 42 },
            str("versionName", "1.2.3"),
            { ns: ANDROID_NS, name: "compileSdkVersion", type: 0x10, data: 35 },
        ],
        children: [
            { name: "uses-sdk", attrs: [
                    { ns: ANDROID_NS, name: "minSdkVersion", type: 0x10, data: 24 },
                    { ns: ANDROID_NS, name: "targetSdkVersion", type: 0x10, data: 35 },
                ] },
            { name: "uses-permission", attrs: [str("name", "android.permission.INTERNET")] },
            { name: "uses-permission", attrs: [
                    str("name", "android.permission.CAMERA"),
                    { ns: ANDROID_NS, name: "maxSdkVersion", type: 0x10, data: 28 },
                ] },
            { name: "permission", attrs: [
                    str("name", "com.example.app.permission.SYNC"),
                    { ns: ANDROID_NS, name: "protectionLevel", type: 0x11, data: 2 },
                ] },
            { name: "uses-feature", attrs: [
                    str("name", "android.hardware.camera"),
                    { ns: ANDROID_NS, name: "required", type: 0x12, data: 0 },
                ] },
            { name: "application", attrs: [
                    { ns: ANDROID_NS, name: "label", type: 0x01, data: 0x7f020000 },
                    { ns: ANDROID_NS, name: "debuggable", type: 0x12, data: 0xffffffff },
                    { ns: ANDROID_NS, name: "usesCleartextTraffic", type: 0x12, data: 0 },
                ], children: [
                    { name: "activity", attrs: [
                            str("name", ".MainActivity"),
                            { ns: ANDROID_NS, name: "exported", type: 0x12, data: 0xffffffff },
                            { ns: ANDROID_NS, name: "launchMode", type: 0x10, data: 1 },
                            { ns: ANDROID_NS, name: "screenOrientation", type: 0x10, data: 1 },
                            { ns: ANDROID_NS, name: "configChanges", type: 0x11, data: 0x80 | 0x400 },
                        ], children: [
                            { name: "intent-filter", children: [
                                    { name: "action", attrs: [str("name", "android.intent.action.MAIN")] },
                                    { name: "category", attrs: [str("name", "android.intent.category.LAUNCHER")] },
                                ] },
                            { name: "meta-data", attrs: [
                                    str("name", "com.example.KEY"), str("value", "abc"),
                                ] },
                        ] },
                    { name: "service", attrs: [
                            str("name", ".SyncService"),
                            { ns: ANDROID_NS, name: "exported", type: 0x12, data: 0 },
                        ] },
                    { name: "provider", attrs: [
                            str("name", "androidx.core.content.FileProvider"),
                            str("authorities", "com.example.app.fileprovider"),
                            { ns: ANDROID_NS, name: "exported", type: 0x12, data: 0 },
                            { ns: ANDROID_NS, name: "grantUriPermissions", type: 0x12, data: 0xffffffff },
                        ] },
                    { name: "meta-data", attrs: [
                            str("name", "com.google.android.gms.version"),
                            { ns: ANDROID_NS, name: "value", type: 0x10, data: 12451000 },
                        ] },
                ] },
        ],
    }, utf8Pool);
}
/** resources.arsc with one package, string and integer types, two configs. */
function buildArsc() {
    const globalStrings = ["Example App", "Bonjour", "hello world"];
    const typeNames = ["attr", "string", "integer"];
    const keyNames = ["app_name", "greeting", "max_count"];
    // Type chunks: typeId 2 (string) entries 0 and 1, typeId 3 entry 2.
    const typeChunk = (typeId, config, entries) => {
        const headerSize = 20 + config.length;
        const offsets = [];
        const data = [];
        for (const entry of entries) {
            if (entry === null) {
                offsets.push(0xffffffff);
                continue;
            }
            offsets.push(data.length);
            data.push(...entry);
        }
        const entriesStart = headerSize + entries.length * 4;
        const size = entriesStart + data.length;
        return pad4([
            ...u16(0x0201), ...u16(headerSize), ...u32(size),
            typeId, 0, ...u16(0),
            ...u32(entries.length), ...u32(entriesStart),
            ...config,
            ...offsets.flatMap(u32),
            ...data,
        ]);
    };
    const simpleEntry = (keyIndex, type, value) => [
        ...u16(8), ...u16(0), ...u32(keyIndex),
        ...u16(8), 0, type, ...u32(value),
    ];
    const defaultConfig = [...u32(64), ...new Array(60).fill(0)];
    const frenchConfig = [...u32(64), ...new Array(60).fill(0)];
    frenchConfig[8] = 0x66;
    frenchConfig[9] = 0x72; // "fr"
    frenchConfig[14] = 0x40;
    frenchConfig[15] = 0x01; // density 320 xhdpi
    const typeSpec = (typeId, count) => [
        ...u16(0x0202), ...u16(16), ...u32(16 + count * 4),
        typeId, 0, ...u16(0), ...u32(count),
        ...new Array(count).fill(0).flatMap(u32),
    ];
    const typePool = stringPool(typeNames, true);
    const keyPool = stringPool(keyNames, true);
    const chunks = [
        typePool,
        keyPool,
        typeSpec(2, 2),
        typeChunk(2, defaultConfig, [simpleEntry(0, 0x03, 0), simpleEntry(1, 0x03, 2)]),
        typeChunk(2, frenchConfig, [simpleEntry(0, 0x03, 1), null]),
        typeSpec(3, 1),
        typeChunk(3, defaultConfig, [simpleEntry(2, 0x10, 7)]),
    ];
    const packageHeaderSize = 288;
    const packageBody = chunks.flat();
    const nameUtf16 = [];
    const packageName = "com.example.app";
    for (let i = 0; i < 128; i++)
        nameUtf16.push(...u16(i < packageName.length ? packageName.charCodeAt(i) : 0));
    const packageChunk = [
        ...u16(0x0200), ...u16(packageHeaderSize), ...u32(packageHeaderSize + packageBody.length),
        ...u32(0x7f), ...nameUtf16,
        ...u32(packageHeaderSize), ...u32(typeNames.length),
        ...u32(packageHeaderSize + typePool.length), ...u32(keyNames.length),
        ...u32(0),
        ...packageBody,
    ];
    const globalPool = stringPool(globalStrings, true);
    const body = [...globalPool, ...packageChunk];
    return new Uint8Array([
        ...u16(0x0002), ...u16(12), ...u32(12 + body.length), ...u32(1),
        ...body,
    ]);
}
/* DER helpers for a synthetic X.509 certificate and PKCS#7 wrapper. */
function derLength(length) {
    if (length < 0x80)
        return [length];
    const bytes = [];
    let value = length;
    while (value > 0) {
        bytes.unshift(value & 0xff);
        value >>= 8;
    }
    return [0x80 | bytes.length, ...bytes];
}
function der(tag, content) {
    return [tag, ...derLength(content.length), ...content];
}
function derOid(arcs) {
    const content = [arcs[0] * 40 + arcs[1]];
    for (const arc of arcs.slice(2)) {
        const encoded = [arc & 0x7f];
        let value = arc >> 7;
        while (value > 0) {
            encoded.unshift(0x80 | (value & 0x7f));
            value >>= 7;
        }
        content.push(...encoded);
    }
    return der(0x06, content);
}
function derName(cn, org) {
    const rdn = (oid, value) => der(0x31, der(0x30, [...derOid(oid), ...der(0x0c, [...(0, bytes_js_1.utf8Encode)(value)])]));
    return der(0x30, [...rdn([2, 5, 4, 3], cn), ...rdn([2, 5, 4, 10], org), ...rdn([2, 5, 4, 6], "US")]);
}
function buildCertificate() {
    const sha256WithRsa = der(0x30, [...derOid([1, 2, 840, 113549, 1, 1, 11]), ...der(0x05, [])]);
    const modulus = [0, 0xc0, ...new Array(255).fill(0x5a)];
    const rsaPublicKey = der(0x30, [
        ...der(0x02, modulus),
        ...der(0x02, [1, 0, 1]),
    ]);
    const spki = der(0x30, [
        ...der(0x30, [...derOid([1, 2, 840, 113549, 1, 1, 1]), ...der(0x05, [])]),
        ...der(0x03, [0, ...rsaPublicKey]),
    ]);
    const validity = der(0x30, [
        ...der(0x17, [...(0, bytes_js_1.utf8Encode)("260101000000Z")]),
        ...der(0x18, [...(0, bytes_js_1.utf8Encode)("20510101000000Z")]),
    ]);
    const tbs = der(0x30, [
        ...der(0xa0, der(0x02, [2])),
        ...der(0x02, [0x12, 0x34, 0x56]),
        ...sha256WithRsa,
        ...derName("Example Issuer", "Example Org"),
        ...validity,
        ...derName("Example Signer", "Example Org"),
        ...spki,
    ]);
    return new Uint8Array(der(0x30, [
        ...tbs,
        ...sha256WithRsa,
        ...der(0x03, [0, 1, 2, 3, 4]),
    ]));
}
function buildPkcs7(cert) {
    const signedData = der(0x30, [
        ...der(0x02, [1]),
        ...der(0x31, []),
        ...der(0x30, derOid([1, 2, 840, 113549, 1, 7, 1])),
        ...der(0xa0, [...cert]),
        ...der(0x31, []),
    ]);
    return new Uint8Array(der(0x30, [
        ...derOid([1, 2, 840, 113549, 1, 7, 2]),
        ...der(0xa0, signedData),
    ]));
}
function lengthPrefixed(content) {
    return [...u32(content.length), ...content];
}
function buildSigningBlock(cert) {
    const signer = (scheme) => {
        // Matches real apksigner output verified on a signed APK: the signer
        // content is wrapped in one more length-prefixed layer, each digest
        // record is wrapped the same way, and signed data ends with an extra
        // zero word after the additional attributes sequence.
        const digest = lengthPrefixed(lengthPrefixed([
            ...u32(0x0103),
            ...lengthPrefixed([...(0, bytes_js_1.sha256)((0, bytes_js_1.utf8Encode)("content digest"))]),
        ]));
        const signedData = lengthPrefixed([
            ...lengthPrefixed(digest),
            ...lengthPrefixed(lengthPrefixed([...cert])),
            ...(scheme === "v3" ? [...u32(24), ...u32(0xffffffff)] : []),
            ...lengthPrefixed([]),
            ...u32(0),
        ]);
        const signatures = lengthPrefixed(lengthPrefixed([...u32(0x0103), ...lengthPrefixed([9, 9, 9])]));
        const publicKey = lengthPrefixed([1, 2, 3]);
        return lengthPrefixed(lengthPrefixed([...signedData, ...signatures, ...publicKey]));
    };
    const pair = (id, value) => [
        ...u64(4 + value.length), ...u32(id), ...value,
    ];
    const pairs = [
        ...pair(0x7109871a, signer("v2")),
        ...pair(0xf05368c0, signer("v3")),
        ...pair(0x42726577, [0, 0, 0, 0]),
    ];
    const blockSize = pairs.length + 24;
    return new Uint8Array([
        ...u64(blockSize),
        ...pairs,
        ...u64(blockSize),
        ...(0, bytes_js_1.utf8Encode)("APK Sig Block 42"),
    ]);
}
function buildApk() {
    const cert = buildCertificate();
    const manifestMf = [
        "Manifest-Version: 1.0",
        "Created-By: test",
        "",
        "Name: classes.dex",
        "SHA-256-Digest: " + (0, bytes_js_1.base64FromBytes)((0, bytes_js_1.sha256)((0, bytes_js_1.utf8Encode)("dex bytes"))),
        "",
        "Name: AndroidManifest.xml",
        "SHA-256-Digest: " + (0, bytes_js_1.base64FromBytes)((0, bytes_js_1.sha256)(manifestFixture())),
        "",
    ].join("\r\n");
    return buildZip([
        { name: "AndroidManifest.xml", data: manifestFixture(), method: 8 },
        { name: "resources.arsc", data: buildArsc(), method: 0, align: 4 },
        { name: "classes.dex", data: (0, bytes_js_1.utf8Encode)("dex bytes"), method: 8 },
        { name: "lib/arm64-v8a/libexample.so", data: new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 1, 2, 3]), method: 0, align: 4096 },
        { name: "assets/hello.txt", data: (0, bytes_js_1.utf8Encode)("hello assets"), method: 8 },
        { name: "res/layout/main.xml", data: buildAxml({ name: "LinearLayout" }, false), method: 8 },
        { name: "META-INF/MANIFEST.MF", data: (0, bytes_js_1.utf8Encode)(manifestMf), method: 8 },
        { name: "META-INF/CERT.SF", data: (0, bytes_js_1.utf8Encode)("Signature-Version: 1.0\r\n\r\n"), method: 8 },
        { name: "META-INF/CERT.RSA", data: buildPkcs7(cert), method: 8 },
    ], { comment: "test apk", signingBlock: buildSigningBlock(cert) });
}
/* ---------- bytes ---------- */
(0, node_test_1.test)("crc32, sha1, sha256 match node:crypto and known vectors", () => {
    const data = (0, bytes_js_1.utf8Encode)("The quick brown fox jumps over the lazy dog");
    strict_1.default.equal((0, bytes_js_1.crc32)(data).toString(16), "414fa339");
    strict_1.default.equal((0, bytes_js_1.hexFromBytes)((0, bytes_js_1.sha256)(data)), (0, node_crypto_1.createHash)("sha256").update(Buffer.from(data)).digest("hex"));
    strict_1.default.equal((0, bytes_js_1.hexFromBytes)((0, bytes_js_1.sha1)(data)), (0, node_crypto_1.createHash)("sha1").update(Buffer.from(data)).digest("hex"));
    strict_1.default.equal((0, bytes_js_1.hexFromBytes)((0, bytes_js_1.sha256)(new Uint8Array(0))), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    const big = new Uint8Array(100000).fill(0x61);
    strict_1.default.equal((0, bytes_js_1.hexFromBytes)((0, bytes_js_1.sha256)(big)), (0, node_crypto_1.createHash)("sha256").update(Buffer.from(big)).digest("hex"));
});
(0, node_test_1.test)("base64 and utf8 round trip, including astral characters", () => {
    const text = "héllo \u{1f600} world";
    strict_1.default.equal((0, bytes_js_1.utf8Decode)((0, bytes_js_1.utf8Encode)(text)), text);
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    strict_1.default.deepEqual([...(0, bytes_js_1.bytesFromBase64)((0, bytes_js_1.base64FromBytes)(bytes))], [...bytes]);
    strict_1.default.throws(() => (0, bytes_js_1.bytesFromBase64)("not!base64"), /Invalid base64/);
});
(0, node_test_1.test)("inflateRaw decodes deflate and enforces the output cap", () => {
    const text = "repeat repeat repeat ".repeat(50);
    const compressed = new Uint8Array((0, node_zlib_1.deflateRawSync)(Buffer.from(text)));
    strict_1.default.equal((0, bytes_js_1.utf8Decode)((0, inflate_js_1.inflateRaw)(compressed)), text);
    strict_1.default.throws(() => (0, inflate_js_1.inflateRaw)(compressed, 10), /exceeds the declared size limit/);
});
/* ---------- zip ---------- */
(0, node_test_1.test)("parseZip reads central directory, comment, methods, alignment, data descriptor", () => {
    const archive = (0, zip_js_1.parseZip)(buildZip([
        { name: "a.txt", data: (0, bytes_js_1.utf8Encode)("alpha"), method: 8, comment: "first" },
        { name: "lib/x.so", data: new Uint8Array([1, 2, 3, 4]), method: 0, align: 4096 },
        { name: "b.txt", data: (0, bytes_js_1.utf8Encode)("beta"), method: 8, flags: 0x0808 },
    ], { comment: "archive comment" }));
    strict_1.default.equal(archive.comment, "archive comment");
    strict_1.default.equal(archive.entries.length, 3);
    strict_1.default.equal(archive.entries[0].methodName, "deflate");
    strict_1.default.equal(archive.entries[0].comment, "first");
    strict_1.default.equal(archive.entries[1].alignmentPadding, 0);
    strict_1.default.equal(archive.entries[1].dataOffset % 4096, 0);
    strict_1.default.equal(archive.entries[2].hasDataDescriptor, true);
    strict_1.default.equal(archive.zip64, false);
});
(0, node_test_1.test)("extractEntry decompresses, checks CRC, and refuses oversize or encrypted", () => {
    const data = buildZip([
        { name: "a.txt", data: (0, bytes_js_1.utf8Encode)("alpha alpha alpha"), method: 8 },
        { name: "secret.txt", data: (0, bytes_js_1.utf8Encode)("x"), method: 0, flags: 0x0801 },
    ]);
    const archive = (0, zip_js_1.parseZip)(data);
    const entry = (0, zip_js_1.findEntry)(archive, "a.txt");
    strict_1.default.ok(entry);
    strict_1.default.equal((0, bytes_js_1.utf8Decode)((0, zip_js_1.extractEntry)(data, entry, { maxBytes: 1024 })), "alpha alpha alpha");
    strict_1.default.throws(() => (0, zip_js_1.extractEntry)(data, entry, { maxBytes: 4 }), /over the limit/);
    const secret = (0, zip_js_1.findEntry)(archive, "secret.txt");
    strict_1.default.ok(secret);
    strict_1.default.throws(() => (0, zip_js_1.extractEntry)(data, secret, { maxBytes: 1024 }), /encrypted/);
    const corrupted = new Uint8Array(data);
    corrupted[entry.dataOffset + 2] ^= 0xff;
    strict_1.default.throws(() => (0, zip_js_1.extractEntry)(corrupted, entry, { maxBytes: 1024 }), /CRC32 mismatch|decompressed to|DEFLATE/);
});
(0, node_test_1.test)("parseZip rejects non-zip and truncated input with a clear error", () => {
    strict_1.default.throws(() => (0, zip_js_1.parseZip)((0, bytes_js_1.utf8Encode)("not a zip at all, just text padding......")), /end of central directory/);
    strict_1.default.throws(() => (0, zip_js_1.parseZip)(new Uint8Array([1, 2, 3])), /too small/);
});
(0, node_test_1.test)("globMatch and safeRelativePath block zip slip", () => {
    strict_1.default.equal((0, zip_js_1.globMatch)("res/*.xml", "res/layout/main.xml"), true);
    strict_1.default.equal((0, zip_js_1.globMatch)("*.dex", "classes2.dex"), true);
    strict_1.default.equal((0, zip_js_1.globMatch)("*.dex", "classes.dex.bak"), false);
    strict_1.default.equal((0, zip_js_1.globMatch)("LIB/*", "lib/x.so", true), true);
    strict_1.default.equal((0, zip_js_1.safeRelativePath)("a/b/c.txt"), "a/b/c.txt");
    strict_1.default.equal((0, zip_js_1.safeRelativePath)("../evil.txt"), null);
    strict_1.default.equal((0, zip_js_1.safeRelativePath)("a/../../evil.txt"), null);
    strict_1.default.equal((0, zip_js_1.safeRelativePath)("/absolute.txt"), null);
    strict_1.default.equal((0, zip_js_1.safeRelativePath)("C:\\evil.txt"), null);
    strict_1.default.equal((0, zip_js_1.safeRelativePath)("a/./b.txt"), "a/b.txt");
});
/* ---------- binary XML ---------- */
(0, node_test_1.test)("parseBinaryXml decodes UTF-8 pool manifest with typed values", () => {
    const doc = (0, axml_js_1.parseBinaryXml)(manifestFixture(true));
    strict_1.default.equal(doc.root?.name, "manifest");
    const xml = (0, axml_js_1.renderBinaryXml)(doc);
    strict_1.default.match(xml, /package="com\.example\.app"/);
    strict_1.default.match(xml, /android:versionCode="42"/);
    strict_1.default.match(xml, /android:label="@7f020000"/);
    strict_1.default.match(xml, /xmlns:android="http:\/\/schemas\.android\.com\/apk\/res\/android"/);
    const versionCode = doc.root?.attributes.find((attr) => attr.name === "versionCode");
    strict_1.default.equal(versionCode?.resourceId, 0x0101021b);
});
(0, node_test_1.test)("parseBinaryXml decodes UTF-16 pool and CDATA text", () => {
    const doc = (0, axml_js_1.parseBinaryXml)(buildAxml({
        name: "root",
        children: [{ name: "item", text: "héllo" }],
    }, false));
    strict_1.default.equal(doc.stringPool.utf8, false);
    strict_1.default.match((0, axml_js_1.renderBinaryXml)(doc), /<item>héllo<\/item>/);
});
(0, node_test_1.test)("decodeTypedValue covers dimension, fraction, color, float, reference", () => {
    const pool = { strings: ["s"], utf8: true };
    // 16dp: mantissa 16 << 8 with radix bits 0, unit 1 (dp).
    strict_1.default.equal((0, axml_js_1.decodeTypedValue)(0x05, (16 << 8) | 1, pool).value, "16dp");
    strict_1.default.equal((0, axml_js_1.decodeTypedValue)(0x1c, 0xff112233, pool).value, "#ff112233");
    strict_1.default.equal((0, axml_js_1.decodeTypedValue)(0x12, 0xffffffff, pool).value, "true");
    strict_1.default.equal((0, axml_js_1.decodeTypedValue)(0x01, 0x7f0a0001, pool).value, "@7f0a0001");
    const floatBits = new DataView(new ArrayBuffer(4));
    floatBits.setFloat32(0, 1.5);
    strict_1.default.equal((0, axml_js_1.decodeTypedValue)(0x04, floatBits.getUint32(0), pool).value, "1.5");
});
/* ---------- resources ---------- */
(0, node_test_1.test)("parseResourceTable lists packages, configs, and resolves references", () => {
    const table = (0, arsc_js_1.parseResourceTable)(buildArsc());
    strict_1.default.equal(table.packages.length, 1);
    strict_1.default.equal(table.packages[0].name, "com.example.app");
    strict_1.default.equal(table.packages[0].id, 0x7f);
    const appNames = table.entries.filter((entry) => entry.key === "app_name");
    strict_1.default.equal(appNames.length, 2);
    strict_1.default.equal(appNames[0].config, "");
    strict_1.default.equal(appNames[0].value?.value, "Example App");
    strict_1.default.equal(appNames[1].config, "fr-xhdpi");
    strict_1.default.equal(appNames[1].value?.value, "Bonjour");
    strict_1.default.equal((0, arsc_js_1.resolveResource)(table, 0x7f020000), "@string/app_name (Example App)");
    strict_1.default.equal((0, arsc_js_1.resolveResource)(table, 0x01010003), null);
    const listed = (0, apk_js_1.listResources)(table, {
        typeFilter: "string", nameFilter: "", valueContains: "hello",
        caseInsensitive: false, simpleOnly: false, offset: 0, limit: 10,
        stringPreviewChars: 200,
    });
    strict_1.default.equal(listed.total, 1);
    strict_1.default.equal(listed.resources[0].name, "greeting");
});
/* ---------- signing ---------- */
(0, node_test_1.test)("parseCertificate reads subject, issuer, validity, key size, fingerprints", () => {
    const cert = buildCertificate();
    const info = (0, signing_js_1.parseCertificate)(cert);
    strict_1.default.match(info.subject, /CN=Example Signer/);
    strict_1.default.match(info.subject, /O=Example Org/);
    strict_1.default.match(info.issuer, /CN=Example Issuer/);
    strict_1.default.equal(info.serialHex, "123456");
    strict_1.default.equal(info.notBefore, "2026-01-01T00:00:00Z");
    strict_1.default.equal(info.notAfter, "2051-01-01T00:00:00Z");
    strict_1.default.equal(info.signatureAlgorithm, "SHA256withRSA");
    strict_1.default.equal(info.publicKeyAlgorithm, "RSA");
    strict_1.default.equal(info.publicKeyDetail, "2048 bit");
    const expected = (0, node_crypto_1.createHash)("sha256").update(Buffer.from(cert)).digest("hex");
    strict_1.default.equal(info.sha256Fingerprint.replace(/:/g, ""), expected);
});
(0, node_test_1.test)("certificatesFromPkcs7 and parseJarManifest unfold continuations", () => {
    const certs = (0, signing_js_1.certificatesFromPkcs7)(buildPkcs7(buildCertificate()));
    strict_1.default.equal(certs.length, 1);
    strict_1.default.match(certs[0].subject, /Example Signer/);
    const sections = (0, signing_js_1.parseJarManifest)("Manifest-Version: 1.0\r\n\r\nName: a/very/long/entry/name/that/wraps.txt\r\nSHA-256-Digest: abc\r\n def\r\n\r\n");
    strict_1.default.equal(sections.length, 2);
    strict_1.default.equal(sections[1].name, "a/very/long/entry/name/that/wraps.txt");
    strict_1.default.equal(sections[1].attributes["SHA-256-Digest"], "abcdef");
});
(0, node_test_1.test)("parseSigningBlock finds v2 and v3 signers with SDK range", () => {
    const apk = buildApk();
    const archive = (0, zip_js_1.parseZip)(apk);
    const block = (0, signing_js_1.parseSigningBlock)(apk, archive);
    strict_1.default.equal(block.present, true);
    strict_1.default.deepEqual(block.errors, []);
    strict_1.default.deepEqual(block.signers.map((signer) => signer.scheme), ["v2", "v3"]);
    strict_1.default.equal(block.signers[1].minSdk, 24);
    strict_1.default.equal(block.signers[0].certificates[0].subject.includes("Example Signer"), true);
    strict_1.default.equal(block.pairs.some((pair) => pair.name === "padding"), true);
    const unsigned = buildZip([{ name: "a.txt", data: (0, bytes_js_1.utf8Encode)("a") }]);
    strict_1.default.equal((0, signing_js_1.parseSigningBlock)(unsigned, (0, zip_js_1.parseZip)(unsigned)).present, false);
});
/* ---------- whole APK ---------- */
(0, node_test_1.test)("loadApk plus summarizeManifest and summarizeArchive", () => {
    const apk = (0, apk_js_1.loadApk)(buildApk(), { maxEntryBytes: 1048576, loadResources: true });
    strict_1.default.equal(apk.manifestError, null);
    strict_1.default.ok(apk.manifestDoc);
    const summary = (0, apk_js_1.summarizeManifest)(apk.manifestDoc, {
        includeIntentFilters: true,
        includeMetaData: true,
        resolveReference: (id) => (apk.resourceTable ? (0, arsc_js_1.resolveResource)(apk.resourceTable, id) : null),
    });
    strict_1.default.equal(summary.package, "com.example.app");
    strict_1.default.equal(summary.versionCode, 42);
    strict_1.default.equal(summary.versionName, "1.2.3");
    strict_1.default.equal(summary.minSdkVersion, 24);
    strict_1.default.equal(summary.targetSdkVersion, 35);
    strict_1.default.deepEqual(summary.permissions.map((p) => p.name), [
        "android.permission.INTERNET", "android.permission.CAMERA",
    ]);
    strict_1.default.equal(summary.permissions[1].maxSdkVersion, 28);
    strict_1.default.equal(summary.declaredPermissions[0].protectionLevel, "signature");
    strict_1.default.equal(summary.features[0].required, false);
    strict_1.default.equal(summary.application.label, "@string/app_name (Example App)");
    strict_1.default.equal(summary.application.debuggable, true);
    strict_1.default.equal(summary.application.usesCleartextTraffic, false);
    const activity = summary.components.find((c) => c.kind === "activity");
    strict_1.default.equal(activity?.exported, true);
    strict_1.default.equal(activity?.launchMode, "singleTop");
    strict_1.default.equal(activity?.screenOrientation, "portrait");
    strict_1.default.equal(activity?.configChanges, "orientation|screenSize");
    strict_1.default.deepEqual(activity?.intentFilters?.[0].actions, ["android.intent.action.MAIN"]);
    strict_1.default.equal(activity?.metaData?.[0].value, "abc");
    const provider = summary.components.find((c) => c.kind === "provider");
    strict_1.default.equal(provider?.authorities, "com.example.app.fileprovider");
    strict_1.default.equal(summary.metaData[0].value, "12451000");
    const overview = (0, apk_js_1.summarizeArchive)(apk);
    strict_1.default.deepEqual(overview.dexFiles.map((dex) => dex.name), ["classes.dex"]);
    strict_1.default.deepEqual(overview.nativeLibraries, [{ abi: "arm64-v8a", count: 1, size: 7 }]);
    strict_1.default.deepEqual(overview.signingSchemes, ["v1", "v2", "v3"]);
    strict_1.default.equal(overview.assetCount, 1);
    strict_1.default.equal(overview.hasManifest, true);
    strict_1.default.equal(overview.hasResourcesArsc, true);
    const xml = (0, apk_js_1.manifestXmlText)(apk, true);
    strict_1.default.match(xml ?? "", /android:label="@string\/app_name \(Example App\)"/);
});
(0, node_test_1.test)("listEntries filters, sorts, and pages", () => {
    const archive = (0, zip_js_1.parseZip)(buildApk());
    const listed = (0, apk_js_1.listEntries)(archive, {
        filter: "*.dex", caseInsensitive: false, sort: "name",
        offset: 0, limit: 10, includeDetail: true,
    });
    strict_1.default.equal(listed.total, 1);
    strict_1.default.equal(listed.entries[0].name, "classes.dex");
    strict_1.default.ok(listed.entries[0].crc32);
    const bySize = (0, apk_js_1.listEntries)(archive, {
        filter: "", caseInsensitive: false, sort: "size",
        offset: 0, limit: 2, includeDetail: false,
    });
    strict_1.default.equal(bySize.returned, 2);
    strict_1.default.equal(bySize.entries[0].crc32, undefined);
});
(0, node_test_1.test)("verifyApk passes a good APK and reports CRC and alignment failures", () => {
    const good = (0, apk_js_1.loadApk)(buildApk(), { maxEntryBytes: 1048576, loadResources: false });
    const report = (0, apk_js_1.verifyApk)(good, {
        verifyCrc: true, alignmentBytes: 4, maxEntryBytes: 1048576, checkV1Digests: true,
    });
    strict_1.default.equal(report.ok, true, JSON.stringify(report.checks));
    strict_1.default.deepEqual(report.crcFailures, []);
    strict_1.default.deepEqual(report.v1DigestFailures, []);
    const misaligned = (0, apk_js_1.loadApk)(buildZip([
        { name: "AndroidManifest.xml", data: manifestFixture(), method: 8 },
        { name: "x.bin", data: new Uint8Array([1]), method: 0 },
    ]), { maxEntryBytes: 1048576, loadResources: false });
    const badReport = (0, apk_js_1.verifyApk)(misaligned, {
        verifyCrc: true, alignmentBytes: 4096, maxEntryBytes: 1048576, checkV1Digests: true,
    });
    strict_1.default.equal(badReport.ok, false);
    strict_1.default.equal(badReport.misalignedStoredEntries.length >= 1, true);
});
(0, node_test_1.test)("planExtract refuses unsafe paths, honors flatten, limits, and filter", () => {
    const archive = (0, zip_js_1.parseZip)(buildZip([
        { name: "res/layout/main.xml", data: (0, bytes_js_1.utf8Encode)("<x/>") },
        { name: "../evil.txt", data: (0, bytes_js_1.utf8Encode)("evil") },
        { name: "assets/big.bin", data: new Uint8Array(100) },
        { name: "assets/small.txt", data: (0, bytes_js_1.utf8Encode)("s") },
    ]));
    const plan = (0, apk_js_1.planExtract)(archive, {
        filter: "", caseInsensitive: false, flatten: false,
        maxEntryBytes: 50, maxTotalBytes: 1000, maxFiles: 10,
    });
    strict_1.default.deepEqual(plan.items.map((item) => item.relativePath), [
        "res/layout/main.xml", "assets/small.txt",
    ]);
    strict_1.default.equal(plan.skipped.length, 2);
    strict_1.default.match(plan.skipped[0].reason, /unsafe path/);
    strict_1.default.match(plan.skipped[1].reason, /max_entry_bytes/);
    const flat = (0, apk_js_1.planExtract)(archive, {
        filter: "assets/*", caseInsensitive: false, flatten: true,
        maxEntryBytes: 1000, maxTotalBytes: 1000, maxFiles: 10,
    });
    strict_1.default.deepEqual(flat.items.map((item) => item.relativePath), ["big.bin", "small.txt"]);
});
(0, node_test_1.test)("config normalization clamps, validates enums, and requires power of two alignment", () => {
    const defaults = (0, config_js_1.defaultApkEditorConfig)();
    strict_1.default.equal((0, config_js_1.normalizeApkEditorConfig)(null).maxResults, defaults.maxResults);
    const normalized = (0, config_js_1.normalizeApkEditorConfig)({
        maxResults: 0,
        entrySort: "bogus",
        alignmentBytes: 3,
        manifestFormat: "xml",
        extractOverwrite: "skip",
        verifyCrc: false,
    });
    strict_1.default.equal(normalized.maxResults, 1);
    strict_1.default.equal(normalized.entrySort, "name");
    strict_1.default.equal(normalized.alignmentBytes, 4);
    strict_1.default.equal(normalized.manifestFormat, "xml");
    strict_1.default.equal(normalized.extractOverwrite, "skip");
    strict_1.default.equal(normalized.verifyCrc, false);
    strict_1.default.equal((0, config_js_1.normalizeApkEditorConfig)({ alignmentBytes: 4096 }).alignmentBytes, 4096);
});
