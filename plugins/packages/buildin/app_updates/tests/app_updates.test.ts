import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { defaultAppUpdateConfig, normalizeAppUpdateConfig, normalizeRepo } from "../src/config.js";
import {
  checkForUpdate,
  compareTags,
  downloadLatestApk,
  installDownloadedApk,
  loadUpdateStatus,
  parseLatestCommit,
  parseRelease,
  pickApkAsset,
} from "../src/updates.js";
import { FakeUpdateRuntime } from "./support/fake_runtime.js";

function tempDir(prefix = "app_updates_test_"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeFileDeps(dir: string) {
  return {
    configDir: dir,
    files: {
      async exists(p: string) { return { exists: fs.existsSync(p) }; },
      async read(p: string) { return { content: fs.readFileSync(p, "utf8") }; },
      async mkdir(p: string) { fs.mkdirSync(p, { recursive: true }); return {}; },
      async write(p: string, content: string) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content, "utf8"); return {}; },
      async download(_url: string, destination: string) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.writeFileSync(destination, "fake-apk-bytes");
        return {};
      },
    },
  };
}

test("compareTags orders releases, prereleases, and preview numbers", () => {
  assert.equal(compareTags("v1.2.3", "v1.2.3"), 0);
  assert.equal(compareTags("v1.2.4", "v1.2.3"), 1);
  assert.equal(compareTags("v1.2.3", "v1.2.4"), -1);
  assert.equal(compareTags("v2.0.0", "v2.0.0-preview.50"), 1);
  assert.equal(compareTags("v2.0.0-preview.51", "v2.0.0-preview.50"), 1);
  assert.equal(compareTags("v2.0.0-preview.50", "v2.0.0-preview.51"), -1);
  assert.equal(compareTags("2.0.0", "v2.0.0"), 0);
});

