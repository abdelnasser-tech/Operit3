"use strict";
/**
 * App update checking for Operit 3.
 *
 * Idea from Talos in timschneeb/awesome-shizuku#ai-agents (Shizuku
 * enables silent self-updates); no Talos code is used. Install goes
 * through Tools.System.installApp with selfUpdate set, so Android
 * verifies package name, signer certificate, not-older versionCode, and
 * the release SHA-256 before installing, and refuses on any mismatch.
 * Silent install without a tap happens only when auto-install is
 * enabled (off by default) and Shizuku or root is granted; otherwise
 * the system installer opens.
 *
 * Honest limits, stated in the tool results, not hidden:
 * - GitHub releases are checked unauthenticated (60 requests/hour). A
 *   rate limit is reported as a rate limit, not as "no update".
 * - Repos with no releases, such as Operit3 itself (its APKs are Actions
 *   artifacts, which need a token to download), report the latest commit
 *   instead. check_update never claims an installable update exists when
 *   there is no downloadable APK.
 * - The installed version cannot be read from the device: listApps returns
 *   package names only, no versionName/versionCode. Comparison therefore
 *   uses the stored installedTag, which the user (or the install step)
 *   sets. With no installedTag, the check reports the latest release and
 *   says it cannot tell whether it is newer.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_DOWNLOAD_DIR = exports.APP_UPDATE_STATUS_FILE = void 0;
exports.defaultUpdateStatus = defaultUpdateStatus;
exports.compareTags = compareTags;
exports.parseRelease = parseRelease;
exports.parseLatestCommit = parseLatestCommit;
exports.pickApkAsset = pickApkAsset;
exports.loadUpdateStatus = loadUpdateStatus;
exports.saveUpdateStatus = saveUpdateStatus;
exports.checkForUpdate = checkForUpdate;
exports.downloadLatestApk = downloadLatestApk;
exports.installDownloadedApk = installDownloadedApk;
const config_1 = require("./config");
exports.APP_UPDATE_STATUS_FILE = "app_updates_status.json";
exports.DEFAULT_DOWNLOAD_DIR = "/sdcard/Download/Operit3";
function defaultUpdateStatus() {
    return {
        lastCheckAt: 0,
        latestTag: "",
        latestName: "",
        latestPublishedAt: "",
        latestCommit: null,
        updateAvailable: false,
        noReleaseAssets: false,
        downloadedPath: "",
        downloadedTag: "",
        downloadedSha256: "",
        lastError: "",
    };
}
/** Compares version tags: strips a leading v, compares numeric core parts, then prerelease (a release beats the same core with a prerelease). Returns -1, 0, or 1. */
function compareTags(a, b) {
    const clean = (t) => {
        const noV = t.trim().replace(/^v/i, "");
        const [corePart, ...preParts] = noV.split("-");
        const core = corePart.split(".").map((p) => {
            const n = parseInt(p.replace(/[^0-9]/g, ""), 10);
            return Number.isFinite(n) ? n : 0;
        });
        const pre = preParts.join("-").split(".").filter((p) => p !== "");
        return { core, pre };
    };
    const A = clean(a);
    const B = clean(b);
    const len = Math.max(A.core.length, B.core.length);
    for (let i = 0; i < len; i++) {
        const d = (A.core[i] ?? 0) - (B.core[i] ?? 0);
        if (d !== 0)
            return d < 0 ? -1 : 1;
    }
    if (A.pre.length === 0 && B.pre.length === 0)
        return 0;
    if (A.pre.length === 0)
        return 1;
    if (B.pre.length === 0)
        return -1;
    const plen = Math.max(A.pre.length, B.pre.length);
    for (let i = 0; i < plen; i++) {
        const ap = A.pre[i];
        const bp = B.pre[i];
        if (ap === undefined)
            return -1;
        if (bp === undefined)
            return 1;
        const an = parseInt(ap, 10);
        const bn = parseInt(bp, 10);
        if (Number.isFinite(an) && Number.isFinite(bn) && String(an) === ap && String(bn) === bp) {
            if (an !== bn)
                return an < bn ? -1 : 1;
        }
        else if (ap !== bp) {
            return ap < bp ? -1 : 1;
        }
    }
    return 0;
}
function parseRelease(body) {
    let parsed;
    try {
        parsed = JSON.parse(body);
    }
    catch {
        throw new Error("GitHub returned a release response that is not JSON.");
    }
    const r = parsed;
    if (typeof r.tag_name !== "string")
        throw new Error("GitHub release response has no tag_name.");
    const assets = [];
    if (Array.isArray(r.assets)) {
        for (const a of r.assets) {
            if (typeof a.name === "string" && typeof a.browser_download_url === "string") {
                const digest = typeof a.digest === "string" ? a.digest : "";
                const sha256 = /^sha256:[0-9a-f]{64}$/.test(digest) ? digest.slice("sha256:".length) : "";
                assets.push({ name: a.name, downloadUrl: a.browser_download_url, size: typeof a.size === "number" ? a.size : 0, sha256 });
            }
        }
    }
    return {
        tag: r.tag_name,
        name: typeof r.name === "string" ? r.name : r.tag_name,
        publishedAt: typeof r.published_at === "string" ? r.published_at : "",
        body: typeof r.body === "string" ? r.body : "",
        assets,
    };
}
function parseLatestCommit(body) {
    let parsed;
    try {
        parsed = JSON.parse(body);
    }
    catch {
        throw new Error("GitHub returned a commit response that is not JSON.");
    }
    if (!Array.isArray(parsed) || parsed.length === 0)
        throw new Error("GitHub returned no commits for this repo.");
    const first = parsed[0];
    const commit = first.commit;
    const message = commit !== undefined && typeof commit.message === "string" ? commit.message.split("\n")[0] : "";
    const date = commit !== undefined && typeof commit.committer === "object" && commit.committer !== null
        ? String(commit.committer.date ?? "")
        : "";
    return { sha: typeof first.sha === "string" ? first.sha : "", message, date };
}
/**
 * Picks the APK to download. Operit 3 ships arm64-v8a only, so an arm64
 * asset wins; otherwise the first .apk wins. Non-APK assets (checksums,
 * notes) are never picked.
 */
