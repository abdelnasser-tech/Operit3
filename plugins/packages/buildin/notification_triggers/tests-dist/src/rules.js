"use strict";
/**
 * Notification trigger rules for Operit 3 (com.operit.notification_triggers).
 *
 * Copied from AutoXiao'er in timschneeb/awesome-shizuku#ai-agents:
 * "On-device AI agent that visually operates Android apps, with scheduled,
 * notification, and ClawBot task triggers." Operit 3 already had scheduled
 * triggers (workflow package: cron schedules, app_open, and system broadcast
 * events) but no notification trigger at all: the host exposes
 * Tools.System.getNotifications, and system_tools only wrapped it as a
 * read-only tool. This package closes that gap.
 *
 * Host limitation, stated plainly: NotificationEntry carries only
 * packageName, text, and timestamp. There is no title/body split, no
 * notification id, and no ongoing flag on the entry itself, so a rule that
 * excludes ongoing notifications cannot tell an ongoing notification apart
 * from a normal one once it is in the list. The poller therefore fetches
 * with include_ongoing=true only when at least one enabled rule asks for
 * ongoing notifications, and rules default to includeOngoing=false.
 * Dedupe key is package + timestamp + text, which is stable for one posted
 * notification; a reposted notification with a new timestamp fires again,
 * which is the correct behaviour for a new message.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_POST_TEMPLATE = exports.MAX_EVENTS = exports.MAX_SEEN = void 0;
exports.defaultTriggerState = defaultTriggerState;
exports.notificationKey = notificationKey;
exports.validateAction = validateAction;
exports.validateRule = validateRule;
exports.newRuleId = newRuleId;
exports.ruleMatches = ruleMatches;
exports.renderTemplate = renderTemplate;
exports.matchNotifications = matchNotifications;
exports.applyPoll = applyPoll;
exports.validateState = validateState;
exports.MAX_SEEN = 100000;
exports.MAX_EVENTS = 10000;
function defaultTriggerState() {
    return { version: 1, rules: [], seen: [], events: [], lastFiredByRule: {} };
}
function notificationKey(entry) {
    return `${entry.packageName}\n${entry.timestamp}\n${entry.text}`;
}
function isNonEmptyString(value) {
    return typeof value === "string" && value.trim() !== "";
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
/** Validates one action; throws with a plain-language message on the first problem. */
function validateAction(action, index) {
    if (action === null || typeof action !== "object" || Array.isArray(action)) {
        throw new Error(`actions[${index}] must be an object`);
    }
    const a = action;
    const kind = a.kind;
    if (kind !== "notify" && kind !== "post_to_chat" && kind !== "open_app" && kind !== "run_command") {
        throw new Error(`actions[${index}].kind must be notify, post_to_chat, open_app, or run_command`);
    }
    const out = { kind };
    if (kind === "post_to_chat") {
        if (!isNonEmptyString(a.chatId))
            throw new Error(`actions[${index}].chatId is required for post_to_chat`);
        out.chatId = a.chatId.trim();
        if (typeof a.message === "string")
            out.message = a.message;
    }
    if (kind === "open_app" && typeof a.packageName === "string" && a.packageName.trim() !== "") {
        out.packageName = a.packageName.trim();
    }
    if (kind === "run_command") {
        if (!isNonEmptyString(a.command))
            throw new Error(`actions[${index}].command is required for run_command`);
        out.command = a.command;
        out.waitMs = clampInt(a.waitMs, 0, 2147483647, 20000);
    }
    return out;
}
/** Validates a rule as the user/model supplied it; throws on the first problem. Returns a clean copy. */
function validateRule(input) {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("rule must be an object");
    }
    const r = input;
    if (!isNonEmptyString(r.name))
        throw new Error("rule.name is required");
    if (typeof r.packageFilter !== "string")
        throw new Error("rule.packageFilter must be a string (empty means any app)");
    const matchKind = r.matchKind === undefined ? "keyword" : r.matchKind;
    if (matchKind !== "keyword" && matchKind !== "regex") {
        throw new Error("rule.matchKind must be keyword or regex");
    }
    if (typeof r.matchText !== "string")
        throw new Error("rule.matchText must be a string (empty means match everything)");
    if (matchKind === "regex" && r.matchText.trim() !== "") {
        try {
            new RegExp(r.matchText, "i");
        }
        catch (e) {
            throw new Error(`rule.matchText is not a valid regular expression: ${e instanceof Error ? e.message : String(e)}`);
        }
    }
    if (!Array.isArray(r.actions) || r.actions.length === 0) {
        throw new Error("rule.actions must be a non-empty list with at least one action");
    }
    return {
        id: isNonEmptyString(r.id) ? r.id.trim() : newRuleId(),
        name: r.name.trim(),
        enabled: r.enabled === undefined ? true : r.enabled === true,
        packageFilter: r.packageFilter.trim(),
        matchKind,
        matchText: r.matchText,
        includeOngoing: r.includeOngoing === true,
        cooldownSeconds: clampInt(r.cooldownSeconds, 0, Number.MAX_SAFE_INTEGER, 0),
        actions: r.actions.map((a, i) => validateAction(a, i)),
    };
}
function newRuleId() {
    return `rule_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000000).toString(36)}`;
}
/** Whether one notification matches one rule. Does not consider enabled or cooldown. */
function ruleMatches(rule, entry) {
    if (rule.packageFilter !== "" && entry.packageName !== rule.packageFilter)
        return false;
    const text = rule.matchText.trim();
    if (text === "")
        return true;
    if (rule.matchKind === "keyword") {
        return entry.text.toLowerCase().includes(text.toLowerCase());
    }
    try {
        return new RegExp(rule.matchText, "i").test(entry.text);
    }
    catch {
        return false;
    }
}
/** Renders a post_to_chat message template. Unknown placeholders are left as-is. */
function renderTemplate(template, entry) {
    const time = new Date(entry.timestamp).toISOString();
    // split/join instead of replaceAll: the package targets es2020, where replaceAll does not exist.
    return template.split("{package}").join(entry.packageName).split("{text}").join(entry.text).split("{time}").join(time);
}
exports.DEFAULT_POST_TEMPLATE = "New notification from {package} at {time}:\n{text}";
/**
 * Pure matching step: given the notifications currently posted and the
 * persisted state, returns which rules fire and which notifications are
 * new. Callers execute the actions and then call applyPoll to persist the
 * new seen keys, events, and cooldown timestamps.
 */
