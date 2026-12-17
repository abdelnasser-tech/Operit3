import { loadAppUpdateConfig, saveAppUpdateConfig, type FileDeps } from "./config";
import { checkForUpdate, downloadLatestApk, installDownloadedApk, loadUpdateStatus, type UpdateRuntime } from "./updates";

function fileDeps(): FileDeps {
  return {
    configDir: ToolPkg.getConfigDir(),
    files: Tools.Files,
  };
}

function defaultRuntime(): UpdateRuntime {
  return {
    async http(request) {
      const response: any = await Tools.Net.http({
        url: request.url,
        method: request.method,
        headers: request.headers,
        body: request.body,
      });
      return {
        status: typeof response?.statusCode === "number" ? response.statusCode : 0,
        body: String(response?.content ?? ""),
        ok: typeof response?.statusCode === "number" && response.statusCode >= 200 && response.statusCode < 300,
      };
    },
    async installApp(path, options) {
      const result: any = await Tools.System.installApp(
        path,
        options.selfUpdate,
        options.silentInstall,
        options.expectedSha256,
      );
      return {
        success: result?.success === true,
        message: typeof result?.details === "string" ? result.details : undefined,
        installState: typeof result?.installState === "string" ? result.installState : undefined,
      };
    },
    now(): number {
      return Date.now();
    },
  };
}

/**
 * Automatic check on the 60-second clock, gated by the configured
 * interval. Auto-install only runs when the user enabled it; otherwise
 * the check just updates the status for check_update / status to report.
 */
export async function onClock(): Promise<void> {
  try {
    const deps = fileDeps();
    const config = await loadAppUpdateConfig(deps);
    if (!config.autoCheck) return;
    const status = await loadUpdateStatus(deps);
    if (status.lastCheckAt !== 0 && Date.now() - status.lastCheckAt < config.checkIntervalHours * 3600000) return;
    const runtime = defaultRuntime();
    const result = await checkForUpdate(config, deps, runtime);
    if (config.autoInstall && result.status.updateAvailable) {
      await downloadLatestApk(config, deps, runtime);
      await installDownloadedApk(config, deps, runtime);
    }
  } catch {
    // Never throw from a host hook; the next manual check reports the error.
  }
}

/** Registers the hourly-gated auto-check. No app-create hook: a check on every cold start would burn the 60/hour unauthenticated GitHub quota. */
export function registerToolPkg(): boolean {
  ToolPkg.registerHostEventHook({
    id: "app_updates_clock", source: "interval",
    trigger: { kind: "interval", intervalMs: 60000 }, function: onClock,
  });
  return true;
}

export { loadAppUpdateConfig, saveAppUpdateConfig, defaultRuntime };