function pickApkAsset(assets) {
    const apks = assets.filter((a) => a.name.toLowerCase().endsWith(".apk"));
    if (apks.length === 0)
        return null;
    const scored = apks.map((a) => {
        const lower = a.name.toLowerCase();
        let score = 0;
        if (lower.includes("arm64"))
            score += 2;
        if (lower.includes("universal"))
            score += 1;
        if (lower.includes("release"))
            score += 1;
        return { asset: a, score };
    });
    scored.sort((x, y) => y.score - x.score);
    return scored[0].asset;
}
function statusPath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.APP_UPDATE_STATUS_FILE}`;
}
async function loadUpdateStatus(deps) {
    const base = defaultUpdateStatus();
    let found;
    try {
        found = await deps.files.exists(statusPath(deps));
    }
    catch {
        return base;
    }
    if (!found.exists)
        return base;
    const raw = await deps.files.read(statusPath(deps));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "")
        return base;
    try {
        const parsed = JSON.parse(text);
        return { ...base, ...parsed };
    }
    catch {
        return base;
    }
}
async function saveUpdateStatus(deps, status) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(statusPath(deps), JSON.stringify(status, null, 2));
}
const GITHUB_HEADERS = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Operit3-App-Updates",
};
/** Checks the repo's latest release (and latest commit when there is no release). Updates and persists the status. */
async function checkForUpdate(config, deps, runtime) {
    const status = await loadUpdateStatus(deps);
    status.lastCheckAt = runtime.now();
    status.lastError = "";
    const releaseResponse = await runtime.http({
        url: `https://api.github.com/repos/${config.repo}/releases/latest`,
        method: "GET",
        headers: GITHUB_HEADERS,
    });
    if (releaseResponse.status === 404) {
        // No releases at all (Operit3's own case). Report the latest commit instead.
        const commitResponse = await runtime.http({
            url: `https://api.github.com/repos/${config.repo}/commits?per_page=1`,
            method: "GET",
            headers: GITHUB_HEADERS,
        });
        if (!commitResponse.ok) {
            status.lastError = `GitHub commit check failed with HTTP ${commitResponse.status}.`;
            await saveUpdateStatus(deps, status);
            return { status, summary: status.lastError };
        }
        const commit = parseLatestCommit(commitResponse.body);
        status.latestCommit = commit;
        status.latestTag = "";
        status.noReleaseAssets = true;
        status.updateAvailable = false;
        await saveUpdateStatus(deps, status);
        const installed = config.installedTag !== "" ? ` Installed tag is ${config.installedTag}.` : "";
        return {
            status,
            summary: `${config.repo} has no GitHub releases, so there is no APK to download. Latest commit is ${commit.sha.slice(0, 12)} (${commit.date || "date unknown"}): ${commit.message || "(no message)"}.${installed} Operit 3 builds ship as Actions artifacts, not releases, so they cannot be self-installed from here yet.`,
        };
    }
    if (releaseResponse.status === 403) {
        status.lastError = "GitHub rate limit reached (unauthenticated API allows 60 requests/hour). Try again later; no update check was completed.";
        await saveUpdateStatus(deps, status);
        return { status, summary: status.lastError };
    }
    if (!releaseResponse.ok) {
        status.lastError = `GitHub release check failed with HTTP ${releaseResponse.status}.`;
        await saveUpdateStatus(deps, status);
        return { status, summary: status.lastError };
    }
    const release = parseRelease(releaseResponse.body);
    status.latestTag = release.tag;
    status.latestName = release.name;
    status.latestPublishedAt = release.publishedAt;
    status.latestCommit = null;
    const asset = pickApkAsset(release.assets);
    status.noReleaseAssets = asset === null;
    if (config.installedTag === "") {
        status.updateAvailable = false;
        await saveUpdateStatus(deps, status);
        return {
            status,
            summary: `Latest release for ${config.repo} is ${release.tag} (${release.publishedAt || "date unknown"})${asset === null ? ", but it has no APK asset to download" : `, APK: ${asset.name} (${Math.round(asset.size / 1048576)} MB)`}. Installed tag is unknown, so I cannot tell whether it is newer. Set the installed tag with check_update's installed_tag to compare.`,
        };
    }
    status.updateAvailable = asset !== null && compareTags(release.tag, config.installedTag) > 0;
    await saveUpdateStatus(deps, status);
    if (asset === null) {
        return { status, summary: `Latest release for ${config.repo} is ${release.tag}, newer than installed ${config.installedTag}, but it has no APK asset to download, so nothing can be installed.` };
    }
    if (!status.updateAvailable) {
        return { status, summary: `No update: installed ${config.installedTag} is up to date with the latest release ${release.tag} for ${config.repo}.` };
    }
    return {
        status,
        summary: `Update available for ${config.repo}: ${release.tag} (${release.publishedAt || "date unknown"}) is newer than installed ${config.installedTag}. APK: ${asset.name} (${Math.round(asset.size / 1048576)} MB). Download it with download_update, then install it with install_update.`,
    };
}
/** Downloads the latest release's APK into the download dir. Returns the local path. */
async function downloadLatestApk(config, deps, runtime) {
    const status = await loadUpdateStatus(deps);
    if (status.latestTag === "") {
        await checkForUpdate(config, deps, runtime);
    }
    const fresh = await loadUpdateStatus(deps);
    if (fresh.latestTag === "")
        throw new Error("No release found to download. Run check_update first.");
    if (fresh.noReleaseAssets)
        throw new Error(`Release ${fresh.latestTag} has no APK asset to download.`);
    if (fresh.downloadedTag === fresh.latestTag && fresh.downloadedPath !== "" && fresh.downloadedSha256 !== "") {
        return { path: fresh.downloadedPath, tag: fresh.latestTag, asset: fresh.downloadedPath.split("/").pop() ?? "" };
    }
    const releaseResponse = await runtime.http({
        url: `https://api.github.com/repos/${config.repo}/releases/latest`,
        method: "GET",
        headers: GITHUB_HEADERS,
    });
    if (!releaseResponse.ok)
        throw new Error(`GitHub release check failed with HTTP ${releaseResponse.status}.`);
    const asset = pickApkAsset(parseRelease(releaseResponse.body).assets);
    if (asset === null)
        throw new Error(`Release ${fresh.latestTag} has no APK asset to download.`);
    if (asset.sha256 === "") {
        throw new Error(`Update refused: release ${fresh.latestTag} asset ${asset.name} has no GitHub SHA-256 digest, so it cannot be verified before install.`);
    }
    const dir = config.downloadDir !== "" ? config.downloadDir : exports.DEFAULT_DOWNLOAD_DIR;
    const path = `${dir.endsWith("/") ? dir.slice(0, -1) : dir}/${asset.name}`;
    await deps.files.mkdir(dir, true).catch(() => undefined);
    await deps.files.download(asset.downloadUrl, path);
    const next = { ...fresh, downloadedPath: path, downloadedTag: fresh.latestTag, downloadedSha256: asset.sha256 };
    await saveUpdateStatus(deps, next);
    return { path, tag: fresh.latestTag, asset: asset.name };
}
/**
 * Installs a downloaded APK as a verified self-update. Android refuses
 * wrong package, wrong signer, older versionCode, or SHA-256 mismatch.
 * Silent install runs only when auto-install is enabled; the installed
 * tag is recorded only when the host reports a completed install, never
 * when it merely opened the system installer.
 */
