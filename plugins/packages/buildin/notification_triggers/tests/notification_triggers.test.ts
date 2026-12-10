import { test } from "node:test";
import assert from "node:assert/strict";

import { loadTriggerState, saveTriggerState } from "../src/config.js";
import { pollNotifications } from "../src/poll.js";
import {
  applyPoll,
  matchNotifications,
  newRuleId,
  renderTemplate,
  ruleMatches,
  validateRule,
  validateState,
  type NotificationRule,
} from "../src/rules.js";
import { FakeNotificationRuntime, makeFileDeps, tempDir } from "./support/fake_runtime.js";

function rule(overrides: Partial<NotificationRule> = {}): NotificationRule {
  return {
    id: "rule_1",
    name: "WhatsApp from Alaa",
    enabled: true,
    packageFilter: "com.whatsapp",
    matchKind: "keyword",
    matchText: "Alaa",
    includeOngoing: false,
    cooldownSeconds: 0,
    actions: [{ kind: "notify" }],
    ...overrides,
  };
}

test("keyword match is case-insensitive and package filter is exact", () => {
  const r = rule();
  assert.equal(ruleMatches(r, { packageName: "com.whatsapp", text: "alaa: call me", timestamp: 1 }), true);
  assert.equal(ruleMatches(r, { packageName: "com.whatsapp", text: "hello", timestamp: 1 }), false);
  assert.equal(ruleMatches(r, { packageName: "com.telegram", text: "Alaa here", timestamp: 1 }), false);
  assert.equal(ruleMatches(rule({ packageFilter: "" }), { packageName: "com.anything", text: "Alaa", timestamp: 1 }), true);
});

test("empty match text matches everything from the package filter", () => {
  assert.equal(ruleMatches(rule({ matchText: "" }), { packageName: "com.whatsapp", text: "anything at all", timestamp: 1 }), true);
});

test("regex match works and an invalid regex is rejected at validation", () => {
  const r = rule({ matchKind: "regex", matchText: "^code \\d+$" });
  assert.equal(ruleMatches(r, { packageName: "com.whatsapp", text: "code 123", timestamp: 1 }), true);
  assert.equal(ruleMatches(r, { packageName: "com.whatsapp", text: "code abc", timestamp: 1 }), false);
  assert.throws(() => validateRule(rule({ matchKind: "regex", matchText: "(unclosed" })), /valid regular expression/);
});

test("validation rejects a rule with no name, no actions, or a bad action", () => {
  assert.throws(() => validateRule(rule({ name: "  " })), /name is required/);
  assert.throws(() => validateRule(rule({ actions: [] })), /non-empty list/);
  assert.throws(() => validateRule(rule({ actions: [{ kind: "post_to_chat" }] })), /chatId is required/);
  assert.throws(() => validateRule(rule({ actions: [{ kind: "run_command" }] })), /command is required/);
  assert.equal(validateRule(rule({ cooldownSeconds: 99999 })).cooldownSeconds, 86400);
});

test("matchNotifications dedupes seen notifications and respects cooldown", () => {
  const state = validateState({ version: 1, rules: [rule({ cooldownSeconds: 60 })], seen: [], events: [], lastFiredByRule: {} });
  const entry = { packageName: "com.whatsapp", text: "Alaa: hi", timestamp: 1000 };
  const first = matchNotifications([entry], state, 1000000);
  assert.equal(first.fired.length, 1);
  assert.equal(first.fresh.length, 1);
  const after = applyPoll(state, first, [], 1000000);
  const second = matchNotifications([entry], after, 1000000);
  assert.equal(second.fired.length, 0);
  assert.equal(second.fresh.length, 0);
  const other = { packageName: "com.whatsapp", text: "Alaa: again", timestamp: 2000 };
  const cooled = matchNotifications([other], after, 1000000 + 30000);
  assert.equal(cooled.fired.length, 0);
  const pastCooldown = matchNotifications([other], after, 1000000 + 61000);
  assert.equal(pastCooldown.fired.length, 1);
});

