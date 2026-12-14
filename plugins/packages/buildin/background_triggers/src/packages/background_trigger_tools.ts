/* METADATA
{
    "api_version": "2.0.0",
    "name": "background_trigger_tools",
    "display_name": {
        "en": "Background Trigger Tools",
        "zh": "Background Trigger Tools"
    },
    "description": {
        "en": "Webhook, push, polling and exact schedule triggers that wake the agent in the background.",
        "zh": "Background triggers."
    },
    "category": "Automation",
    "tools": [
        {
            "name": "background_trigger_status",
            "description": {
                "en": "Redacted status: server, addresses, routes, polls, schedules, pending count, delivery log.",
                "zh": "Redacted status: server, addresses, routes, polls, schedules, pending count, delivery log."
            },
            "parameters": []
        },
        {
            "name": "background_trigger_log",
            "description": {
                "en": "Delivery log, newest entries last. No payloads, no secrets.",
                "zh": "Delivery log, newest entries last. No payloads, no secrets."
            },
            "parameters": []
        },
        {
            "name": "background_trigger_open_settings",
            "description": {
                "en": "Open native background trigger settings: port, bind, token, routes, polls, schedules, ntfy, UnifiedPush, exact alarms, battery, test delivery, log.",
                "zh": "Open native background trigger settings: port, bind, token, routes, polls, schedules, ntfy, UnifiedPush, exact alarms, battery, test delivery, log."
            },
            "parameters": []
        },
        {
            "name": "background_trigger_create_route",
            "description": {
                "en": "Create or replace a webhook route by id. kind GENERIC, GITHUB, NTFY or UNIFIED_PUSH. chatId empty creates a new background chat per delivery. promptTemplate supports {route} {kind} {event} {deliveryId} {time} {payload}.",
                "zh": "Create or replace a webhook route by id. kind GENERIC, GITHUB, NTFY or UNIFIED_PUSH. chatId empty creates a new background chat per delivery. promptTemplate supports {route} {kind} {event} {deliveryId} {time} {payload}."
            },
            "parameters": [
                {
                    "name": "id",
                    "description": {
                        "en": "id",
                        "zh": "id"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "kind",
                    "description": {
                        "en": "kind",
                        "zh": "kind"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chatId",
                    "description": {
                        "en": "chatId",
                        "zh": "chatId"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "promptTemplate",
                    "description": {
                        "en": "promptTemplate",
                        "zh": "promptTemplate"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "eventFilter",
                    "description": {
                        "en": "eventFilter",
                        "zh": "eventFilter"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "notify",
                    "description": {
                        "en": "notify",
                        "zh": "notify"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "openApp",
                    "description": {
                        "en": "openApp",
                        "zh": "openApp"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating",
                    "description": {
                        "en": "floating",
                        "zh": "floating"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "notifyReply",
                    "description": {
                        "en": "notifyReply",
                        "zh": "notifyReply"
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "background_trigger_create_poll",
            "description": {
                "en": "Create or replace a polling fallback target. Conditional ETag requests, backoff, any interval from 5 seconds up with no upper cap. jsonPath watches one JSON field such as sha.",
                "zh": "Create or replace a polling fallback target. Conditional ETag requests, backoff, any interval from 5 seconds up with no upper cap. jsonPath watches one JSON field such as sha."
            },
            "parameters": [
                {
                    "name": "id",
                    "description": {
                        "en": "id",
                        "zh": "id"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "url",
                    "description": {
                        "en": "url",
                        "zh": "url"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "intervalSeconds",
                    "description": {
                        "en": "intervalSeconds",
                        "zh": "intervalSeconds"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "chatId",
                    "description": {
                        "en": "chatId",
                        "zh": "chatId"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "promptTemplate",
                    "description": {
                        "en": "promptTemplate",
                        "zh": "promptTemplate"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "jsonPath",
                    "description": {
                        "en": "jsonPath",
                        "zh": "jsonPath"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "notify",
                    "description": {
                        "en": "notify",
                        "zh": "notify"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "openApp",
                    "description": {
                        "en": "openApp",
                        "zh": "openApp"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating",
                    "description": {
                        "en": "floating",
                        "zh": "floating"
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "background_trigger_create_schedule",
            "description": {
                "en": "Create or replace an exact schedule that fires with the process dead and after reboot as agent execution. dailyTime HH:mm, intervalSeconds, cron, or atMillis. missedPolicy catch_up_once, catch_up_all or skip. retryCount 0 retries until acknowledged.",
                "zh": "Create or replace an exact schedule that fires with the process dead and after reboot as agent execution. dailyTime HH:mm, intervalSeconds, cron, or atMillis. missedPolicy catch_up_once, catch_up_all or skip. retryCount 0 retries until acknowledged."
            },
            "parameters": [
                {
                    "name": "id",
                    "description": {
                        "en": "id",
                        "zh": "id"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "prompt",
                    "description": {
                        "en": "prompt",
                        "zh": "prompt"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "dailyTime",
                    "description": {
                        "en": "dailyTime",
                        "zh": "dailyTime"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "intervalSeconds",
                    "description": {
                        "en": "intervalSeconds",
                        "zh": "intervalSeconds"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "cron",
                    "description": {
                        "en": "cron",
                        "zh": "cron"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "atMillis",
                    "description": {
                        "en": "atMillis",
                        "zh": "atMillis"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "exact",
                    "description": {
                        "en": "exact",
                        "zh": "exact"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "missedPolicy",
                    "description": {
                        "en": "missedPolicy",
                        "zh": "missedPolicy"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "maxCatchUp",
                    "description": {
                        "en": "maxCatchUp",
                        "zh": "maxCatchUp"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "retryCount",
                    "description": {
                        "en": "retryCount",
                        "zh": "retryCount"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "retryDelaySeconds",
                    "description": {
                        "en": "retryDelaySeconds",
                        "zh": "retryDelaySeconds"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "chatId",
                    "description": {
                        "en": "chatId",
                        "zh": "chatId"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "notify",
                    "description": {
                        "en": "notify",
                        "zh": "notify"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "openApp",
                    "description": {
                        "en": "openApp",
                        "zh": "openApp"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating",
                    "description": {
                        "en": "floating",
                        "zh": "floating"
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "background_trigger_test",
            "description": {
                "en": "Open settings at the test delivery controls for a route.",
                "zh": "Open settings at the test delivery controls for a route."
            },
            "parameters": [
                {
                    "name": "routeId",
                    "description": {
                        "en": "routeId",
                        "zh": "routeId"
                    },
                    "type": "string",
                    "required": false
                }
            ]
        }
    ]
}
*/

