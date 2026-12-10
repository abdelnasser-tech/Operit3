/* METADATA
{
    "api_version": "2.0.0",
    "name": "notification_trigger_tools",
    "display_name": {
        "zh": "通知触发器工具",
        "en": "Notification Trigger Tools"
    },
    "description": {
        "zh": "通知触发器：监听通知并执行动作。",
        "en": "Notification triggers (AutoXiao'er-style): watch Android notifications and run actions when one matches a rule."
    },
    "category": "Automation",
    "tools": [
        {
            "name": "notification_trigger_list",
            "description": { "zh": "列出所有通知触发规则。", "en": "List all notification trigger rules with their match, actions, and enabled state." },
            "parameters": []
        },
        {
            "name": "notification_trigger_create",
            "description": { "zh": "创建通知触发规则。", "en": "Create a notification trigger rule. package_filter is an exact Android package name (empty means any app). match_kind is keyword (case-insensitive substring) or regex. match_text empty means match everything from the package filter. Actions: notify, post_to_chat (needs chat_id, message template with {package} {text} {time}), open_app (needs package_name, empty means the notification's own app), run_command (needs command). At least one action is required." },
            "parameters": [
                { "name": "name", "description": { "zh": "规则名", "en": "Rule name." }, "type": "string", "required": true },
                { "name": "package_filter", "description": { "zh": "包名过滤，空为全部", "en": "Exact package name to watch, empty means any app." }, "type": "string", "required": false },
                { "name": "match_kind", "description": { "zh": "keyword 或 regex", "en": "keyword or regex." }, "type": "string", "required": false },
                { "name": "match_text", "description": { "zh": "匹配文本", "en": "Keyword or regular expression to match against the notification text." }, "type": "string", "required": false },
                { "name": "include_ongoing", "description": { "zh": "是否包含常驻通知", "en": "Include ongoing (persistent) notifications. Default false." }, "type": "boolean", "required": false },
                { "name": "cooldown_seconds", "description": { "zh": "冷却秒数", "en": "Minimum seconds between two firings of this rule, 0-86400. Default 0." }, "type": "number", "required": false },
                { "name": "actions", "description": { "zh": "动作列表", "en": "Actions as a JSON array, e.g. [{\"kind\":\"notify\"}] or [{\"kind\":\"post_to_chat\",\"chatId\":\"...\",\"message\":\"New mail: {text}\"}]." }, "type": "array", "required": true }
            ]
        },
        {
            "name": "notification_trigger_update",
            "description": { "zh": "更新通知触发规则。", "en": "Update a notification trigger rule by id. Only the fields given are changed; actions, when given, replace the whole action list." },
            "parameters": [
                { "name": "id", "description": { "zh": "规则 id", "en": "Rule id." }, "type": "string", "required": true },
                { "name": "name", "description": { "zh": "规则名", "en": "Rule name." }, "type": "string", "required": false },
                { "name": "enabled", "description": { "zh": "是否启用", "en": "Whether the rule is enabled." }, "type": "boolean", "required": false },
                { "name": "package_filter", "description": { "zh": "包名过滤", "en": "Exact package name to watch, empty means any app." }, "type": "string", "required": false },
                { "name": "match_kind", "description": { "zh": "keyword 或 regex", "en": "keyword or regex." }, "type": "string", "required": false },
                { "name": "match_text", "description": { "zh": "匹配文本", "en": "Keyword or regular expression." }, "type": "string", "required": false },
                { "name": "include_ongoing", "description": { "zh": "是否包含常驻通知", "en": "Include ongoing notifications." }, "type": "boolean", "required": false },
                { "name": "cooldown_seconds", "description": { "zh": "冷却秒数", "en": "Minimum seconds between firings, 0-86400." }, "type": "number", "required": false },
                { "name": "actions", "description": { "zh": "动作列表", "en": "Actions as a JSON array; replaces the whole action list." }, "type": "array", "required": false }
            ]
        },
        {
            "name": "notification_trigger_delete",
            "description": { "zh": "删除通知触发规则。", "en": "Delete a notification trigger rule by id." },
            "parameters": [
                { "name": "id", "description": { "zh": "规则 id", "en": "Rule id." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "notification_trigger_events",
            "description": { "zh": "列出最近触发的事件。", "en": "List recent fired trigger events, newest first." },
            "parameters": [
                { "name": "limit", "description": { "zh": "返回条数", "en": "How many events to return, default 20, max 200." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "notification_trigger_check_now",
            "description": { "zh": "立即检查一次通知。", "en": "Check notifications right now instead of waiting for the next minute poll, and report what fired." },
            "parameters": []
        }
    ]
}*/