test("disabled rules never fire", () => {
  const state = validateState({ version: 1, rules: [rule({ enabled: false })], seen: [], events: [], lastFiredByRule: {} });
  const out = matchNotifications([{ packageName: "com.whatsapp", text: "Alaa", timestamp: 1 }], state, 1000000);
  assert.equal(out.fired.length, 0);
  assert.equal(out.fresh.length, 1);
});

test("template replaces package, text, and time", () => {
  const rendered = renderTemplate("From {package}: {text} at {time}", { packageName: "com.x", text: "hi", timestamp: 0 });
  assert.ok(rendered.includes("com.x") && rendered.includes("hi") && rendered.includes("1970-01-01"));
});

test("poll runs all action kinds and records a failed command", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const rt = new FakeNotificationRuntime();
  rt.commandExitCode = 3;
  rt.commandOutput = "boom";
  const state = validateState({
    version: 1,
    rules: [rule({
      actions: [
        { kind: "notify" },
        { kind: "post_to_chat", chatId: "chat_1", message: "From {package}: {text}" },
        { kind: "open_app" },
        { kind: "run_command", command: "echo hi", waitMs: 5000 },
      ],
    })],
    seen: [],
    events: [],
    lastFiredByRule: {},
  });
  await saveTriggerState(deps, state);
  rt.entries = [{ packageName: "com.whatsapp", text: "Alaa: call", timestamp: 5000 }];
  const result = await pollNotifications({ ...deps, runtime: rt });
  assert.equal(result.fired.length, 1);
  assert.equal(rt.notifications.length, 1);
  assert.equal(rt.chats.length, 1);
  assert.equal(rt.chats[0].message, "From com.whatsapp: Alaa: call");
  assert.deepEqual(rt.startedApps, ["com.whatsapp"]);
  assert.deepEqual(rt.commands, [{ command: "echo hi", waitMs: 5000 }]);
  assert.equal(result.fired[0].errors.length, 1);
  assert.match(result.fired[0].errors[0], /exited 3/);
  const saved = await loadTriggerState(deps);
  assert.equal(saved.events.length, 1);
  assert.equal(saved.seen.length, 1);
  // Second poll: same notification is already seen, nothing fires again.
  const again = await pollNotifications({ ...deps, runtime: rt });
  assert.equal(again.fired.length, 0);
  assert.equal(again.fresh, 0);
});

test("poll with a failing host call returns empty instead of throwing", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const rt = new FakeNotificationRuntime();
  rt.failGet = true;
  const result = await pollNotifications({ ...deps, runtime: rt });
  assert.deepEqual(result, { checked: 0, fresh: 0, fired: [] });
});

test("state save/load round-trips rules, seen, events, and cooldowns", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const state = validateState({
    version: 1,
    rules: [rule()],
    seen: ["com.whatsapp\n1\nAlaa"],
    events: [],
    lastFiredByRule: { rule_1: 12345 },
  });
  await saveTriggerState(deps, state);
  const loaded = await loadTriggerState(deps);
  assert.equal(loaded.rules.length, 1);
  assert.equal(loaded.rules[0].name, "WhatsApp from Alaa");
  assert.deepEqual(loaded.seen, ["com.whatsapp\n1\nAlaa"]);
  assert.equal(loaded.lastFiredByRule.rule_1, 12345);
  const missing = await loadTriggerState(makeFileDeps(tempDir()));
  assert.equal(missing.rules.length, 0);
});

test("corrupt state JSON throws instead of silently wiping rules", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const fs = await import("node:fs");
  const path = await import("node:path");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "notification_triggers.json"), "{not json", "utf8");
  await assert.rejects(() => loadTriggerState(deps), /not valid JSON/);
});

test("newRuleId is unique across calls", () => {
  assert.notEqual(newRuleId(), newRuleId());
});
