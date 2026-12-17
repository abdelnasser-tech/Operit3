/* METADATA
{
    "api_version": "2.0.1",
    "name": "app_update_tools",
    "display_name": {
        "zh": "应用更新工具",
        "en": "App Update Tools"
    },
    "description": {
        "zh": "检查 GitHub 发布、下载并安装应用更新。",
        "en": "Check a GitHub repo's latest release, download its APK, and install it. Auto-install is off by default. For repos with no releases, the latest commit is reported instead."
    },
    "category": "System",
    "tools": [
        {
            "name": "check_update",
            "description": { "zh": "检查应用更新。", "en": "Check the configured GitHub repo for a newer release. installed_tag is the tag currently installed (e.g. v2.0.0-preview.50); giving it saves it for future comparisons. With no installed tag, the check reports the latest release without claiming it is newer. If the repo has no releases, the latest commit is reported instead." },
            "parameters": [
                { "name": "repo", "description": { "zh": "GitHub 仓库 owner/repo", "en": "GitHub repo as owner/repo. Default is the configured repo." }, "type": "string", "required": false },
                { "name": "installed_tag", "description": { "zh": "当前已安装的 tag", "en": "Tag of the currently installed build, saved for future comparisons." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "download_update",
            "description": { "zh": "下载最新版本的 APK。", "en": "Download the latest release's APK (arm64 preferred) into the download folder. Refused when the release asset has no GitHub SHA-256 digest to verify against. Run check_update first." },
            "parameters": []
        },
        {
            "name": "install_update",
            "description": { "zh": "安装已下载的 APK。", "en": "Install the downloaded APK as a verified self-update: package name, signer certificate, not-older versionCode, and release SHA-256 are checked first, and wrong package, signer, hash, or older versions are refused. Silent install without a tap only when auto-install is enabled and Shizuku or root is granted; otherwise the system installer opens. The installed tag is recorded only after a completed install." },
            "parameters": [
                { "name": "path", "description": { "zh": "APK 路径，默认用已下载的", "en": "APK path to install. Default is the downloaded update." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "app_update_status",
            "description": { "zh": "查看更新状态。", "en": "Show the update status: last check, latest release or commit, whether an update is available, and any downloaded APK." },
            "parameters": []
        }
    ]
}*/

import { loadAppUpdateConfig, saveAppUpdateConfig, normalizeRepo } from "../config";
import { defaultRuntime } from "../main";
import {
  checkForUpdate,
  downloadLatestApk,
  installDownloadedApk,
  loadUpdateStatus,
  type UpdateRuntime,
} from "../updates";

async function deps() {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

function runtime(): UpdateRuntime {
  return defaultRuntime();
}

async function wrap<TParams>(handler: (params: TParams) => Promise<unknown>, params: TParams): Promise<void> {
  try {
    complete(await handler(params));
  } catch (error) {
    complete({ success: false, message: error instanceof Error ? error.message : String(error) });
  }
}

async function checkUpdate(params: { repo?: string; installed_tag?: string }): Promise<unknown> {
  const d = await deps();
  let config = await loadAppUpdateConfig(d);
  if (params.repo) config = { ...config, repo: normalizeRepo(params.repo, config.repo) };
  if (params.installed_tag) config = { ...config, installedTag: params.installed_tag.trim() };
  await saveAppUpdateConfig(d, config);
  const result = await checkForUpdate(config, d, runtime());
  return { success: true, results: result.summary, update_available: result.status.updateAvailable, latest_tag: result.status.latestTag };
}

async function downloadUpdate(): Promise<unknown> {
  const d = await deps();
  const config = await loadAppUpdateConfig(d);
  const downloaded = await downloadLatestApk(config, d, runtime());
  return { success: true, results: `Downloaded ${downloaded.asset} (${downloaded.tag}) to ${downloaded.path}. Install it with install_update.`, path: downloaded.path };
}

async function installUpdate(params: { path?: string }): Promise<unknown> {
  const d = await deps();
  const config = await loadAppUpdateConfig(d);
  const result = await installDownloadedApk(config, d, runtime(), params.path);
  return { success: result.installed, results: result.message };
}

async function status(): Promise<unknown> {
  const d = await deps();
  const config = await loadAppUpdateConfig(d);
  const s = await loadUpdateStatus(d);
  const lines = [
    `Repo: ${config.repo}, installed tag: ${config.installedTag || "unknown"}, auto-check: ${config.autoCheck ? `on (every ${config.checkIntervalHours}h)` : "off"}, auto-install: ${config.autoInstall ? "on" : "off"}`,
    s.lastCheckAt === 0
      ? "Never checked yet. Run check_update."
      : `Last check: ${new Date(s.lastCheckAt).toISOString()}`,
    s.latestTag !== "" ? `Latest release: ${s.latestTag}${s.latestName !== "" ? ` (${s.latestName})` : ""}${s.latestPublishedAt !== "" ? `, published ${s.latestPublishedAt}` : ""}` : "No release found.",
    s.latestCommit !== null ? `Latest commit: ${s.latestCommit.sha.slice(0, 12)} (${s.latestCommit.date || "date unknown"}): ${s.latestCommit.message || "(no message)"}` : "",
    s.updateAvailable ? "Update available: download it with download_update." : "No update available.",
    s.downloadedPath !== "" ? `Downloaded: ${s.downloadedPath} (${s.downloadedTag}), SHA-256 ${s.downloadedSha256 || "not recorded"}` : "",
    s.lastError !== "" ? `Last error: ${s.lastError}` : "",
  ].filter((l) => l !== "");
  return { success: true, results: lines.join("\n") };
}

exports.check_update = (params: { repo?: string; installed_tag?: string }) => wrap(checkUpdate, params);
exports.download_update = () => wrap(downloadUpdate, undefined as never);
exports.install_update = (params: { path?: string }) => wrap(installUpdate, params);
exports.app_update_status = () => wrap(status, undefined as never);
