"use strict";
/**
 * Notification trigger persistence for Operit 3 (com.operit.notification_triggers).
 *
 * State lives in one JSON file in the plugin config dir
 * (ToolPkg.getConfigDir()), never in the Core generic preference store:
 * that store only opens files declared in the Rust preference schema, and
 * an undeclared file crashes the model picker with
 * "Undeclared preference owner" (Dec 9, 2026 model filter crash, fixed in
 * commit 0a3e051c4). Files in the plugin config dir have no such trap.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TRIGGER_STATE_FILE = void 0;
exports.loadTriggerState = loadTriggerState;
exports.saveTriggerState = saveTriggerState;
const rules_1 = require("./rules");
exports.TRIGGER_STATE_FILE = "notification_triggers.json";
function statePath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.TRIGGER_STATE_FILE}`;
}
function readContent(value) {
    return typeof value === "string" ? value : value.content;
}
async function loadTriggerState(deps) {
    const path = statePath(deps);
    let found;
    try {
        found = await deps.files.exists(path);
    }
    catch {
        return (0, rules_1.defaultTriggerState)();
    }
    if (!found.exists)
        return (0, rules_1.defaultTriggerState)();
    const raw = readContent(await deps.files.read(path));
    if (raw.trim() === "")
        return (0, rules_1.defaultTriggerState)();
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch {
        throw new Error("Notification trigger state file is not valid JSON; rules were not loaded, and nothing was overwritten.");
    }
    return (0, rules_1.validateState)(parsed);
}
async function saveTriggerState(deps, state) {
    const path = statePath(deps);
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(path, JSON.stringify((0, rules_1.validateState)(state), null, 2));
}
