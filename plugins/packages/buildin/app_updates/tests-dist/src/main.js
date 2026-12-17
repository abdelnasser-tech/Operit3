"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveAppUpdateConfig = exports.loadAppUpdateConfig = void 0;
exports.onClock = onClock;
exports.registerToolPkg = registerToolPkg;
exports.defaultRuntime = defaultRuntime;
const config_1 = require("./config");
Object.defineProperty(exports, "loadAppUpdateConfig", { enumerable: true, get: function () { return config_1.loadAppUpdateConfig; } });
Object.defineProperty(exports, "saveAppUpdateConfig", { enumerable: true, get: function () { return config_1.saveAppUpdateConfig; } });
const updates_1 = require("./updates");
function fileDeps() {
    return {
        configDir: ToolPkg.getConfigDir(),
        files: Tools.Files,
    };
}
function defaultRuntime() {
    return {
        async http(request) {
            const response = await Tools.Net.http({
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
            const result = await Tools.System.installApp(path, options.selfUpdate, options.silentInstall, options.expectedSha256);
            return {
                success: result?.success === true,
                message: typeof result?.details === "string" ? result.details : undefined,
                installState: typeof result?.installState === "string" ? result.installState : undefined,
            };
        },
        now() {
            return Date.now();
        },
    };
}
/**
 * Automatic check on the 60-second clock, gated by the configured
 * interval. Auto-install only runs when the user enabled it; otherwise
 * the check just updates the status for check_update / status to report.
 */
async function onClock() {
    try {
        const deps = fileDeps();
        const config = await (0, config_1.loadAppUpdateConfig)(deps);
        if (!config.autoCheck)
            return;
        const status = await (0, updates_1.loadUpdateStatus)(deps);
        if (status.lastCheckAt !== 0 && Date.now() - status.lastCheckAt < config.checkIntervalHours * 3600000)
            return;
        const runtime = defaultRuntime();
        const result = await (0, updates_1.checkForUpdate)(config, deps, runtime);
        if (config.autoInstall && result.status.updateAvailable) {
            await (0, updates_1.downloadLatestApk)(config, deps, runtime);
            await (0, updates_1.installDownloadedApk)(config, deps, runtime);
        }
    }
    catch {
        // Never throw from a host hook; the next manual check reports the error.
    }
}
/** Registers the hourly-gated auto-check. No app-create hook: a check on every cold start would burn the 60/hour unauthenticated GitHub quota. */
function registerToolPkg() {
    ToolPkg.registerHostEventHook({
        id: "app_updates_clock", source: "interval",
        trigger: { kind: "interval", intervalMs: 60000 }, function: onClock,
    });
    return true;
}
