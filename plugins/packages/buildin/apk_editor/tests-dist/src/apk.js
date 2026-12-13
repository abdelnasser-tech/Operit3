"use strict";
/**
 * APK level orchestration for the inspect slice: manifest summary with
 * component, permission, and intent filter extraction, whole-APK overview,
 * resource listing and search, verification (zip structure, CRCs, stored
 * entry alignment, v1 manifest digests), and extract planning with zip
 * slip protection. The binary formats live in zip.ts, axml.ts, arsc.ts,
 * and signing.ts.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadApk = loadApk;
exports.summarizeManifest = summarizeManifest;
exports.manifestXmlText = manifestXmlText;
exports.summarizeArchive = summarizeArchive;
exports.matchesFilter = matchesFilter;
exports.listEntries = listEntries;
exports.entryDisplayValue = entryDisplayValue;
exports.listResources = listResources;
exports.loadV1Signing = loadV1Signing;
exports.verifyApk = verifyApk;
exports.planExtract = planExtract;
const bytes_js_1 = require("./bytes.js");
const axml_js_1 = require("./axml.js");
const arsc_js_1 = require("./arsc.js");
const signing_js_1 = require("./signing.js");
const zip_js_1 = require("./zip.js");
function loadApk(data, options) {
    const archive = (0, zip_js_1.parseZip)(data);
    const manifestEntry = (0, zip_js_1.findEntry)(archive, "AndroidManifest.xml") ?? null;
    let manifestDoc = null;
    let manifestText = null;
    let manifestError = null;
    if (manifestEntry) {
        try {
            const bytes = (0, zip_js_1.extractEntry)(data, manifestEntry, { maxBytes: options.maxEntryBytes });
            if ((0, axml_js_1.isBinaryXml)(bytes))
                manifestDoc = (0, axml_js_1.parseBinaryXml)(bytes);
            else
                manifestText = (0, bytes_js_1.utf8Decode)(bytes);
        }
        catch (error) {
            manifestError = error instanceof Error ? error.message : String(error);
        }
    }
    const resourcesEntry = (0, zip_js_1.findEntry)(archive, "resources.arsc") ?? null;
    let resourceTable = null;
    let resourcesError = null;
    if (resourcesEntry && options.loadResources) {
        try {
            const bytes = (0, zip_js_1.extractEntry)(data, resourcesEntry, { maxBytes: options.maxEntryBytes });
            resourceTable = (0, arsc_js_1.parseResourceTable)(bytes);
        }
        catch (error) {
            resourcesError = error instanceof Error ? error.message : String(error);
        }
    }
    return {
        data,
        archive,
        manifestEntry,
        manifestDoc,
        manifestText,
        manifestError,
        resourcesEntry,
        resourceTable,
        resourcesError,
        signingBlock: (0, signing_js_1.parseSigningBlock)(data, archive),
    };
}
/* ---------- manifest summary ---------- */
function attr(element, name) {
    return element?.attributes.find((a) => a.name === name);
}
function attrValue(element, name) {
    const found = attr(element, name);
    return found ? found.value : null;
}
function attrInt(element, name) {
    const found = attr(element, name);
    if (!found)
        return null;
    if (found.typedValue.typeName === "int-dec" || found.typedValue.typeName === "int-hex") {
        return found.typedValue.data | 0;
    }
    const parsed = parseInt(found.value, 10);
    return Number.isFinite(parsed) ? parsed : null;
}
function attrBool(element, name) {
    const found = attr(element, name);
    if (!found)
        return null;
    if (found.typedValue.typeName === "boolean")
        return found.typedValue.data !== 0;
    if (found.value === "true")
        return true;
    if (found.value === "false")
        return false;
    return null;
}
const SCREEN_ORIENTATIONS = {
    [-1]: "unspecified", 0: "landscape", 1: "portrait", 2: "user", 3: "behind",
    4: "sensor", 5: "nosensor", 6: "sensorLandscape", 7: "sensorPortrait",
    8: "reverseLandscape", 9: "reversePortrait", 10: "fullSensor",
    11: "userLandscape", 12: "userPortrait", 13: "fullUser", 14: "locked",
};
const LAUNCH_MODES = {
    0: "standard", 1: "singleTop", 2: "singleTask", 3: "singleInstance",
    4: "singleInstancePerTask",
};
const PROTECTION_LEVELS = {
    0: "normal", 1: "dangerous", 2: "signature", 3: "signatureOrSystem",
};
const CONFIG_CHANGES = [
    [0x0001, "mcc"], [0x0002, "mnc"], [0x0004, "locale"], [0x0008, "touchscreen"],
    [0x0010, "keyboard"], [0x0020, "keyboardHidden"], [0x0040, "navigation"],
    [0x0080, "orientation"], [0x0100, "screenLayout"], [0x0200, "uiMode"],
    [0x0400, "screenSize"], [0x0800, "smallestScreenSize"], [0x1000, "density"],
    [0x2000, "layoutDirection"], [0x4000, "colorMode"], [0x8000, "fontScale"],
    [0x20000000, "fontWeightAdjustment"], [0x40000000, "assetsPaths"],
];
function decodeFlags(value, table) {
    const names = table.filter(([bit]) => (value & bit) !== 0).map(([, name]) => name);
    return names.length > 0 ? names.join("|") : "0";
}
function resolvedValue(attribute, options) {
    if (!attribute)
        return null;
    if (attribute.typedValue.resourceId !== undefined && options.resolveReference) {
        return options.resolveReference(attribute.typedValue.resourceId) ?? attribute.value;
    }
    return attribute.value;
}
function summarizeIntentFilter(element) {
    const actions = [];
    const categories = [];
    const data = [];
    for (const child of element.children) {
        if (child.name === "action") {
            const name = attrValue(child, "name");
            if (name)
                actions.push(name);
        }
        else if (child.name === "category") {
            const name = attrValue(child, "name");
            if (name)
                categories.push(name);
        }
        else if (child.name === "data") {
            const record = {};
            for (const attribute of child.attributes)
                record[attribute.name] = attribute.value;
            data.push(record);
        }
    }
    return {
        actions,
        categories,
        data,
        priority: attrInt(element, "priority"),
        autoVerify: attrBool(element, "autoVerify"),
    };
}
function summarizeMetaData(element, options) {
    return element.children
        .filter((child) => child.name === "meta-data")
        .map((child) => ({
        name: attrValue(child, "name"),
        value: resolvedValue(attr(child, "value"), options),
        resource: resolvedValue(attr(child, "resource"), options),
    }));
}
function summarizeComponent(element, kind, options) {
    const summary = {
        kind,
        name: attrValue(element, "name"),
        exported: attrBool(element, "exported"),
        enabled: attrBool(element, "enabled"),
        permission: attrValue(element, "permission"),
        process: attrValue(element, "process"),
        label: resolvedValue(attr(element, "label"), options),
    };
    if (kind === "activity" || kind === "activity-alias") {
        const launchMode = attrInt(element, "launchMode");
        summary.launchMode = launchMode === null
            ? attrValue(element, "launchMode")
            : LAUNCH_MODES[launchMode] ?? String(launchMode);
        const orientation = attrInt(element, "screenOrientation");
        summary.screenOrientation = orientation === null
            ? attrValue(element, "screenOrientation")
            : SCREEN_ORIENTATIONS[orientation] ?? String(orientation);
        const configChanges = attrInt(element, "configChanges");
        summary.configChanges = configChanges === null
            ? attrValue(element, "configChanges")
            : decodeFlags(configChanges, CONFIG_CHANGES);
    }
    if (kind === "activity-alias")
        summary.targetActivity = attrValue(element, "targetActivity");
    if (kind === "provider") {
        summary.authorities = attrValue(element, "authorities");
        summary.grantUriPermissions = attrBool(element, "grantUriPermissions");
    }
    if (options.includeIntentFilters) {
        summary.intentFilters = element.children
            .filter((child) => child.name === "intent-filter")
            .map(summarizeIntentFilter);
    }
    if (options.includeMetaData)
        summary.metaData = summarizeMetaData(element, options);
    return summary;
}
const APPLICATION_ATTRIBUTES = [
    "label", "icon", "roundIcon", "name", "debuggable", "allowBackup",
    "supportsRtl", "usesCleartextTraffic", "networkSecurityConfig",
    "requestLegacyExternalStorage", "preserveLegacyExternalStorage",
    "extractNativeLibs", "useEmbeddedDex", "largeHeap", "hardwareAccelerated",
    "theme", "backupAgent", "fullBackupContent", "dataExtractionRules",
    "appCategory", "enableOnBackInvokedCallback", "localeConfig",
];
function summarizeManifest(doc, options) {
    const root = doc.root;
    const children = root?.children ?? [];
    const usesSdk = children.find((child) => child.name === "uses-sdk") ?? null;
    const applicationElement = children.find((child) => child.name === "application") ?? null;
    const application = {};
    for (const name of APPLICATION_ATTRIBUTES) {
        const attribute = attr(applicationElement, name);
        if (!attribute)
            continue;
        if (attribute.typedValue.typeName === "boolean")
            application[name] = attribute.typedValue.data !== 0;
        else
            application[name] = resolvedValue(attribute, options);
    }
    const components = [];
    const kinds = {
        activity: "activity", "activity-alias": "activity-alias",
        service: "service", receiver: "receiver", provider: "provider",
    };
    for (const child of applicationElement?.children ?? []) {
        const kind = kinds[child.name];
        if (kind)
            components.push(summarizeComponent(child, kind, options));
    }
    const queriesElement = children.find((child) => child.name === "queries");
    const queries = { packages: [], intents: [] };
    for (const child of queriesElement?.children ?? []) {
        if (child.name === "package") {
            const name = attrValue(child, "name");
            if (name)
                queries.packages.push(name);
        }
        else if (child.name === "intent") {
            queries.intents.push(summarizeIntentFilter(child));
        }
    }
    return {
        package: attrValue(root, "package"),
        versionCode: attrInt(root, "versionCode"),
        versionName: attrValue(root, "versionName"),
        compileSdkVersion: attrInt(root, "compileSdkVersion"),
        compileSdkVersionCodename: attrValue(root, "compileSdkVersionCodename"),
        platformBuildVersionCode: attrValue(root, "platformBuildVersionCode"),
        platformBuildVersionName: attrValue(root, "platformBuildVersionName"),
        minSdkVersion: attrInt(usesSdk, "minSdkVersion"),
        targetSdkVersion: attrInt(usesSdk, "targetSdkVersion"),
        maxSdkVersion: attrInt(usesSdk, "maxSdkVersion"),
        permissions: children
            .filter((child) => child.name === "uses-permission" || child.name === "uses-permission-sdk-23")
            .map((child) => ({
            name: attrValue(child, "name"),
            maxSdkVersion: attrInt(child, "maxSdkVersion"),
        })),
        declaredPermissions: children
            .filter((child) => child.name === "permission")
            .map((child) => {
            const level = attrInt(child, "protectionLevel");
            return {
                name: attrValue(child, "name"),
                protectionLevel: level === null
                    ? attrValue(child, "protectionLevel")
                    : PROTECTION_LEVELS[level] ?? String(level),
                label: resolvedValue(attr(child, "label"), options),
            };
        }),
        features: children
            .filter((child) => child.name === "uses-feature")
            .map((child) => ({
            name: attrValue(child, "name"),
            required: attrBool(child, "required"),
            glEsVersion: attrValue(child, "glEsVersion"),
        })),
        queries,
        application,
        components,
        metaData: applicationElement && options.includeMetaData
            ? summarizeMetaData(applicationElement, options)
            : [],
        instrumentation: children
            .filter((child) => child.name === "instrumentation")
            .map((child) => ({
            name: attrValue(child, "name"),
            targetPackage: attrValue(child, "targetPackage"),
        })),
        usesLibraries: (applicationElement?.children ?? [])
            .filter((child) => child.name === "uses-library")
            .map((child) => ({
            name: attrValue(child, "name"),
            required: attrBool(child, "required"),
        })),
    };
}
function manifestXmlText(apk, resolveRefs) {
    if (apk.manifestText !== null)
        return apk.manifestText;
    if (!apk.manifestDoc)
        return null;
    return (0, axml_js_1.renderBinaryXml)(apk.manifestDoc, {
        resolveReference: resolveRefs && apk.resourceTable
            ? (id) => (0, arsc_js_1.resolveResource)(apk.resourceTable, id)
            : undefined,
    });
}
function summarizeArchive(apk) {
    const entries = apk.archive.entries;
    const dexFiles = entries
        .filter((entry) => /^classes\d*\.dex$/.test(entry.name))
        .map((entry) => ({ name: entry.name, size: entry.uncompressedSize }));
    const nativeByAbi = new Map();
    for (const entry of entries) {
        const match = /^lib\/([^/]+)\//.exec(entry.name);
        if (!match)
            continue;
        const record = nativeByAbi.get(match[1]) ?? { abi: match[1], count: 0, size: 0 };
        record.count++;
        record.size += entry.uncompressedSize;
        nativeByAbi.set(match[1], record);
    }
    const assets = entries.filter((entry) => entry.name.startsWith("assets/") && !entry.isDirectory);
    const nameCounts = new Map();
    for (const entry of entries)
        nameCounts.set(entry.name, (nameCounts.get(entry.name) ?? 0) + 1);
    const schemes = new Set();
    for (const signer of apk.signingBlock.signers)
        schemes.add(signer.scheme);
    if (entries.some((entry) => (0, signing_js_1.isV1SignatureFile)(entry.name)))
        schemes.add("v1");
    return {
        fileSize: apk.data.length,
        entryCount: entries.length,
        totalCompressed: entries.reduce((sum, entry) => sum + entry.compressedSize, 0),
        totalUncompressed: entries.reduce((sum, entry) => sum + entry.uncompressedSize, 0),
        zip64: apk.archive.zip64,
        archiveComment: apk.archive.comment,
        prefixBytes: apk.archive.prefixBytes,
        dexFiles,
        nativeLibraries: [...nativeByAbi.values()].sort((a, b) => a.abi.localeCompare(b.abi)),
        assetCount: assets.length,
        assetSize: assets.reduce((sum, entry) => sum + entry.uncompressedSize, 0),
        resourceFileCount: entries.filter((entry) => entry.name.startsWith("res/") && !entry.isDirectory).length,
        hasManifest: apk.manifestEntry !== null,
        hasResourcesArsc: apk.resourcesEntry !== null,
        signingSchemes: [...schemes].sort(),
        storedEntryCount: entries.filter((entry) => entry.method === 0).length,
        deflatedEntryCount: entries.filter((entry) => entry.method === 8).length,
        otherMethodCount: entries.filter((entry) => entry.method !== 0 && entry.method !== 8).length,
        duplicateNames: [...nameCounts.entries()].filter(([, count]) => count > 1).map(([name]) => name),
    };
}
function matchesFilter(name, filter, caseInsensitive) {
    if (!filter)
        return true;
    if (filter.includes("*") || filter.includes("?"))
        return (0, zip_js_1.globMatch)(filter, name, caseInsensitive);
    return caseInsensitive
        ? name.toLowerCase().includes(filter.toLowerCase())
        : name.includes(filter);
}
function listEntries(archive, options) {
    const filtered = archive.entries.filter((entry) => matchesFilter(entry.name, options.filter, options.caseInsensitive));
    const sorted = [...filtered].sort((a, b) => {
        if (options.sort === "size")
            return b.uncompressedSize - a.uncompressedSize;
        if (options.sort === "compressed")
            return b.compressedSize - a.compressedSize;
        if (options.sort === "offset")
            return a.localHeaderOffset - b.localHeaderOffset;
        return a.name.localeCompare(b.name);
    });
    const page = sorted.slice(options.offset, options.offset + options.limit);
    return {
        total: filtered.length,
        offset: options.offset,
        returned: page.length,
        entries: page.map((entry) => {
            const base = {
                name: entry.name,
                method: entry.methodName,
                compressed_size: entry.compressedSize,
                uncompressed_size: entry.uncompressedSize,
                is_directory: entry.isDirectory,
            };
            if (options.includeDetail) {
                base.crc32 = entry.crc32.toString(16).padStart(8, "0");
                base.local_header_offset = entry.localHeaderOffset;
                base.data_offset = entry.dataOffset;
                base.alignment_padding = entry.alignmentPadding;
                base.modified = entry.modified;
                base.encrypted = entry.encrypted;
                base.has_data_descriptor = entry.hasDataDescriptor;
                base.extra_fields = entry.extraFields.map((field) => "0x" + field.id.toString(16).padStart(4, "0"));
                if (entry.comment)
                    base.comment = entry.comment;
            }
            return base;
        }),
    };
}
function entryDisplayValue(entry, previewChars) {
    if (entry.isComplex)
        return "(complex, " + (entry.bag?.length ?? 0) + " bag entries)";
    if (!entry.value)
        return "";
    const value = entry.value.value;
    if (previewChars > 0 && value.length > previewChars)
        return value.slice(0, previewChars) + "...";
    return value;
}
function listResources(table, options) {
    const contains = (haystack, needle) => !needle || (options.caseInsensitive
        ? haystack.toLowerCase().includes(needle.toLowerCase())
        : haystack.includes(needle));
    const filtered = table.entries.filter((entry) => (!options.simpleOnly || !entry.isComplex)
        && contains(entry.typeName, options.typeFilter)
        && contains(entry.key, options.nameFilter)
        && contains(entry.value?.value ?? "", options.valueContains));
    const page = filtered.slice(options.offset, options.offset + options.limit);
    return {
        total: filtered.length,
        offset: options.offset,
        returned: page.length,
        resources: page.map((entry) => ({
            id: (0, arsc_js_1.resourceIdHex)(entry.id),
            package: entry.packageName,
            type: entry.typeName,
            name: entry.key,
            config: entry.config || "default",
            value_type: entry.isComplex ? "complex" : entry.value?.typeName ?? "null",
            value: entryDisplayValue(entry, options.stringPreviewChars),
        })),
    };
}
/* ---------- v1 signing ---------- */
function loadV1Signing(apk, maxEntryBytes) {
    const entries = apk.archive.entries;
    const manifestEntry = (0, zip_js_1.findEntry)(apk.archive, "META-INF/MANIFEST.MF") ?? null;
    const signatureFiles = entries.filter((entry) => (0, signing_js_1.isV1SignatureFile)(entry.name)).map((entry) => entry.name);
    const certificateFiles = entries.filter((entry) => (0, signing_js_1.isV1CertificateFile)(entry.name)).map((entry) => entry.name);
    const info = {
        present: signatureFiles.length > 0 || certificateFiles.length > 0,
        manifestFile: manifestEntry ? manifestEntry.name : null,
        signatureFiles,
        certificateFiles,
        sections: [],
        certificates: [],
        errors: [],
    };
    if (manifestEntry) {
        try {
            const bytes = (0, zip_js_1.extractEntry)(apk.data, manifestEntry, { maxBytes: maxEntryBytes });
            info.sections = (0, signing_js_1.parseJarManifest)((0, bytes_js_1.utf8Decode)(bytes));
        }
        catch (error) {
            info.errors.push("MANIFEST.MF: " + (error instanceof Error ? error.message : String(error)));
        }
    }
    for (const name of certificateFiles) {
        const entry = (0, zip_js_1.findEntry)(apk.archive, name);
        if (!entry)
            continue;
        try {
            const bytes = (0, zip_js_1.extractEntry)(apk.data, entry, { maxBytes: maxEntryBytes });
            info.certificates.push(...(0, signing_js_1.certificatesFromPkcs7)(bytes));
        }
        catch (error) {
            info.errors.push(name + ": " + (error instanceof Error ? error.message : String(error)));
        }
    }
    return info;
}
function verifyApk(apk, options) {
    const checks = [];
    const crcFailures = [];
    const crcSkipped = [];
    const misaligned = [];
    const v1DigestFailures = [];
    const notes = [
        "v2/v3 content digests over the whole file are not verified by this slice; signing presence and certificates are reported by apk_signing.",
    ];
    const duplicates = summarizeArchive(apk).duplicateNames;
    checks.push({
        name: "no duplicate entry names",
        ok: duplicates.length === 0,
        detail: duplicates.length === 0 ? apk.archive.entries.length + " entries, all unique" : "duplicates: " + duplicates.join(", "),
    });
    checks.push({
        name: "AndroidManifest.xml present and decodable",
        ok: apk.manifestEntry !== null && apk.manifestError === null,
        detail: apk.manifestEntry === null
            ? "no AndroidManifest.xml entry"
            : apk.manifestError ?? (apk.manifestDoc ? "binary XML decoded" : "plain text XML"),
    });
    const badLocalHeaders = apk.archive.entries.filter((entry) => entry.dataOffset < 0);
    checks.push({
        name: "local headers readable",
        ok: badLocalHeaders.length === 0,
        detail: badLocalHeaders.length === 0
            ? "every entry has a local header"
            : "unreadable: " + badLocalHeaders.map((entry) => entry.name).join(", "),
    });
    if (options.verifyCrc) {
        let checked = 0;
        for (const entry of apk.archive.entries) {
            if (entry.isDirectory)
                continue;
            if (entry.uncompressedSize > options.maxEntryBytes) {
                crcSkipped.push({ name: entry.name, reason: "over max_entry_bytes (" + entry.uncompressedSize + " bytes)" });
                continue;
            }
            try {
                const bytes = (0, zip_js_1.extractEntry)(apk.data, entry, { maxBytes: options.maxEntryBytes, verifyCrc: false });
                const actual = (0, bytes_js_1.crc32)(bytes);
                checked++;
                if (actual !== entry.crc32) {
                    crcFailures.push({
                        name: entry.name,
                        expected: entry.crc32.toString(16).padStart(8, "0"),
                        actual: actual.toString(16).padStart(8, "0"),
                    });
                }
            }
            catch (error) {
                crcSkipped.push({
                    name: entry.name,
                    reason: error instanceof Error ? error.message : String(error),
                });
            }
        }
        checks.push({
            name: "entry CRC32",
            ok: crcFailures.length === 0,
            detail: checked + " entries checked, " + crcFailures.length + " failed, " + crcSkipped.length + " skipped",
        });
    }
    for (const entry of apk.archive.entries) {
        if (entry.method !== 0 || entry.isDirectory || entry.dataOffset < 0)
            continue;
        const padding = entry.dataOffset % options.alignmentBytes;
        if (padding !== 0) {
            misaligned.push({ name: entry.name, dataOffset: entry.dataOffset, padding });
        }
    }
    checks.push({
        name: "stored entries aligned to " + options.alignmentBytes + " bytes",
        ok: misaligned.length === 0,
        detail: misaligned.length === 0
            ? "all stored entries aligned"
            : misaligned.length + " stored entries are not aligned (zipalign would fix this)",
    });
    if (options.checkV1Digests) {
        const v1 = loadV1Signing(apk, options.maxEntryBytes);
        if (!v1.present || v1.sections.length === 0) {
            checks.push({
                name: "v1 manifest digests",
                ok: true,
                detail: "no v1 JAR signing present, nothing to check",
            });
        }
        else {
            let checked = 0;
            for (const section of v1.sections) {
                if (!section.name)
                    continue;
                const entry = (0, zip_js_1.findEntry)(apk.archive, section.name);
                if (!entry) {
                    v1DigestFailures.push({ name: section.name, detail: "listed in MANIFEST.MF but missing from the archive" });
                    continue;
                }
                const sha256Digest = section.attributes["SHA-256-Digest"];
                const sha1Digest = section.attributes["SHA1-Digest"] ?? section.attributes["SHA-1-Digest"];
                if (!sha256Digest && !sha1Digest)
                    continue;
                if (entry.uncompressedSize > options.maxEntryBytes)
                    continue;
                try {
                    const bytes = (0, zip_js_1.extractEntry)(apk.data, entry, { maxBytes: options.maxEntryBytes, verifyCrc: false });
                    const actual = sha256Digest
                        ? (0, bytes_js_1.base64FromBytes)((0, bytes_js_1.sha256)(bytes))
                        : (0, bytes_js_1.base64FromBytes)((0, bytes_js_1.sha1)(bytes));
                    checked++;
                    if (actual !== (sha256Digest ?? sha1Digest)) {
                        v1DigestFailures.push({ name: section.name, detail: "digest mismatch against MANIFEST.MF" });
                    }
                }
                catch (error) {
                    v1DigestFailures.push({
                        name: section.name,
                        detail: error instanceof Error ? error.message : String(error),
                    });
                }
            }
            checks.push({
                name: "v1 manifest digests",
                ok: v1DigestFailures.length === 0,
                detail: checked + " entries checked, " + v1DigestFailures.length + " failed",
            });
        }
    }
    return {
        ok: checks.every((check) => check.ok),
        checks,
        crcFailures,
        crcSkipped,
        misalignedStoredEntries: misaligned,
        v1DigestFailures,
        notes,
    };
}
function planExtract(archive, options) {
    const items = [];
    const skipped = [];
    const usedPaths = new Set();
    let totalBytes = 0;
    for (const entry of archive.entries) {
        if (entry.isDirectory)
            continue;
        if (!matchesFilter(entry.name, options.filter, options.caseInsensitive))
            continue;
        const safe = (0, zip_js_1.safeRelativePath)(entry.name);
        if (safe === null) {
            skipped.push({ name: entry.name, reason: "unsafe path (absolute or contains ..), refused" });
            continue;
        }
        const relativePath = options.flatten ? safe.split("/").pop() : safe;
        if (usedPaths.has(relativePath)) {
            skipped.push({ name: entry.name, reason: "output path " + relativePath + " already claimed by an earlier entry" });
            continue;
        }
        if (entry.uncompressedSize > options.maxEntryBytes) {
            skipped.push({
                name: entry.name,
                reason: entry.uncompressedSize + " bytes uncompressed, over max_entry_bytes " + options.maxEntryBytes,
            });
            continue;
        }
        if (items.length >= options.maxFiles) {
            skipped.push({ name: entry.name, reason: "over the max_files limit of " + options.maxFiles });
            continue;
        }
        if (totalBytes + entry.uncompressedSize > options.maxTotalBytes) {
            skipped.push({
                name: entry.name,
                reason: "would exceed max_extract_total_bytes " + options.maxTotalBytes,
            });
            continue;
        }
        usedPaths.add(relativePath);
        totalBytes += entry.uncompressedSize;
        items.push({ entry, relativePath });
    }
    return { items, skipped, totalBytes };
}
