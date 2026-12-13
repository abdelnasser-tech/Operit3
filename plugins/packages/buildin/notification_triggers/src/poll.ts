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

import { loadTriggerState, saveTriggerState, type FileDeps } from "./config";
import {
  applyPoll,
  DEFAULT_POST_TEMPLATE,
  matchNotifications,
  notificationKey,
  renderTemplate,
  type FiredEvent,
  type NotificationEntry,
  type NotificationRule,
  type TriggerState,
} from "./rules";

export interface NotificationRuntime {
  getNotifications(limit: number, includeOngoing: boolean): Promise<NotificationEntry[]>;
  sendNotification(message: string, title?: string): Promise<unknown>;
  startApp(packageName: string): Promise<unknown>;
  terminalRun(command: string, waitMs: number): Promise<{ output: string; exitCode: number }>;
  postToChat(chatId: string, message: string): Promise<unknown>;
  now(): number;
}

export interface PollDeps extends FileDeps {
  runtime: NotificationRuntime;
}

export interface PollResult {
  checked: number;
  fresh: number;
  fired: FiredEvent[];
}

/** One poll cycle: fetch, match, run actions, persist. Never throws for a single bad rule or action; errors are recorded on the event. */
export async function pollNotifications(deps: PollDeps): Promise<PollResult> {
  const state = await loadTriggerState(deps);
  const enabled = state.rules.filter((r) => r.enabled);
  const includeOngoing = enabled.some((r) => r.includeOngoing);
  let entries: NotificationEntry[] = [];
  try {
    entries = await deps.runtime.getNotifications(50, includeOngoing);
  } catch (error) {
    return { checked: 0, fresh: 0, fired: [] };
  }
  const now = deps.runtime.now();
  const outcome = matchNotifications(entries, state, now);
  const fired: FiredEvent[] = [];
  for (const { rule, entry } of outcome.fired) {
    fired.push(await fireRule(rule, entry, deps.runtime, now));
  }
  const next = applyPoll(state, outcome, fired, now);
  await saveTriggerState(deps, next);
  return { checked: entries.length, fresh: outcome.fresh.length, fired };
}

async function fireRule(
  rule: NotificationRule,
  entry: NotificationEntry,
  runtime: NotificationRuntime,
  now: number,
): Promise<FiredEvent> {
  const done: string[] = [];
  const errors: string[] = [];
  for (const action of rule.actions) {
    try {
      if (action.kind === "notify") {
        await runtime.sendNotification(entry.text, `Notification trigger: ${rule.name}`);
        done.push("notify");
      } else if (action.kind === "post_to_chat") {
        const template = action.message !== undefined && action.message !== "" ? action.message : DEFAULT_POST_TEMPLATE;
        await runtime.postToChat(action.chatId as string, renderTemplate(template, entry));
        done.push(`post_to_chat:${action.chatId}`);
      } else if (action.kind === "open_app") {
        await runtime.startApp(action.packageName !== undefined && action.packageName !== "" ? action.packageName : entry.packageName);
        done.push(`open_app:${action.packageName !== undefined && action.packageName !== "" ? action.packageName : entry.packageName}`);
      } else if (action.kind === "run_command") {
        const result = await runtime.terminalRun(action.command as string, action.waitMs ?? 20000);
        if (result.exitCode !== 0) {
          errors.push(`run_command exited ${result.exitCode}: ${result.output.slice(0, 200)}`);
        } else {
          done.push("run_command");
        }
      }
    } catch (error) {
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
export function renderEvent(event: FiredEvent): string {
  const text = event.text.length > 200 ? `${event.text.slice(0, 200)}...` : event.text;
  const actions = event.actions.length > 0 ? event.actions.join(", ") : "no action succeeded";
  const errors = event.errors.length > 0 ? `; errors: ${event.errors.join("; ")}` : "";
  return `[${new Date(event.firedAt).toISOString()}] ${event.ruleName} (${event.packageName}): ${text} -> ${actions}${errors}`;
}

export { notificationKey };
