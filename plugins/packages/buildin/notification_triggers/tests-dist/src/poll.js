"use strict";
/**
 * Notification polling for Operit 3.
 *
 * The host has no notification broadcast topic (ToolPkgBroadcastTopic has
 * lifecycle, power, screen, battery, network, and bluetooth topics, but no
 * notification.posted), so this polls Tools.System.getNotifications on the
 * 60-second interval host hook, the same pattern daily_life uses for
 * reminders. The interval host hook is an exact Android alarm that
 * survives process death and reboot and starts the runtime to run this
 * poll, so notification triggers fire with the process dead too.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificationKey = void 0;
exports.pollNotifications = pollNotifications;
exports.renderEvent = renderEvent;
const config_1 = require("./config");
const rules_1 = require("./rules");
Object.defineProperty(exports, "notificationKey", { enumerable: true, get: function () { return rules_1.notificationKey; } });
/** One poll cycle: fetch, match, run actions, persist. Never throws for a single bad rule or action; errors are recorded on the event. */
async function pollNotifications(deps) {
    const state = await (0, config_1.loadTriggerState)(deps);
    const enabled = state.rules.filter((r) => r.enabled);
    const includeOngoing = enabled.some((r) => r.includeOngoing);
    let entries = [];
    try {
        entries = await deps.runtime.getNotifications(50, includeOngoing);
    }
    catch (error) {
        return { checked: 0, fresh: 0, fired: [] };
    }
    const now = deps.runtime.now();
    const outcome = (0, rules_1.matchNotifications)(entries, state, now);
    const fired = [];
    for (const { rule, entry } of outcome.fired) {
        fired.push(await fireRule(rule, entry, deps.runtime, now));
    }
    const next = (0, rules_1.applyPoll)(state, outcome, fired, now);
    await (0, config_1.saveTriggerState)(deps, next);
    return { checked: entries.length, fresh: outcome.fresh.length, fired };
}
async function fireRule(rule, entry, runtime, now) {
    const done = [];
    const errors = [];
    for (const action of rule.actions) {
        try {
            if (action.kind === "notify") {
                await runtime.sendNotification(entry.text, `Notification trigger: ${rule.name}`);
                done.push("notify");
            }
            else if (action.kind === "post_to_chat") {
                const template = action.message !== undefined && action.message !== "" ? action.message : rules_1.DEFAULT_POST_TEMPLATE;
                await runtime.postToChat(action.chatId, (0, rules_1.renderTemplate)(template, entry));
                done.push(`post_to_chat:${action.chatId}`);
            }
            else if (action.kind === "open_app") {
                await runtime.startApp(action.packageName !== undefined && action.packageName !== "" ? action.packageName : entry.packageName);
                done.push(`open_app:${action.packageName !== undefined && action.packageName !== "" ? action.packageName : entry.packageName}`);
            }
            else if (action.kind === "run_command") {
                const result = await runtime.terminalRun(action.command, action.waitMs ?? 20000);
                if (result.exitCode !== 0) {
                    errors.push(`run_command exited ${result.exitCode}: ${result.output.slice(0, 200)}`);
                }
                else {
                    done.push("run_command");
                }
            }
        }
        catch (error) {
            errors.push(`${action.kind}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    return {
        id: `event_${now.toString(36)}_${Math.floor(Math.random() * 1000000).toString(36)}`,
        ruleId: rule.id,
        ruleName: rule.name,
        packageName: entry.packageName,
        text: entry.text,
        timestamp: entry.timestamp,
        firedAt: now,
        actions: done,
        errors,
    };
}
/** Human-readable one-line summary of a fired event, for tools and logs. Never includes more than 200 chars of notification text. */
function renderEvent(event) {
    const text = event.text.length > 200 ? `${event.text.slice(0, 200)}...` : event.text;
    const actions = event.actions.length > 0 ? event.actions.join(", ") : "no action succeeded";
    const errors = event.errors.length > 0 ? `; errors: ${event.errors.join("; ")}` : "";
    return `[${new Date(event.firedAt).toISOString()}] ${event.ruleName} (${event.packageName}): ${text} -> ${actions}${errors}`;
}