test("parseRelease reads tag, name, date, and assets; pickApkAsset prefers arm64 APKs", () => {
  const release = parseRelease(JSON.stringify({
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
  assert.equal(release.tag, "v1.0.0");
  assert.equal(release.assets.length, 3);
  assert.equal(pickApkAsset(release.assets)?.name, "app-arm64-v8a.apk");
  assert.equal(pickApkAsset(release.assets)?.sha256, "b".repeat(64));
  assert.equal(release.assets[0].sha256, "");
  assert.equal(pickApkAsset([{ name: "notes.txt", downloadUrl: "https://x", size: 1, sha256: "" }]), null);
  assert.throws(() => parseRelease("{}"), /tag_name/);
});

test("parseLatestCommit reads the first commit's short message and date", () => {
  const commit = parseLatestCommit(JSON.stringify([
    { sha: "abc123", commit: { message: "Fix it\n\nbody", committer: { date: "2026-12-09T00:00:00Z" } } },
  ]));
  assert.equal(commit.sha, "abc123");
  assert.equal(commit.message, "Fix it");
  assert.equal(commit.date, "2026-12-09T00:00:00Z");
  assert.throws(() => parseLatestCommit("[]"), /no commits/);
});

test("checkForUpdate reports an update when the release is newer than installed", async () => {
  const deps = makeFileDeps(tempDir());
  const runtime = new FakeUpdateRuntime();
  const config = { ...defaultAppUpdateConfig(), installedTag: "v2.0.0-preview.50" };
  const result = await checkForUpdate(config, deps, runtime);
  assert.equal(result.status.updateAvailable, true);
  assert.equal(result.status.latestTag, "v2.0.0-preview.51");
  assert.match(result.summary, /Update available/);
  assert.match(result.summary, /newer than installed v2\.0\.0-preview\.50/);
});

test("checkForUpdate reports up to date when installed matches the release", async () => {
  const deps = makeFileDeps(tempDir());
  const runtime = new FakeUpdateRuntime();
  const config = { ...defaultAppUpdateConfig(), installedTag: "v2.0.0-preview.51" };
  const result = await checkForUpdate(config, deps, runtime);
  assert.equal(result.status.updateAvailable, false);
  assert.match(result.summary, /up to date/);
});

test("checkForUpdate without an installed tag reports the release but claims no update", async () => {
  const deps = makeFileDeps(tempDir());
  const runtime = new FakeUpdateRuntime();
  const result = await checkForUpdate(defaultAppUpdateConfig(), deps, runtime);
  assert.equal(result.status.updateAvailable, false);
  assert.match(result.summary, /Installed tag is unknown/);
});

test("checkForUpdate with no releases reports the latest commit instead", async () => {
  const deps = makeFileDeps(tempDir());
  const runtime = new FakeUpdateRuntime();
  runtime.releaseStatus = 404;
  const result = await checkForUpdate(defaultAppUpdateConfig(), deps, runtime);
  assert.equal(result.status.updateAvailable, false);
  assert.equal(result.status.noReleaseAssets, true);
  assert.equal(result.status.latestCommit?.sha, "abcdef1234567890");
  assert.match(result.summary, /has no GitHub releases/);
  assert.match(result.summary, /Latest commit is abcdef123456/);
});

test("checkForUpdate reports a rate limit plainly", async () => {
  const deps = makeFileDeps(tempDir());
  const runtime = new FakeUpdateRuntime();
  runtime.releaseStatus = 403;
  const result = await checkForUpdate(defaultAppUpdateConfig(), deps, runtime);
  assert.match(result.summary, /rate limit/);
  const status = await loadUpdateStatus(deps);
  assert.match(status.lastError, /rate limit/);
});

test("download and install round-trip records the installed tag", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const runtime = new FakeUpdateRuntime();
  const config = { ...defaultAppUpdateConfig(), installedTag: "v2.0.0-preview.50", downloadDir: path.join(dir, "dl") };
  await checkForUpdate(config, deps, runtime);
  const downloaded = await downloadLatestApk(config, deps, runtime);
  assert.ok(downloaded.path.endsWith("operit3-2.0.0-preview.51.apk"));
  assert.ok(fs.existsSync(downloaded.path));
  // Second download reuses the already-downloaded file.
  const again = await downloadLatestApk(config, deps, runtime);
  assert.equal(again.path, downloaded.path);
  const installed = await installDownloadedApk(config, deps, runtime);
  assert.equal(installed.installed, true);
  assert.match(installed.message, /versionCode is now 2070/);
  assert.deepEqual(runtime.installed, [downloaded.path]);
  assert.deepEqual(runtime.installOptions, [{
    selfUpdate: true,
    silentInstall: false,
    expectedSha256: "a".repeat(64),
  }]);
  const { loadAppUpdateConfig } = await import("../src/config.js");
  const savedConfig = await loadAppUpdateConfig(deps);
  assert.equal(savedConfig.installedTag, "v2.0.0-preview.51");
});

test("install without a download throws a clear error", async () => {
  const deps = makeFileDeps(tempDir());
  const runtime = new FakeUpdateRuntime();
  await assert.rejects(() => installDownloadedApk(defaultAppUpdateConfig(), deps, runtime), /No APK has been downloaded/);
});

test("config normalization rejects bad repos and keeps large intervals", () => {
  assert.equal(normalizeRepo("not a repo", "fallback/repo"), "fallback/repo");
  assert.equal(normalizeRepo("owner/repo", "fallback/repo"), "owner/repo");
  const normalized = normalizeAppUpdateConfig({ checkIntervalHours: 9999, autoInstall: "yes" });
  assert.equal(normalized.checkIntervalHours, 9999);
  assert.equal(normalized.autoInstall, false);
});

test("download is refused when the release asset has no SHA-256 digest", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const runtime = new FakeUpdateRuntime();
  runtime.releaseBody = JSON.stringify({
    tag_name: "v2.0.0-preview.51",
    assets: [{ name: "operit3.apk", browser_download_url: "https://example.com/o.apk", size: 10 }],
  });
  const config = { ...defaultAppUpdateConfig(), installedTag: "v2.0.0-preview.50", downloadDir: path.join(dir, "dl") };
  await checkForUpdate(config, deps, runtime);
  await assert.rejects(() => downloadLatestApk(config, deps, runtime), /no GitHub SHA-256 digest/);
});

test("installer_opened does not record the installed tag, silent follows auto-install", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const runtime = new FakeUpdateRuntime();
  runtime.installState = "installer_opened";
  const config = { ...defaultAppUpdateConfig(), installedTag: "v2.0.0-preview.50", downloadDir: path.join(dir, "dl"), autoInstall: true };
  await checkForUpdate(config, deps, runtime);
  await downloadLatestApk(config, deps, runtime);
  const result = await installDownloadedApk(config, deps, runtime);
  assert.equal(result.installed, false);
  assert.match(result.message, /nothing is recorded as installed yet/);
  assert.equal(runtime.installOptions[0].silentInstall, true);
  const { loadAppUpdateConfig } = await import("../src/config.js");
  const savedConfig = await loadAppUpdateConfig(deps);
  assert.notEqual(savedConfig.installedTag, "v2.0.0-preview.51");
  const status = await loadUpdateStatus(deps);
  assert.notEqual(status.downloadedPath, "");
});
