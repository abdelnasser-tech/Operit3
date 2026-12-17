"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const config_js_1 = require("../src/config.js");
const updates_js_1 = require("../src/updates.js");
const fake_runtime_js_1 = require("./support/fake_runtime.js");
function tempDir(prefix = "app_updates_test_") {
    return node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), prefix));
}
function makeFileDeps(dir) {
    return {
        configDir: dir,
        files: {
            async exists(p) { return { exists: node_fs_1.default.existsSync(p) }; },
            async read(p) { return { content: node_fs_1.default.readFileSync(p, "utf8") }; },
            async mkdir(p) { node_fs_1.default.mkdirSync(p, { recursive: true }); return {}; },
            async write(p, content) { node_fs_1.default.mkdirSync(node_path_1.default.dirname(p), { recursive: true }); node_fs_1.default.writeFileSync(p, content, "utf8"); return {}; },
            async download(_url, destination) {
                node_fs_1.default.mkdirSync(node_path_1.default.dirname(destination), { recursive: true });
                node_fs_1.default.writeFileSync(destination, "fake-apk-bytes");
                return {};
            },
        },
    };
}
(0, node_test_1.test)("compareTags orders releases, prereleases, and preview numbers", () => {
    strict_1.default.equal((0, updates_js_1.compareTags)("v1.2.3", "v1.2.3"), 0);
    strict_1.default.equal((0, updates_js_1.compareTags)("v1.2.4", "v1.2.3"), 1);
    strict_1.default.equal((0, updates_js_1.compareTags)("v1.2.3", "v1.2.4"), -1);
    strict_1.default.equal((0, updates_js_1.compareTags)("v2.0.0", "v2.0.0-preview.50"), 1);
    strict_1.default.equal((0, updates_js_1.compareTags)("v2.0.0-preview.51", "v2.0.0-preview.50"), 1);
    strict_1.default.equal((0, updates_js_1.compareTags)("v2.0.0-preview.50", "v2.0.0-preview.51"), -1);
    strict_1.default.equal((0, updates_js_1.compareTags)("2.0.0", "v2.0.0"), 0);
});
(0, node_test_1.test)("parseRelease reads tag, name, date, and assets; pickApkAsset prefers arm64 APKs", () => {
    const release = (0, updates_js_1.parseRelease)(JSON.stringify({
        tag_name: "v1.0.0",
        name: "Release 1",
        published_at: "2026-01-01T00:00:00Z",
        body: "notes",
        assets: [
            { name: "app-universal.apk", browser_download_url: "https://x/u.apk", size: 100 },
            { name: "app-arm64-v8a.apk", browser_download_url: "https://x/a.apk", size: 200, digest: `sha256:${"b".repeat(64)}` },
            { name: "checksums.txt", browser_download_url: "https://x/c.txt", size: 10 },
        ],
    }));
    strict_1.default.equal(release.tag, "v1.0.0");
    strict_1.default.equal(release.assets.length, 3);
    strict_1.default.equal((0, updates_js_1.pickApkAsset)(release.assets)?.name, "app-arm64-v8a.apk");
    strict_1.default.equal((0, updates_js_1.pickApkAsset)(release.assets)?.sha256, "b".repeat(64));
    strict_1.default.equal(release.assets[0].sha256, "");
    strict_1.default.equal((0, updates_js_1.pickApkAsset)([{ name: "notes.txt", downloadUrl: "https://x", size: 1, sha256: "" }]), null);
    strict_1.default.throws(() => (0, updates_js_1.parseRelease)("{}"), /tag_name/);
});
(0, node_test_1.test)("parseLatestCommit reads the first commit's short message and date", () => {
    const commit = (0, updates_js_1.parseLatestCommit)(JSON.stringify([
        { sha: "abc123", commit: { message: "Fix it\n\nbody", committer: { date: "2026-12-09T00:00:00Z" } } },
    ]));
    strict_1.default.equal(commit.sha, "abc123");
    strict_1.default.equal(commit.message, "Fix it");
    strict_1.default.equal(commit.date, "2026-12-09T00:00:00Z");
    strict_1.default.throws(() => (0, updates_js_1.parseLatestCommit)("[]"), /no commits/);
});
(0, node_test_1.test)("checkForUpdate reports an update when the release is newer than installed", async () => {
    const deps = makeFileDeps(tempDir());
    const runtime = new fake_runtime_js_1.FakeUpdateRuntime();
    const config = { ...(0, config_js_1.defaultAppUpdateConfig)(), installedTag: "v2.0.0-preview.50" };
    const result = await (0, updates_js_1.checkForUpdate)(config, deps, runtime);
    strict_1.default.equal(result.status.updateAvailable, true);
    strict_1.default.equal(result.status.latestTag, "v2.0.0-preview.51");
    strict_1.default.match(result.summary, /Update available/);
    strict_1.default.match(result.summary, /newer than installed v2\.0\.0-preview\.50/);
});
(0, node_test_1.test)("checkForUpdate reports up to date when installed matches the release", async () => {
    const deps = makeFileDeps(tempDir());
    const runtime = new fake_runtime_js_1.FakeUpdateRuntime();
    const config = { ...(0, config_js_1.defaultAppUpdateConfig)(), installedTag: "v2.0.0-preview.51" };
    const result = await (0, updates_js_1.checkForUpdate)(config, deps, runtime);
    strict_1.default.equal(result.status.updateAvailable, false);
    strict_1.default.match(result.summary, /up to date/);
});
(0, node_test_1.test)("checkForUpdate without an installed tag reports the release but claims no update", async () => {
    const deps = makeFileDeps(tempDir());
    const runtime = new fake_runtime_js_1.FakeUpdateRuntime();
    const result = await (0, updates_js_1.checkForUpdate)((0, config_js_1.defaultAppUpdateConfig)(), deps, runtime);
    strict_1.default.equal(result.status.updateAvailable, false);
    strict_1.default.match(result.summary, /Installed tag is unknown/);
});
(0, node_test_1.test)("checkForUpdate with no releases reports the latest commit instead", async () => {
    const deps = makeFileDeps(tempDir());
    const runtime = new fake_runtime_js_1.FakeUpdateRuntime();
    runtime.releaseStatus = 404;
    const result = await (0, updates_js_1.checkForUpdate)((0, config_js_1.defaultAppUpdateConfig)(), deps, runtime);
    strict_1.default.equal(result.status.updateAvailable, false);
    strict_1.default.equal(result.status.noReleaseAssets, true);
    strict_1.default.equal(result.status.latestCommit?.sha, "abcdef1234567890");
    strict_1.default.match(result.summary, /has no GitHub releases/);
    strict_1.default.match(result.summary, /Latest commit is abcdef123456/);
});
(0, node_test_1.test)("checkForUpdate reports a rate limit plainly", async () => {
    const deps = makeFileDeps(tempDir());
    const runtime = new fake_runtime_js_1.FakeUpdateRuntime();
    runtime.releaseStatus = 403;
    const result = await (0, updates_js_1.checkForUpdate)((0, config_js_1.defaultAppUpdateConfig)(), deps, runtime);
    strict_1.default.match(result.summary, /rate limit/);
    const status = await (0, updates_js_1.loadUpdateStatus)(deps);
    strict_1.default.match(status.lastError, /rate limit/);
});
(0, node_test_1.test)("download and install round-trip records the installed tag", async () => {
    const dir = tempDir();
    const deps = makeFileDeps(dir);
    const runtime = new fake_runtime_js_1.FakeUpdateRuntime();
    const config = { ...(0, config_js_1.defaultAppUpdateConfig)(), installedTag: "v2.0.0-preview.50", downloadDir: node_path_1.default.join(dir, "dl") };
    await (0, updates_js_1.checkForUpdate)(config, deps, runtime);
    const downloaded = await (0, updates_js_1.downloadLatestApk)(config, deps, runtime);
    strict_1.default.ok(downloaded.path.endsWith("operit3-2.0.0-preview.51.apk"));
    strict_1.default.ok(node_fs_1.default.existsSync(downloaded.path));
    // Second download reuses the already-downloaded file.
    const again = await (0, updates_js_1.downloadLatestApk)(config, deps, runtime);
    strict_1.default.equal(again.path, downloaded.path);
    const installed = await (0, updates_js_1.installDownloadedApk)(config, deps, runtime);
    strict_1.default.equal(installed.installed, true);
    strict_1.default.match(installed.message, /versionCode is now 2070/);
    strict_1.default.deepEqual(runtime.installed, [downloaded.path]);
    strict_1.default.deepEqual(runtime.installOptions, [{
            selfUpdate: true,
            silentInstall: false,
            expectedSha256: "a".repeat(64),
        }]);
    const { loadAppUpdateConfig } = await Promise.resolve().then(() => __importStar(require("../src/config.js")));
    const savedConfig = await loadAppUpdateConfig(deps);
    strict_1.default.equal(savedConfig.installedTag, "v2.0.0-preview.51");
});
(0, node_test_1.test)("install without a download throws a clear error", async () => {
    const deps = makeFileDeps(tempDir());
    const runtime = new fake_runtime_js_1.FakeUpdateRuntime();
    await strict_1.default.rejects(() => (0, updates_js_1.installDownloadedApk)((0, config_js_1.defaultAppUpdateConfig)(), deps, runtime), /No APK has been downloaded/);
});
(0, node_test_1.test)("config normalization rejects bad repos and keeps large intervals", () => {
    strict_1.default.equal((0, config_js_1.normalizeRepo)("not a repo", "fallback/repo"), "fallback/repo");
    strict_1.default.equal((0, config_js_1.normalizeRepo)("owner/repo", "fallback/repo"), "owner/repo");
    const normalized = (0, config_js_1.normalizeAppUpdateConfig)({ checkIntervalHours: 9999, autoInstall: "yes" });
    strict_1.default.equal(normalized.checkIntervalHours, 9999);
    strict_1.default.equal(normalized.autoInstall, false);
});
(0, node_test_1.test)("download is refused when the release asset has no SHA-256 digest", async () => {
    const dir = tempDir();
    const deps = makeFileDeps(dir);
    const runtime = new fake_runtime_js_1.FakeUpdateRuntime();
    runtime.releaseBody = JSON.stringify({
        tag_name: "v2.0.0-preview.51",
        assets: [{ name: "operit3.apk", browser_download_url: "https://example.com/o.apk", size: 10 }],
    });
    const config = { ...(0, config_js_1.defaultAppUpdateConfig)(), installedTag: "v2.0.0-preview.50", downloadDir: node_path_1.default.join(dir, "dl") };
    await (0, updates_js_1.checkForUpdate)(config, deps, runtime);
    await strict_1.default.rejects(() => (0, updates_js_1.downloadLatestApk)(config, deps, runtime), /no GitHub SHA-256 digest/);
});
(0, node_test_1.test)("installer_opened does not record the installed tag, silent follows auto-install", async () => {
    const dir = tempDir();
    const deps = makeFileDeps(dir);
    const runtime = new fake_runtime_js_1.FakeUpdateRuntime();
    runtime.installState = "installer_opened";
    const config = { ...(0, config_js_1.defaultAppUpdateConfig)(), installedTag: "v2.0.0-preview.50", downloadDir: node_path_1.default.join(dir, "dl"), autoInstall: true };
    await (0, updates_js_1.checkForUpdate)(config, deps, runtime);
    await (0, updates_js_1.downloadLatestApk)(config, deps, runtime);
    const result = await (0, updates_js_1.installDownloadedApk)(config, deps, runtime);
    strict_1.default.equal(result.installed, false);
    strict_1.default.match(result.message, /nothing is recorded as installed yet/);
    strict_1.default.equal(runtime.installOptions[0].silentInstall, true);
    const { loadAppUpdateConfig } = await Promise.resolve().then(() => __importStar(require("../src/config.js")));
    const savedConfig = await loadAppUpdateConfig(deps);
    strict_1.default.notEqual(savedConfig.installedTag, "v2.0.0-preview.51");
    const status = await (0, updates_js_1.loadUpdateStatus)(deps);
    strict_1.default.notEqual(status.downloadedPath, "");
});
