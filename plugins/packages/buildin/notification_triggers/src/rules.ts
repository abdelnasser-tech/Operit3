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

export type RuleActionKind = "notify" | "post_to_chat" | "open_app" | "run_command";

export interface RuleAction {
  kind: RuleActionKind;
  /** post_to_chat: chat id to post the matched notification into. */
  chatId?: string;
  /** post_to_chat: message template. {package}, {text}, {time} are replaced. Empty means the default template. */
  message?: string;
  /** open_app: package name to launch. Empty means the notification's own package. */
  packageName?: string;
  /** run_command: shell command to run in the default terminal profile. */
  command?: string;
  /** run_command: foreground wait in ms, 0..120000, default 20000. */
  waitMs?: number;
}

export interface NotificationRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Exact Android package name to watch, e.g. com.whatsapp. Empty means any app. */
  packageFilter: string;
  /** How matchText is interpreted. */
  matchKind: "keyword" | "regex";
  /** Keyword (case-insensitive substring) or regular expression, matched against the notification text. Empty means match every notification from the package filter. */
  matchText: string;
  /** Whether ongoing (persistent) notifications are included. Default false. */
  includeOngoing: boolean;
  /** Minimum seconds between two firings of this rule, 0..86400. Default 0 (fire on every new match). */
  cooldownSeconds: number;
  actions: RuleAction[];
}

export interface NotificationEntry {
  packageName: string;
  text: string;
  timestamp: number;
}

export interface FiredEvent {
  id: string;
  ruleId: string;
  ruleName: string;
  packageName: string;
  text: string;
  timestamp: number;
  firedAt: number;
  actions: string[];
  errors: string[];
}

export interface TriggerState {
  version: number;
  rules: NotificationRule[];
  /** Dedupe keys of notifications already seen, oldest first, capped at MAX_SEEN. */
  seen: string[];
  events: FiredEvent[];
  /** Last fired time (ms) per rule id, for cooldowns. */
  lastFiredByRule: Record<string, number>;
}

export const MAX_SEEN = 100000;
export const MAX_EVENTS = 10000;

export function defaultTriggerState(): TriggerState {
  return { version: 1, rules: [], seen: [], events: [], lastFiredByRule: {} };
}