function matchNotifications(entries, state, now) {
    const seen = new Set(state.seen);
    const fired = [];
    const fresh = [];
    for (const entry of entries) {
        const key = notificationKey(entry);
        if (seen.has(key))
            continue;
        fresh.push(entry);
        seen.add(key);
        for (const rule of state.rules) {
            if (!rule.enabled)
                continue;
            if (!ruleMatches(rule, entry))
                continue;
            const last = state.lastFiredByRule[rule.id];
            if (last !== undefined && rule.cooldownSeconds > 0 && now - last < rule.cooldownSeconds * 1000)
                continue;
            fired.push({ rule, entry });
        }
    }
    return { fired, fresh };
}
/** Persists the result of a poll: new seen keys (capped), events (capped), cooldowns. */
function applyPoll(state, outcome, events, now) {
    const seen = [...state.seen];
    for (const entry of outcome.fresh) {
        const key = notificationKey(entry);
        if (!seen.includes(key))
            seen.push(key);
    }
    while (seen.length > exports.MAX_SEEN)
        seen.shift();
    const mergedEvents = [...events, ...state.events].slice(0, exports.MAX_EVENTS);
    const lastFiredByRule = { ...state.lastFiredByRule };
    for (const f of outcome.fired)
        lastFiredByRule[f.rule.id] = now;
    return { ...state, seen, events: mergedEvents, lastFiredByRule };
}
/** Validates a whole persisted state file; throws on the first problem instead of silently wiping rules. */
function validateState(input) {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("notification trigger state must be an object");
    }
    const s = input;
    if (s.version !== 1 && s.version !== undefined)
        throw new Error(`Unsupported notification trigger state version: ${String(s.version)}`);
    const rules = Array.isArray(s.rules) ? s.rules.map((r) => validateRule(r)) : [];
    const seen = Array.isArray(s.seen) ? s.seen.filter((k) => typeof k === "string") : [];
    const events = Array.isArray(s.events) ? s.events.filter((e) => e !== null && typeof e === "object") : [];
    const lastFiredByRule = {};
    if (s.lastFiredByRule !== null && typeof s.lastFiredByRule === "object" && !Array.isArray(s.lastFiredByRule)) {
        for (const [k, v] of Object.entries(s.lastFiredByRule)) {
            if (typeof v === "number" && Number.isFinite(v))
                lastFiredByRule[k] = v;
        }
    }
    return { version: 1, rules, seen: seen.slice(-exports.MAX_SEEN), events: events.slice(0, exports.MAX_EVENTS), lastFiredByRule };
}