import { loadTriggerState, saveTriggerState } from "../config";
import { pollNotifications, renderEvent } from "../poll";
import { newRuleId, validateRule, type NotificationRule } from "../rules";
import { realRuntimeForTools } from "./runtime";

async function deps() {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

async function wrap<TParams>(handler: (params: TParams) => Promise<unknown>, params: TParams): Promise<void> {
  try {
    complete(await handler(params));
  } catch (error) {
    complete({ success: false, message: error instanceof Error ? error.message : String(error) });
  }
}

function describeRule(rule: NotificationRule): string {
  const match = rule.matchText === "" ? "anything" : `${rule.matchKind}:${rule.matchText}`;
  const actions = rule.actions.map((a) => a.kind).join(", ");
  return `${rule.enabled ? "[on]" : "[off]"} ${rule.name} (${rule.id}): package=${rule.packageFilter || "any"}, match=${match}, cooldown=${rule.cooldownSeconds}s, actions=${actions}`;
}

async function listRules(): Promise<unknown> {
  const state = await loadTriggerState(await deps());
  if (state.rules.length === 0) {
    return { success: true, results: "No notification trigger rules yet. Create one with notification_trigger_create, e.g. watch com.whatsapp for a keyword and post it into a chat." };
  }
  return { success: true, results: state.rules.map(describeRule).join("\n") };
}

async function createRule(params: Record<string, unknown>): Promise<unknown> {
  const state = await loadTriggerState(await deps());
  const rule = validateRule({ ...params, id: newRuleId() });
  state.rules.push(rule);
  await saveTriggerState(await deps(), state);
  return { success: true, results: `Created rule: ${describeRule(rule)}` };
}

async function updateRule(params: Record<string, unknown> & { id: string }): Promise<unknown> {
  const state = await loadTriggerState(await deps());
  const index = state.rules.findIndex((r) => r.id === params.id);
  if (index === -1) throw new Error(`No notification trigger rule with id ${params.id}`);
  const merged: Record<string, unknown> = { ...state.rules[index] };
  for (const key of ["name", "enabled", "packageFilter", "matchKind", "matchText", "includeOngoing", "cooldownSeconds", "actions"]) {
    const camel = key === "packageFilter" ? "package_filter" : key === "matchKind" ? "match_kind" : key === "matchText" ? "match_text" : key === "includeOngoing" ? "include_ongoing" : key === "cooldownSeconds" ? "cooldown_seconds" : key;
    if (params[camel] !== undefined) merged[key] = params[camel];
    if (params[key] !== undefined) merged[key] = params[key];
  }
  merged.id = params.id;
  state.rules[index] = validateRule(merged);
  await saveTriggerState(await deps(), state);
  return { success: true, results: `Updated rule: ${describeRule(state.rules[index])}` };
}

async function deleteRule(params: { id: string }): Promise<unknown> {
  const state = await loadTriggerState(await deps());
  const before = state.rules.length;
  state.rules = state.rules.filter((r) => r.id !== params.id);
  if (state.rules.length === before) throw new Error(`No notification trigger rule with id ${params.id}`);
  delete state.lastFiredByRule[params.id];
  await saveTriggerState(await deps(), state);
  return { success: true, results: `Deleted rule ${params.id}.` };
}

async function listEvents(params: { limit?: number }): Promise<unknown> {
  const state = await loadTriggerState(await deps());
  const limit = Math.min(200, Math.max(1, Math.floor(params.limit ?? 20)));
  const events = state.events.slice(0, limit);
  if (events.length === 0) return { success: true, results: "No notification trigger has fired yet." };
  return { success: true, results: events.map(renderEvent).join("\n") };
}

async function checkNow(): Promise<unknown> {
  const result = await pollNotifications({ ...(await deps()), runtime: realRuntimeForTools() });
  if (result.fired.length === 0) {
    return { success: true, results: `Checked ${result.checked} notifications, ${result.fresh} new, nothing matched an enabled rule.` };
  }
  return { success: true, results: `Checked ${result.checked} notifications, ${result.fresh} new, ${result.fired.length} rule(s) fired:\n${result.fired.map(renderEvent).join("\n")}` };
}

exports.notification_trigger_list = () => wrap(listRules, undefined as never);
exports.notification_trigger_create = (params: Record<string, unknown>) => wrap(createRule, params);
exports.notification_trigger_update = (params: Record<string, unknown> & { id: string }) => wrap(updateRule, params);
exports.notification_trigger_delete = (params: { id: string }) => wrap(deleteRule, params);
exports.notification_trigger_events = (params: { limit?: number }) => wrap(listEvents, params);
exports.notification_trigger_check_now = () => wrap(checkNow, undefined as never);