export function notificationKey(entry: NotificationEntry): string {
  return `${entry.packageName}\n${entry.timestamp}\n${entry.text}`;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

/** Validates one action; throws with a plain-language message on the first problem. */
export function validateAction(action: unknown, index: number): RuleAction {
  if (action === null || typeof action !== "object" || Array.isArray(action)) {
    throw new Error(`actions[${index}] must be an object`);
  }
  const a = action as Record<string, unknown>;
  const kind = a.kind;
  if (kind !== "notify" && kind !== "post_to_chat" && kind !== "open_app" && kind !== "run_command") {
    throw new Error(`actions[${index}].kind must be notify, post_to_chat, open_app, or run_command`);
  }
  const out: RuleAction = { kind };
  if (kind === "post_to_chat") {
    if (!isNonEmptyString(a.chatId)) throw new Error(`actions[${index}].chatId is required for post_to_chat`);
    out.chatId = (a.chatId as string).trim();
    if (typeof a.message === "string") out.message = a.message;
  }
  if (kind === "open_app" && typeof a.packageName === "string" && a.packageName.trim() !== "") {
    out.packageName = a.packageName.trim();
  }
  if (kind === "run_command") {
    if (!isNonEmptyString(a.command)) throw new Error(`actions[${index}].command is required for run_command`);
    out.command = a.command as string;
    out.waitMs = clampInt(a.waitMs, 0, 2147483647, 20000);
  }
  return out;
}

/** Validates a rule as the user/model supplied it; throws on the first problem. Returns a clean copy. */
export function validateRule(input: unknown): NotificationRule {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("rule must be an object");
  }
  const r = input as Record<string, unknown>;
  if (!isNonEmptyString(r.name)) throw new Error("rule.name is required");
  if (typeof r.packageFilter !== "string") throw new Error("rule.packageFilter must be a string (empty means any app)");
  const matchKind = r.matchKind === undefined ? "keyword" : r.matchKind;
  if (matchKind !== "keyword" && matchKind !== "regex") {
    throw new Error("rule.matchKind must be keyword or regex");
  }
  if (typeof r.matchText !== "string") throw new Error("rule.matchText must be a string (empty means match everything)");
  if (matchKind === "regex" && r.matchText.trim() !== "") {
    try {
      new RegExp(r.matchText as string, "i");
    } catch (e) {
      throw new Error(`rule.matchText is not a valid regular expression: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (!Array.isArray(r.actions) || r.actions.length === 0) {
    throw new Error("rule.actions must be a non-empty list with at least one action");
  }
  return {
    id: isNonEmptyString(r.id) ? (r.id as string).trim() : newRuleId(),
    name: (r.name as string).trim(),
    enabled: r.enabled === undefined ? true : r.enabled === true,
    packageFilter: (r.packageFilter as string).trim(),
    matchKind,
    matchText: r.matchText as string,
    includeOngoing: r.includeOngoing === true,
    cooldownSeconds: clampInt(r.cooldownSeconds, 0, Number.MAX_SAFE_INTEGER, 0),
    actions: (r.actions as unknown[]).map((a, i) => validateAction(a, i)),
  };
}

export function newRuleId(): string {
  return `rule_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000000).toString(36)}`;
}

/** Whether one notification matches one rule. Does not consider enabled or cooldown. */
export function ruleMatches(rule: NotificationRule, entry: NotificationEntry): boolean {
  if (rule.packageFilter !== "" && entry.packageName !== rule.packageFilter) return false;
  const text = rule.matchText.trim();
  if (text === "") return true;
  if (rule.matchKind === "keyword") {
    return entry.text.toLowerCase().includes(text.toLowerCase());
  }
  try {
    return new RegExp(rule.matchText, "i").test(entry.text);
  } catch {
    return false;
  }
}

/** Renders a post_to_chat message template. Unknown placeholders are left as-is. */
export function renderTemplate(template: string, entry: NotificationEntry): string {
  const time = new Date(entry.timestamp).toISOString();
  // split/join instead of replaceAll: the package targets es2020, where replaceAll does not exist.
  return template.split("{package}").join(entry.packageName).split("{text}").join(entry.text).split("{time}").join(time);
}

export const DEFAULT_POST_TEMPLATE =
  "New notification from {package} at {time}:\n{text}";

export interface PollOutcome {
  /** Rules that fired, in rule order, each with its matched entry. */
  fired: { rule: NotificationRule; entry: NotificationEntry }[];
  /** Notifications that were new this poll, whether or not any rule matched. */
  fresh: NotificationEntry[];
}

/**
 * Pure matching step: given the notifications currently posted and the
 * persisted state, returns which rules fire and which notifications are
 * new. Callers execute the actions and then call applyPoll to persist the
 * new seen keys, events, and cooldown timestamps.
 */
export function matchNotifications(
  entries: NotificationEntry[],
  state: TriggerState,
  now: number,
): PollOutcome {
  const seen = new Set(state.seen);
  const fired: { rule: NotificationRule; entry: NotificationEntry }[] = [];
  const fresh: NotificationEntry[] = [];
  for (const entry of entries) {
    const key = notificationKey(entry);
    if (seen.has(key)) continue;
    fresh.push(entry);
    seen.add(key);
    for (const rule of state.rules) {
      if (!rule.enabled) continue;
      if (!ruleMatches(rule, entry)) continue;
      const last = state.lastFiredByRule[rule.id];
      if (last !== undefined && rule.cooldownSeconds > 0 && now - last < rule.cooldownSeconds * 1000) continue;
      fired.push({ rule, entry });
    }
  }
  return { fired, fresh };
}

/** Persists the result of a poll: new seen keys (capped), events (capped), cooldowns. */
export function applyPoll(
  state: TriggerState,
  outcome: PollOutcome,
  events: FiredEvent[],
  now: number,
): TriggerState {
  const seen = [...state.seen];
  for (const entry of outcome.fresh) {
    const key = notificationKey(entry);
    if (!seen.includes(key)) seen.push(key);
  }
  while (seen.length > MAX_SEEN) seen.shift();
  const mergedEvents = [...events, ...state.events].slice(0, MAX_EVENTS);
  const lastFiredByRule = { ...state.lastFiredByRule };
  for (const f of outcome.fired) lastFiredByRule[f.rule.id] = now;
  return { ...state, seen, events: mergedEvents, lastFiredByRule };
}

/** Validates a whole persisted state file; throws on the first problem instead of silently wiping rules. */
export function validateState(input: unknown): TriggerState {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("notification trigger state must be an object");
  }
  const s = input as Record<string, unknown>;
  if (s.version !== 1 && s.version !== undefined) throw new Error(`Unsupported notification trigger state version: ${String(s.version)}`);
  const rules = Array.isArray(s.rules) ? (s.rules as unknown[]).map((r) => validateRule(r)) : [];
  const seen = Array.isArray(s.seen) ? (s.seen as unknown[]).filter((k): k is string => typeof k === "string") : [];
  const events = Array.isArray(s.events) ? (s.events as unknown[]).filter((e): e is FiredEvent => e !== null && typeof e === "object") : [];
  const lastFiredByRule: Record<string, number> = {};
  if (s.lastFiredByRule !== null && typeof s.lastFiredByRule === "object" && !Array.isArray(s.lastFiredByRule)) {
    for (const [k, v] of Object.entries(s.lastFiredByRule as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v)) lastFiredByRule[k] = v;
    }
  }
  return { version: 1, rules, seen: seen.slice(-MAX_SEEN), events: events.slice(0, MAX_EVENTS), lastFiredByRule };
}
