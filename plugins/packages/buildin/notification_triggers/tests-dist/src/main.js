"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveTriggerState = exports.loadTriggerState = void 0;
exports.onClock = onClock;
exports.registerToolPkg = registerToolPkg;
const config_1 = require("./config");
Object.defineProperty(exports, "loadTriggerState", { enumerable: true, get: function () { return config_1.loadTriggerState; } });
Object.defineProperty(exports, "saveTriggerState", { enumerable: true, get: function () { return config_1.saveTriggerState; } });
const poll_1 = require("./poll");
const runtime_1 = require("./packages/runtime");
function fileDeps() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
/** Runs one poll cycle. A failure here must never break the host clock hook. */
async function onClock() {
    try {
        await (0, poll_1.pollNotifications)({ ...fileDeps(), runtime: (0, runtime_1.realRuntimeForTools)() });
    }
    catch {
        // Poll failures are recorded on the next successful poll's fresh set; never throw from a hook.
    }
}
/** Registers the 60-second poll plus start/resume checks, the daily_life reminder pattern. */
function registerToolPkg() {
    ToolPkg.registerHostEventHook({
        id: "notification_triggers_clock", source: "interval",
        trigger: { kind: "interval", intervalMs: 60000 }, function: onClock,
    });
    ToolPkg.registerAppLifecycleHook({
        id: "notification_triggers_start", event: "application_on_create", function: onClock,
    });
    ToolPkg.registerHostEventHook({
        id: "notification_triggers_resume", source: "broadcast",
        trigger: { kind: "broadcast", topic: "app.lifecycle.resumed" }, function: onClock,
    });
    return true;
}