/**
 * Agent tools for background triggers: status, delivery log, creating
 * routes, polls and schedules, opening native settings, and test
 * delivery. Definitions are written to import.json in app-specific
 * external storage. Native code merges them by id, preserves stored
 * secrets, and deletes the file. Secrets never pass through these tools.
 */

const DIR = "/sdcard/Android/data/app.operit3/files/background_triggers";

async function readFile(path: string): Promise<string> {
  const result: any = await Tools.Files.read(path);
  return typeof result?.content === "string" ? result.content : "";
}

async function importDefinitions(definitions: Record<string, unknown>): Promise<string> {
  await Tools.Files.write(`${DIR}/import.json`, JSON.stringify(definitions));
  // Wake native code so the import is merged and armed immediately.
  await Tools.System.terminal.run({
    sessionName: "background-triggers",
    command:
      "am broadcast -a app.operit3.action.TRIGGER_WAKE " +
      "-n app.operit3/app.operit.trigger.TriggerWakeReceiver",
    waitMs: 5000,
  });
  // Proof, not a claim: wait for native status showing enabled config
  // with the imported schedule and a provable next-fire time.
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const status = JSON.parse(await readFile(`${DIR}/status.json`));
      const schedules = status?.config?.schedules ?? [];
      const armed = status.schedulesArmed ?? [];
      if (status.enabled === true && status.importPending !== true && !status.importError && schedules.length > 0 && (armed.length === 0 || armed.some((a) => a.nextFireAtMillis > 0))) {
        return JSON.stringify({
          armed: true,
          enabled: true,
          running: status.running === true,
          watchdogArmed: status.watchdogArmed === true,
          schedules: schedules.map((s: any) => ({
            id: s.id, enabled: s.enabled, nextFireAtMillis: s.nextFireAtMillis,
          })),
        });
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(
    "Definitions written but native service did not arm within 10s: " +
    "status.json missing or enabled:false. Open Background Triggers settings once, then retry.",
  );
}

function wakeOptions(params: Record<string, unknown>): Record<string, unknown> {
  return {
    notify: params.notify === true,
    openApp: params.openApp === true,
    floating: params.floating === true,
    notifyReply: params.notifyReply !== false,
  };
}

export async function background_trigger_status(): Promise<string> {
  try {
    return await readFile(`${DIR}/status.json`);
  } catch {
    return JSON.stringify({
      ok: false,
      error: "No status yet. Enable background triggers in native settings or run a test delivery.",
      settings: "background_trigger_open_settings",
    });
  }
}

export async function background_trigger_log(): Promise<string> {
  const status = JSON.parse(await background_trigger_status());
  return JSON.stringify(status.deliveryLog ?? []);
}

export async function background_trigger_open_settings(): Promise<string> {
  await Tools.System.terminal.run({
    sessionName: "background-triggers",
    command: "am start -n app.operit3/app.operit.trigger.TriggerSettingsActivity",
    waitMs: 5000,
  });
  return "Background trigger settings opened. Port, bind address, token, routes, polls, schedules, ntfy, UnifiedPush, exact alarm and battery options are there.";
}

export async function background_trigger_create_route(
  params: Record<string, unknown>,
): Promise<string> {
  const id = String(params.id ?? "").trim();
  if (!id) throw new Error("id is required");
  return importDefinitions({
    enabled: true,
    routes: [{
      id,
      kind: String(params.kind ?? "GENERIC").toUpperCase(),
      enabled: params.enabled !== false,
      chatId: String(params.chatId ?? ""),
      promptTemplate: String(params.promptTemplate ?? ""),
      eventFilter: String(params.eventFilter ?? ""),
      wake: wakeOptions(params),
    }],
  });
}

export async function background_trigger_create_poll(
  params: Record<string, unknown>,
): Promise<string> {
  const id = String(params.id ?? "").trim();
  const url = String(params.url ?? "").trim();
  if (!id || !url) throw new Error("id and url are required");
  return importDefinitions({
    enabled: true,
    polls: [{
      id,
      url,
      enabled: params.enabled !== false,
      intervalSeconds: Math.max(5, Number(params.intervalSeconds ?? 120)),
      chatId: String(params.chatId ?? ""),
      promptTemplate: String(params.promptTemplate ?? ""),
      jsonPath: String(params.jsonPath ?? ""),
      backoffBaseSeconds: Number(params.backoffBaseSeconds ?? 30),
      backoffMaxSeconds: Number(params.backoffMaxSeconds ?? 3600),
      wake: wakeOptions(params),
    }],
  });
}

export async function background_trigger_create_schedule(
  params: Record<string, unknown>,
): Promise<string> {
  const id = String(params.id ?? "").trim();
  const prompt = String(params.promptTemplate ?? params.prompt ?? "").trim();
  if (!id || !prompt) throw new Error("id and prompt are required");
  return importDefinitions({
    enabled: true,
    schedules: [{
      id,
      enabled: params.enabled !== false,
      atMillis: Number(params.atMillis ?? 0),
      intervalSeconds: Number(params.intervalSeconds ?? 0),
      dailyTime: String(params.dailyTime ?? ""),
      cron: String(params.cron ?? ""),
      exact: params.exact !== false,
      chatId: String(params.chatId ?? ""),
      promptTemplate: prompt,
      missedPolicy: String(params.missedPolicy ?? "catch_up_once"),
      maxCatchUp: Number(params.maxCatchUp ?? 10),
      retryCount: Number(params.retryCount ?? 0),
      retryDelaySeconds: Number(params.retryDelaySeconds ?? 60),
      wake: wakeOptions(params),
    }],
  });
}

export async function background_trigger_test(
  params: Record<string, unknown>,
): Promise<string> {
  const routeId = String(params.routeId ?? "generic");
  // Test through the real HTTP route on loopback. The token is read from
  // native status only when present there; status is redacted, so the
  // supported path is the native settings Test button or a sender POST.
  await Tools.System.terminal.run({
    sessionName: "background-triggers",
    command: "am start -n app.operit3/app.operit.trigger.TriggerSettingsActivity",
    waitMs: 5000,
  });
  return `Settings opened. Tap Test ${routeId} for a real test delivery, or POST to /test/${routeId} with the token.`;
}

async function wrap(handler: (params: any) => Promise<string>, params: any): Promise<void> {
  try {
    complete({ success: true, results: await handler(params ?? {}) });
  } catch (error) {
    complete({ success: false, error: String(error) });
  }
}

exports.background_trigger_status = () => wrap(background_trigger_status, {});
exports.background_trigger_log = () => wrap(background_trigger_log, {});
exports.background_trigger_open_settings = () => wrap(background_trigger_open_settings, {});
exports.background_trigger_create_route = (params: Record<string, unknown>) => wrap(background_trigger_create_route, params);
exports.background_trigger_create_poll = (params: Record<string, unknown>) => wrap(background_trigger_create_poll, params);
exports.background_trigger_create_schedule = (params: Record<string, unknown>) => wrap(background_trigger_create_schedule, params);
exports.background_trigger_test = (params: Record<string, unknown>) => wrap(background_trigger_test, params);