async function installDownloadedApk(config, deps, runtime, path) {
    const status = await loadUpdateStatus(deps);
    const target = path !== undefined && path !== "" ? path : status.downloadedPath;
    if (target === "")
        throw new Error("No APK has been downloaded yet. Run download_update first.");
    if (status.downloadedSha256 === "" || target !== status.downloadedPath) {
        throw new Error("Update refused: no release SHA-256 is recorded for this APK. Run download_update so the package is verified against release metadata before install.");
    }
    const result = await runtime.installApp(target, {
        selfUpdate: true,
        silentInstall: config.autoInstall,
        expectedSha256: status.downloadedSha256,
    });
    if (!result.success) {
        return { installed: false, message: `Install refused or failed: ${result.message ?? "the host installer reported failure"}.` };
    }
    if (result.installState !== "completed") {
        return {
            installed: false,
            message: `Verified update package handed to the system installer (${result.installState ?? "installer_opened"}). Confirm the install dialog to finish; nothing is recorded as installed yet. ${result.message ?? ""}`.trim(),
        };
    }
    const next = { ...status, downloadedPath: "", downloadedTag: "", downloadedSha256: "" };
    await saveUpdateStatus(deps, next);
    if (status.latestTag !== "") {
        await (0, config_1.saveAppUpdateConfig)(deps, { ...config, installedTag: status.latestTag });
    }
    return { installed: true, message: result.message ?? `Update installed${status.latestTag !== "" ? ` (${status.latestTag})` : ""}.` };
}
