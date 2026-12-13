"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "apk_editor_tools",
    "display_name": {
        "en": "APK Editor Tools"
    },
    "description": {
        "en": "APK Editor inspect slice: binary ZIP and binary XML parsing, decoded AndroidManifest.xml, resources.arsc listing and search, v1, v2, v3, and v3.1 signing certificates, container verification, and entry extraction with zip slip protection. Every option has a stored default in APK Editor settings, none is hidden."
    },
    "category": "Utility",
    "tools": [
        {
            "name": "apk_inspect",
            "description": {
                "en": "Inspect an APK in one call: file size, entry counts, dex files, native libraries by ABI, assets, signing schemes present, plus the manifest summary (package, version, SDK levels, permissions, components), signing certificates, and resource table summary unless turned off. Read-only."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "APK file path to inspect."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "include_manifest",
                    "description": {
                        "en": "Include the decoded manifest summary. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_signing",
                    "description": {
                        "en": "Include signing schemes and certificates. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_resources",
                    "description": {
                        "en": "Include the resources.arsc summary. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "resolve_resource_refs",
                    "description": {
                        "en": "Resolve @7f0a0001 references through resources.arsc. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_intent_filters",
                    "description": {
                        "en": "Include intent filters per component. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_meta_data",
                    "description": {
                        "en": "Include meta-data entries. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "fingerprint_format",
                    "description": {
                        "en": "sha256, sha1, or both. Default is the configured value (both)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "include_certificate_detail",
                    "description": {
                        "en": "Full certificate detail per signer. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "apk_list_entries",
            "description": {
                "en": "List ZIP entries inside an APK with compression method and sizes, optionally CRC32, offsets, alignment, timestamps, and extra fields. Filter is a glob when it contains * or ?, else a substring. Read-only."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "APK file path to inspect."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "filter",
                    "description": {
                        "en": "Entry name filter, glob or substring. Default is the configured filter (empty, list all)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "case_insensitive",
                    "description": {
                        "en": "Filter ignores case. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "sort",
                    "description": {
                        "en": "name, size, compressed, or offset. Default is the configured sort (name)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "offset",
                    "description": {
                        "en": "Skip this many matching entries. Default 0."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "limit",
                    "description": {
                        "en": "Return at most this many entries. Default is the configured max results (200)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "include_detail",
                    "description": {
                        "en": "Include CRC32, offsets, alignment, modified time, and extra fields. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "apk_manifest",
            "description": {
                "en": "Decode AndroidManifest.xml from binary XML: readable XML text, a structured summary (package, versionCode, versionName, SDK levels, permissions, declared permissions, features, queries, application flags, activities, services, receivers, providers with exported state, launch mode, orientation, intent filters, and meta-data), or both. Resource references resolve through resources.arsc when enabled. Read-only."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "APK file path to inspect."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "format",
                    "description": {
                        "en": "xml, json, or both. Default is the configured format (both)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "resolve_resource_refs",
                    "description": {
                        "en": "Resolve @7f0a0001 references through resources.arsc. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_intent_filters",
                    "description": {
                        "en": "Include intent filters per component. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_meta_data",
                    "description": {
                        "en": "Include meta-data entries. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "apk_resources",
            "description": {
                "en": "List and search resources.arsc: resource id, package, type, name, config qualifier, value type, and value, with type, name, and string value filters. Also returns package, type, and entry counts. Read-only."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "APK file path to inspect."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "type_filter",
                    "description": {
                        "en": "Only resources whose type contains this text, e.g. string, drawable, layout."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "name_filter",
                    "description": {
                        "en": "Only resources whose name contains this text."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "value_contains",
                    "description": {
                        "en": "Only resources whose string value contains this text."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "case_insensitive",
                    "description": {
                        "en": "Filters ignore case. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "simple_only",
                    "description": {
                        "en": "Skip complex bag entries such as styles and arrays. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "offset",
                    "description": {
                        "en": "Skip this many matching resources. Default 0."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "limit",
                    "description": {
                        "en": "Return at most this many resources. Default is the configured max results (200)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "string_preview_chars",
                    "description": {
                        "en": "Truncate string values to this many characters, 0 means no truncation. Default is the configured value (200)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "apk_signing",
            "description": {
                "en": "Report APK signing: v1 JAR signing files and certificates, and the APK Signing Block v2, v3, and v3.1 signers with digests, SDK ranges, and X.509 certificates (subject, issuer, serial, validity, signature and public key algorithms, SHA-1 and SHA-256 fingerprints). Read-only. This reports who signed; it does not verify v2/v3 content digests over the whole file."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "APK file path to inspect."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "fingerprint_format",
                    "description": {
                        "en": "sha256, sha1, or both. Default is the configured value (both)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "include_certificate_detail",
                    "description": {
                        "en": "Full certificate detail. When false, only subject and the selected fingerprints. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_v1",
                    "description": {
                        "en": "Include v1 JAR signing detail and its MANIFEST.MF sections. Default true."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "apk_verify",
            "description": {
                "en": "Verify an APK container: duplicate entry names, manifest decodable, local headers readable, CRC32 of every entry, stored entry alignment, and v1 MANIFEST.MF per-entry digests. Reports failures and skips with reasons, never silently. v2/v3 whole-file content digests are not verified by this slice and the report says so. Read-only."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "APK file path to inspect."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "verify_crc",
                    "description": {
                        "en": "Check CRC32 of every entry. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "alignment_bytes",
                    "description": {
                        "en": "Stored entries must align to this many bytes, a power of two. Default is the configured value (4)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "check_v1_digests",
                    "description": {
                        "en": "Check v1 MANIFEST.MF per-entry digests when v1 signing is present. Default true."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "apk_extract_entry",
            "description": {
                "en": "Extract one entry from an APK. With output_path it writes the file, decoding binary XML to text XML when enabled. Without output_path it returns a text preview, or base64 when return_base64 is true. CRC is checked when verify_crc is on."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "APK file path to inspect."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "entry",
                    "description": {
                        "en": "Exact entry name inside the APK, e.g. AndroidManifest.xml or res/layout/main.xml."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "output_path",
                    "description": {
                        "en": "Write the extracted entry here instead of returning it."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "decode_binary_xml",
                    "description": {
                        "en": "Decode binary XML entries to text XML. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "return_base64",
                    "description": {
                        "en": "Return the raw entry bytes as base64 instead of a text preview. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "preview_chars",
                    "description": {
                        "en": "Text preview cap in characters. Default is the configured string preview (200), 0 means the full text up to max_entry_bytes."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "max_entry_bytes",
                    "description": {
                        "en": "Refuse entries larger than this uncompressed. Default is the configured value (134217728)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "verify_crc",
                    "description": {
                        "en": "Check the entry CRC32. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "apk_extract",
            "description": {
                "en": "Extract many entries from an APK into a directory. Filter is a glob when it contains * or ?, else a substring; empty extracts everything. Unsafe paths (absolute or containing ..) are refused and reported, never written. Overwrite policy fail, overwrite, or skip; flatten writes basenames only; dry_run reports without writing. Size and count limits are enforced and every skip is reported with its reason."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "APK file path to inspect."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "output_dir",
                    "description": {
                        "en": "Directory to extract into. Created when missing."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "filter",
                    "description": {
                        "en": "Entry name filter, glob or substring. Default is the configured filter (empty, extract all)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "case_insensitive",
                    "description": {
                        "en": "Filter ignores case. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "flatten",
                    "description": {
                        "en": "Write basenames only, dropping entry directories. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "overwrite",
                    "description": {
                        "en": "fail, overwrite, or skip when an output file exists. Default is the configured policy (fail)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "dry_run",
                    "description": {
                        "en": "Report what would be written and write nothing. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "max_files",
                    "description": {
                        "en": "Extract at most this many files. Default is the configured max results (200)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "max_total_bytes",
                    "description": {
                        "en": "Stop before writing more than this many uncompressed bytes in total. Default is the configured value (536870912)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "max_entry_bytes",
                    "description": {
                        "en": "Refuse single entries larger than this uncompressed. Default is the configured value (134217728)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "verify_crc",
                    "description": {
                        "en": "Check each entry CRC32 before writing. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "get_apk_editor_settings",
            "description": {
                "en": "Show every APK Editor default: size limits, entry filter and sort, manifest format and resolution, resource preview, fingerprints, CRC and alignment verification, and extract policy."
            },
            "parameters": []
        },
        {
            "name": "update_apk_editor_settings",
            "description": {
                "en": "Change APK Editor settings. Only the fields given are changed. Every option is exposed, none is hidden."
            },
            "parameters": [
                {
                    "name": "max_apk_bytes",
                    "description": {
                        "en": "Largest APK file loaded, in bytes."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "max_entry_bytes",
                    "description": {
                        "en": "Largest single entry decompressed, in bytes."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "max_extract_total_bytes",
                    "description": {
                        "en": "Largest total uncompressed bytes one extract run writes."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "max_results",
                    "description": {
                        "en": "Default cap on entries listed or resources returned, 1 or more, no upper limit."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "entry_filter",
                    "description": {
                        "en": "Default entry filter, glob or substring, empty lists everything."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "filter_case_insensitive",
                    "description": {
                        "en": "Entry filter and resource search ignore case."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "entry_sort",
                    "description": {
                        "en": "name, size, compressed, or offset."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "include_entry_detail",
                    "description": {
                        "en": "Entry lists include CRC32, offsets, alignment, and extra fields."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "manifest_format",
                    "description": {
                        "en": "xml, json, or both."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "resolve_resource_refs",
                    "description": {
                        "en": "Resolve @7f0a0001 references through resources.arsc."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_intent_filters",
                    "description": {
                        "en": "Manifest summary includes intent filters."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_meta_data",
                    "description": {
                        "en": "Manifest summary includes meta-data."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "string_preview_chars",
                    "description": {
                        "en": "String value preview characters, 0 means no truncation."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "fingerprint_format",
                    "description": {
                        "en": "sha256, sha1, or both."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "include_certificate_detail",
                    "description": {
                        "en": "Signing output includes full certificate detail."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "verify_crc",
                    "description": {
                        "en": "Verify CRC32 in apk_verify and on extract."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "alignment_bytes",
                    "description": {
                        "en": "Stored entry alignment for apk_verify, a power of two."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "extract_overwrite",
                    "description": {
                        "en": "fail, overwrite, or skip."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "extract_flatten",
                    "description": {
                        "en": "apk_extract writes basenames only."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "extract_dry_run",
                    "description": {
                        "en": "apk_extract reports and writes nothing."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "decode_binary_xml_on_extract",
                    "description": {
                        "en": "apk_extract_entry decodes binary XML to text XML."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        }
    ]
}
*/
Object.defineProperty(exports, "__esModule", { value: true });
const config_js_1 = require("../config.js");
const apk_js_1 = require("../apk.js");
const arsc_js_1 = require("../arsc.js");
const bytes_js_1 = require("../bytes.js");
const axml_js_1 = require("../axml.js");
const zip_js_1 = require("../zip.js");
function deps() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
function config() {
    return (0, config_js_1.loadApkEditorConfig)(deps());
}
function wrap(handler, params) {
    return handler(params).then((result) => { complete(result); }, (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); });
}
function requireText(value, name) {
    if (typeof value !== "string" || value.trim() === "") {
        throw new Error(name + " is required and must be non-empty text");
    }
    return value;
}
function oneOf(value, allowed, fallback, name) {
    if (value === undefined)
        return fallback;
    if (typeof value === "string" && allowed.includes(value))
        return value;
    throw new Error(name + " must be one of " + allowed.join(", ") + ", got " + JSON.stringify(value));
}
function boolParam(value, fallback) {
    return typeof value === "boolean" ? value : fallback;
}
function numberParam(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
async function loadFromPath(params, cfg, loadResources) {
    const path = requireText(params.path, "path");
    const file = await Tools.Files.readBinary(path);
    const data = (0, bytes_js_1.bytesFromBase64)(file.contentBase64);
    if (data.length > cfg.maxApkBytes) {
        throw new Error(path + " is " + data.length + " bytes, over the configured max APK size of " +
            cfg.maxApkBytes + " bytes; raise max_apk_bytes in APK Editor settings to inspect it");
    }
    return { apk: (0, apk_js_1.loadApk)(data, { maxEntryBytes: cfg.maxEntryBytes, loadResources }), path };
}
function shapeCertificate(cert, format, detail) {
    const shaped = { subject: cert.subject };
    if (format === "sha256" || format === "both")
        shaped.sha256_fingerprint = cert.sha256Fingerprint;
    if (format === "sha1" || format === "both")
        shaped.sha1_fingerprint = cert.sha1Fingerprint;
    if (detail) {
        shaped.issuer = cert.issuer;
        shaped.serial_hex = cert.serialHex;
        shaped.not_before = cert.notBefore;
        shaped.not_after = cert.notAfter;
        shaped.signature_algorithm = cert.signatureAlgorithm;
        shaped.public_key_algorithm = cert.publicKeyAlgorithm;
        shaped.public_key_detail = cert.publicKeyDetail;
        shaped.der_size = cert.derSize;
    }
    return shaped;
}
function signingReport(apk, cfg, format, detail, includeV1) {
    const report = {
        signing_block_present: apk.signingBlock.present,
        signing_block_offset: apk.signingBlock.offset,
        signing_block_size: apk.signingBlock.size,
        signing_block_pairs: apk.signingBlock.pairs.map((pair) => ({
            id: pair.idHex, name: pair.name, size: pair.size,
        })),
        signers: apk.signingBlock.signers.map((signer) => ({
            scheme: signer.scheme,
            min_sdk: signer.minSdk ?? null,
            max_sdk: signer.maxSdk ?? null,
            digests: signer.digests.map((digest) => ({
                algorithm: digest.algorithm, digest_hex: digest.digestHex,
            })),
            certificates: signer.certificates.map((cert) => shapeCertificate(cert, format, detail)),
            additional_attributes: signer.additionalAttributes.map((attr) => ({
                id: "0x" + attr.id.toString(16).padStart(8, "0"), size: attr.size,
            })),
        })),
        signing_block_errors: apk.signingBlock.errors,
    };
    if (includeV1) {
        const v1 = (0, apk_js_1.loadV1Signing)(apk, cfg.maxEntryBytes);
        report.v1 = {
            present: v1.present,
            manifest_file: v1.manifestFile,
            signature_files: v1.signatureFiles,
            certificate_files: v1.certificateFiles,
            manifest_sections: v1.sections,
            certificates: v1.certificates.map((cert) => shapeCertificate(cert, format, detail)),
            errors: v1.errors,
        };
    }
    return report;
}
function manifestSummary(apk, params, cfg) {
    if (!apk.manifestEntry)
        return { summary: null, note: "No AndroidManifest.xml entry in this APK" };
    if (apk.manifestError)
        return { summary: null, note: "AndroidManifest.xml could not be decoded: " + apk.manifestError };
    if (!apk.manifestDoc) {
        return { summary: null, note: "AndroidManifest.xml is plain text XML, returned by apk_manifest format xml" };
    }
    const resolveRefs = boolParam(params.resolve_resource_refs, cfg.resolveResourceRefs);
    const summary = (0, apk_js_1.summarizeManifest)(apk.manifestDoc, {
        includeIntentFilters: boolParam(params.include_intent_filters, cfg.includeIntentFilters),
        includeMetaData: boolParam(params.include_meta_data, cfg.includeMetaData),
        resolveReference: resolveRefs && apk.resourceTable
            ? (id) => (0, arsc_js_1.resolveResource)(apk.resourceTable, id)
            : undefined,
    });
    return { summary, note: null };
}
async function apkInspectTool(params) {
    const cfg = await config();
    const includeManifest = boolParam(params.include_manifest, true);
    const includeSigning = boolParam(params.include_signing, true);
    const includeResources = boolParam(params.include_resources, true);
    const { apk, path } = await loadFromPath(params, cfg, includeManifest || includeResources);
    const overview = (0, apk_js_1.summarizeArchive)(apk);
    const result = {
        success: true,
        path,
        overview,
    };
    const lines = [
        path + ": " + overview.fileSize + " bytes, " + overview.entryCount + " entries, " +
            overview.totalUncompressed + " bytes uncompressed",
        "dex: " + (overview.dexFiles.map((dex) => dex.name).join(", ") || "none") +
            "; native ABIs: " + (overview.nativeLibraries.map((lib) => lib.abi + " x" + lib.count).join(", ") || "none") +
            "; assets: " + overview.assetCount + "; res files: " + overview.resourceFileCount,
        "signing schemes: " + (overview.signingSchemes.join(", ") || "none found"),
    ];
    if (includeManifest) {
        const { summary, note } = manifestSummary(apk, params, cfg);
        result.manifest = summary;
        if (note)
            result.manifest_note = note;
        if (summary) {
            lines.push("package " + summary.package + " versionCode " + summary.versionCode +
                " versionName " + summary.versionName + ", minSdk " + summary.minSdkVersion +
                ", targetSdk " + summary.targetSdkVersion + ", " + summary.permissions.length +
                " permissions, " + summary.components.length + " components");
        }
        else if (note) {
            lines.push(note);
        }
    }
    if (includeSigning) {
        result.signing = signingReport(apk, cfg, oneOf(params.fingerprint_format, ["sha256", "sha1", "both"], cfg.fingerprintFormat, "fingerprint_format"), boolParam(params.include_certificate_detail, cfg.includeCertificateDetail), true);
    }
    if (includeResources) {
        result.resources = apk.resourceTable
            ? {
                present: true,
                packages: apk.resourceTable.packages.map((pkg) => ({
                    id: pkg.id, name: pkg.name, type_count: pkg.typeCount,
                    entry_count: pkg.entryCount, types: pkg.typeNames,
                })),
                total_entries: apk.resourceTable.entries.length,
                global_string_count: apk.resourceTable.globalStrings.length,
            }
            : {
                present: apk.resourcesEntry !== null,
                error: apk.resourcesError,
                note: apk.resourcesEntry === null ? "No resources.arsc entry in this APK" : undefined,
            };
    }
    result.results = lines.join("\n");
    return result;
}
async function apkListEntriesTool(params) {
    const cfg = await config();
    const { apk, path } = await loadFromPath(params, cfg, false);
    const listed = (0, apk_js_1.listEntries)(apk.archive, {
        filter: typeof params.filter === "string" ? params.filter : cfg.entryFilter,
        caseInsensitive: boolParam(params.case_insensitive, cfg.filterCaseInsensitive),
        sort: oneOf(params.sort, ["name", "size", "compressed", "offset"], cfg.entrySort, "sort"),
        offset: Math.max(0, Math.floor(numberParam(params.offset, 0))),
        limit: Math.max(1, Math.floor(numberParam(params.limit, cfg.maxResults))),
        includeDetail: boolParam(params.include_detail, cfg.includeEntryDetail),
    });
    return {
        success: true,
        results: listed.total + " matching entries in " + path + ", returning " + listed.returned +
            " from offset " + listed.offset + ":\n" +
            listed.entries.map((entry) => entry.name + " (" + entry.method + ", " + entry.uncompressed_size + " bytes)").join("\n"),
        path,
        ...listed,
    };
}
async function apkManifestTool(params) {
    const cfg = await config();
    const format = oneOf(params.format, ["xml", "json", "both"], cfg.manifestFormat, "format");
    const resolveRefs = boolParam(params.resolve_resource_refs, cfg.resolveResourceRefs);
    const { apk, path } = await loadFromPath(params, cfg, resolveRefs);
    if (!apk.manifestEntry)
        throw new Error("No AndroidManifest.xml entry in " + path);
    if (apk.manifestError)
        throw new Error("AndroidManifest.xml in " + path + " could not be decoded: " + apk.manifestError);
    const result = { success: true, path, format };
    const sections = [];
    if (format === "xml" || format === "both") {
        const xml = (0, apk_js_1.manifestXmlText)(apk, resolveRefs);
        result.xml = xml;
        if (xml)
            sections.push(xml);
    }
    if (format === "json" || format === "both") {
        const { summary, note } = manifestSummary(apk, params, cfg);
        result.manifest = summary;
        if (note)
            result.manifest_note = note;
        if (summary) {
            sections.push("package " + summary.package + " versionCode " + summary.versionCode +
                " versionName " + summary.versionName + ", minSdk " + summary.minSdkVersion +
                ", targetSdk " + summary.targetSdkVersion + "\n" +
                "permissions: " + summary.permissions.map((p) => p.name).join(", ") + "\n" +
                "components: " + summary.components.map((c) => c.kind + " " + c.name).join(", "));
        }
        else if (note) {
            sections.push(note);
        }
    }
    result.results = sections.join("\n\n");
    return result;
}
async function apkResourcesTool(params) {
    const cfg = await config();
    const { apk, path } = await loadFromPath(params, cfg, true);
    if (!apk.resourcesEntry)
        throw new Error("No resources.arsc entry in " + path);
    if (!apk.resourceTable) {
        throw new Error("resources.arsc in " + path + " could not be parsed: " + (apk.resourcesError ?? "unknown error"));
    }
    const listed = (0, apk_js_1.listResources)(apk.resourceTable, {
        typeFilter: typeof params.type_filter === "string" ? params.type_filter : "",
        nameFilter: typeof params.name_filter === "string" ? params.name_filter : "",
        valueContains: typeof params.value_contains === "string" ? params.value_contains : "",
        caseInsensitive: boolParam(params.case_insensitive, cfg.filterCaseInsensitive),
        simpleOnly: boolParam(params.simple_only, false),
        offset: Math.max(0, Math.floor(numberParam(params.offset, 0))),
        limit: Math.max(1, Math.floor(numberParam(params.limit, cfg.maxResults))),
        stringPreviewChars: Math.max(0, Math.floor(numberParam(params.string_preview_chars, cfg.stringPreviewChars))),
    });
    return {
        success: true,
        results: listed.total + " matching resources in " + path + ", returning " + listed.returned +
            " from offset " + listed.offset + ":\n" +
            listed.resources.map((resource) => resource.id + " " + resource.type + "/" + resource.name +
                " [" + resource.config + "] = " + resource.value).join("\n"),
        path,
        packages: apk.resourceTable.packages.map((pkg) => ({
            id: pkg.id, name: pkg.name, type_count: pkg.typeCount,
            entry_count: pkg.entryCount, types: pkg.typeNames,
        })),
        total_entries: apk.resourceTable.entries.length,
        global_string_count: apk.resourceTable.globalStrings.length,
        ...listed,
    };
}
async function apkSigningTool(params) {
    const cfg = await config();
    const { apk, path } = await loadFromPath(params, cfg, false);
    const format = oneOf(params.fingerprint_format, ["sha256", "sha1", "both"], cfg.fingerprintFormat, "fingerprint_format");
    const detail = boolParam(params.include_certificate_detail, cfg.includeCertificateDetail);
    const report = signingReport(apk, cfg, format, detail, boolParam(params.include_v1, true));
    const schemes = (0, apk_js_1.summarizeArchive)(apk).signingSchemes;
    const signerLines = apk.signingBlock.signers.map((signer) => signer.scheme + ": " + signer.certificates.map((cert) => cert.subject + " sha256 " + cert.sha256Fingerprint).join("; "));
    return {
        success: true,
        results: path + " signing schemes: " + (schemes.join(", ") || "none found") +
            (signerLines.length > 0 ? "\n" + signerLines.join("\n") : "") +
            "\nNote: this reports who signed; v2/v3 whole-file content digests are not verified by this slice.",
        path,
        schemes,
        ...report,
    };
}
async function apkVerifyTool(params) {
    const cfg = await config();
    const { apk, path } = await loadFromPath(params, cfg, false);
    const alignment = Math.floor(numberParam(params.alignment_bytes, cfg.alignmentBytes));
    if (alignment < 1 || (alignment & (alignment - 1)) !== 0) {
        throw new Error("alignment_bytes must be a power of two, got " + alignment);
    }
    const report = (0, apk_js_1.verifyApk)(apk, {
        verifyCrc: boolParam(params.verify_crc, cfg.verifyCrc),
        alignmentBytes: alignment,
        maxEntryBytes: cfg.maxEntryBytes,
        checkV1Digests: boolParam(params.check_v1_digests, true),
    });
    return {
        success: true,
        results: (report.ok ? "Verification passed for " : "Verification found problems in ") + path + ":\n" +
            report.checks.map((check) => (check.ok ? "ok: " : "FAIL: ") + check.name + " (" + check.detail + ")").join("\n") +
            "\n" + report.notes.join("\n"),
        path,
        ...report,
    };
}
async function apkExtractEntryTool(params) {
    const cfg = await config();
    const { apk, path } = await loadFromPath(params, cfg, false);
    const entryName = requireText(params.entry, "entry");
    const entry = (0, zip_js_1.findEntry)(apk.archive, entryName);
    if (!entry) {
        const near = apk.archive.entries
            .filter((candidate) => candidate.name.toLowerCase().includes(entryName.toLowerCase()))
            .slice(0, 10)
            .map((candidate) => candidate.name);
        throw new Error("No entry named " + JSON.stringify(entryName) + " in " + path +
            (near.length > 0 ? ". Similar entries: " + near.join(", ") : ""));
    }
    const maxEntryBytes = Math.floor(numberParam(params.max_entry_bytes, cfg.maxEntryBytes));
    const bytes = (0, zip_js_1.extractEntry)(apk.data, entry, {
        maxBytes: maxEntryBytes,
        verifyCrc: boolParam(params.verify_crc, cfg.verifyCrc),
    });
    const decodeBinaryXml = boolParam(params.decode_binary_xml, cfg.decodeBinaryXmlOnExtract);
    const decodedXml = decodeBinaryXml && (0, axml_js_1.isBinaryXml)(bytes)
        ? (0, axml_js_1.renderBinaryXml)((0, axml_js_1.parseBinaryXml)(bytes))
        : null;
    const outputPath = typeof params.output_path === "string" && params.output_path !== ""
        ? params.output_path
        : null;
    if (outputPath) {
        if (decodedXml !== null)
            await Tools.Files.write(outputPath, decodedXml);
        else
            await Tools.Files.writeBinary(outputPath, (0, bytes_js_1.base64FromBytes)(bytes));
        return {
            success: true,
            results: "Extracted " + entryName + " (" + bytes.length + " bytes" +
                (decodedXml !== null ? ", decoded from binary XML" : "") + ") to " + outputPath,
            path,
            entry: entryName,
            output_path: outputPath,
            size: bytes.length,
            decoded_binary_xml: decodedXml !== null,
        };
    }
    if (params.return_base64 === true) {
        return {
            success: true,
            results: entryName + " (" + bytes.length + " bytes) as base64",
            path,
            entry: entryName,
            size: bytes.length,
            content_base64: (0, bytes_js_1.base64FromBytes)(bytes),
        };
    }
    const previewChars = Math.max(0, Math.floor(numberParam(params.preview_chars, cfg.stringPreviewChars)));
    let text;
    let isText = true;
    if (decodedXml !== null) {
        text = decodedXml;
    }
    else {
        text = (0, bytes_js_1.utf8Decode)(bytes);
        // Heuristic: NUL bytes or many replacement chars mean binary data.
        const replacements = (text.match(/�/g) ?? []).length;
        isText = !text.includes("\0") && replacements <= Math.max(4, text.length / 100);
    }
    if (!isText) {
        return {
            success: true,
            results: entryName + " is binary data (" + bytes.length + " bytes). First 64 bytes hex: " +
                (0, bytes_js_1.hexFromBytes)(bytes.subarray(0, 64), " ") +
                ". Use output_path to write it to a file or return_base64 to get the raw bytes.",
            path,
            entry: entryName,
            size: bytes.length,
            binary: true,
            hex_preview: (0, bytes_js_1.hexFromBytes)(bytes.subarray(0, 256)),
        };
    }
    const truncated = previewChars > 0 && text.length > previewChars;
    const preview = truncated ? text.slice(0, previewChars) : text;
    return {
        success: true,
        results: entryName + " (" + bytes.length + " bytes" +
            (decodedXml !== null ? ", decoded from binary XML" : "") + "):\n" + preview +
            (truncated ? "\n[Truncated at " + previewChars + " characters; use output_path or preview_chars 0 for the full text]" : ""),
        path,
        entry: entryName,
        size: bytes.length,
        decoded_binary_xml: decodedXml !== null,
        text: preview,
        truncated,
    };
}
async function apkExtractTool(params) {
    const cfg = await config();
    const { apk, path } = await loadFromPath(params, cfg, false);
    const outputDir = requireText(params.output_dir, "output_dir").replace(/\/+$/, "");
    const overwrite = oneOf(params.overwrite, ["fail", "overwrite", "skip"], cfg.extractOverwrite, "overwrite");
    const dryRun = boolParam(params.dry_run, cfg.extractDryRun);
    const verifyCrc = boolParam(params.verify_crc, cfg.verifyCrc);
    const plan = (0, apk_js_1.planExtract)(apk.archive, {
        filter: typeof params.filter === "string" ? params.filter : cfg.entryFilter,
        caseInsensitive: boolParam(params.case_insensitive, cfg.filterCaseInsensitive),
        flatten: boolParam(params.flatten, cfg.extractFlatten),
        maxEntryBytes: Math.floor(numberParam(params.max_entry_bytes, cfg.maxEntryBytes)),
        maxTotalBytes: Math.floor(numberParam(params.max_total_bytes, cfg.maxExtractTotalBytes)),
        maxFiles: Math.max(1, Math.floor(numberParam(params.max_files, cfg.maxResults))),
    });
    const written = [];
    const skipped = [...plan.skipped];
    const failed = [];
    if (!dryRun)
        await Tools.Files.mkdir(outputDir, true).catch(() => undefined);
    for (const item of plan.items) {
        const outputPath = outputDir + "/" + item.relativePath;
        try {
            if (!dryRun && overwrite !== "overwrite") {
                const existing = await Tools.Files.exists(outputPath).catch(() => ({ exists: false }));
                if (existing.exists) {
                    if (overwrite === "skip") {
                        skipped.push({ name: item.entry.name, reason: outputPath + " already exists, skipped" });
                        continue;
                    }
                    throw new Error(outputPath + " already exists and overwrite policy is fail");
                }
            }
            if (dryRun) {
                written.push({ entry: item.entry.name, output_path: outputPath, size: item.entry.uncompressedSize });
                continue;
            }
            const bytes = (0, zip_js_1.extractEntry)(apk.data, item.entry, {
                maxBytes: Math.floor(numberParam(params.max_entry_bytes, cfg.maxEntryBytes)),
                verifyCrc,
            });
            const parent = outputPath.slice(0, outputPath.lastIndexOf("/"));
            if (parent && parent !== outputDir)
                await Tools.Files.mkdir(parent, true).catch(() => undefined);
            await Tools.Files.writeBinary(outputPath, (0, bytes_js_1.base64FromBytes)(bytes));
            written.push({ entry: item.entry.name, output_path: outputPath, size: bytes.length });
        }
        catch (error) {
            failed.push({
                name: item.entry.name,
                reason: error instanceof Error ? error.message : String(error),
            });
            if (overwrite === "fail" && failed.length > 0 && /already exists/.test(failed[failed.length - 1].reason)) {
                break;
            }
        }
    }
    return {
        success: failed.length === 0,
        results: (dryRun ? "Dry run, nothing written. " : "") +
            "Extract from " + path + " to " + outputDir + ": " + written.length + " file(s), " +
            plan.totalBytes + " bytes planned, " + skipped.length + " skipped, " + failed.length + " failed." +
            (skipped.length > 0 ? "\nSkipped:\n" + skipped.map((s) => "- " + s.name + ": " + s.reason).join("\n") : "") +
            (failed.length > 0 ? "\nFailed:\n" + failed.map((s) => "- " + s.name + ": " + s.reason).join("\n") : ""),
        path,
        output_dir: outputDir,
        dry_run: dryRun,
        written,
        skipped,
        failed,
        total_bytes_planned: plan.totalBytes,
    };
}
async function getSettings() {
    const cfg = await config();
    return { success: true, results: JSON.stringify(cfg, null, 2), ...cfg };
}
const SETTING_FIELDS = [
    ["max_apk_bytes", "maxApkBytes"],
    ["max_entry_bytes", "maxEntryBytes"],
    ["max_extract_total_bytes", "maxExtractTotalBytes"],
    ["max_results", "maxResults"],
    ["entry_filter", "entryFilter"],
    ["filter_case_insensitive", "filterCaseInsensitive"],
    ["entry_sort", "entrySort"],
    ["include_entry_detail", "includeEntryDetail"],
    ["manifest_format", "manifestFormat"],
    ["resolve_resource_refs", "resolveResourceRefs"],
    ["include_intent_filters", "includeIntentFilters"],
    ["include_meta_data", "includeMetaData"],
    ["string_preview_chars", "stringPreviewChars"],
    ["fingerprint_format", "fingerprintFormat"],
    ["include_certificate_detail", "includeCertificateDetail"],
    ["verify_crc", "verifyCrc"],
    ["alignment_bytes", "alignmentBytes"],
    ["extract_overwrite", "extractOverwrite"],
    ["extract_flatten", "extractFlatten"],
    ["extract_dry_run", "extractDryRun"],
    ["decode_binary_xml_on_extract", "decodeBinaryXmlOnExtract"],
];
async function updateSettings(params) {
    const cfg = await config();
    const overrides = {};
    for (const [param, field] of SETTING_FIELDS) {
        if (params[param] !== undefined)
            overrides[field] = params[param];
    }
    const next = (0, config_js_1.normalizeApkEditorConfig)({ ...cfg, ...overrides });
    await (0, config_js_1.saveApkEditorConfig)(deps(), next);
    return { success: true, results: "APK Editor settings saved.", ...next };
}
exports.apk_inspect = (params) => wrap(apkInspectTool, params);
exports.apk_list_entries = (params) => wrap(apkListEntriesTool, params);
exports.apk_manifest = (params) => wrap(apkManifestTool, params);
exports.apk_resources = (params) => wrap(apkResourcesTool, params);
exports.apk_signing = (params) => wrap(apkSigningTool, params);
exports.apk_verify = (params) => wrap(apkVerifyTool, params);
exports.apk_extract_entry = (params) => wrap(apkExtractEntryTool, params);
exports.apk_extract = (params) => wrap(apkExtractTool, params);
exports.get_apk_editor_settings = () => wrap(getSettings, undefined);
exports.update_apk_editor_settings = (params) => wrap(updateSettings, params);
