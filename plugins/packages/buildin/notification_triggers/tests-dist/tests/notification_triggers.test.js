"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const config_js_1 = require("../src/config.js");
const poll_js_1 = require("../src/poll.js");
const rules_js_1 = require("../src/rules.js");
const fake_runtime_js_1 = require("./support/fake_runtime.js");
function rule(overrides = {}) {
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
(0, node_test_1.test)("keyword match is case-insensitive and package filter is exact", () => {
    const r = rule();
    strict_1.default.equal((0, rules_js_1.ruleMatches)(r, { packageName: "com.whatsapp", text: "alaa: call me", timestamp: 1 }), true);
    strict_1.default.equal((0, rules_js_1.ruleMatches)(r, { packageName: "com.whatsapp", text: "hello", timestamp: 1 }), false);
    strict_1.default.equal((0, rules_js_1.ruleMatches)(r, { packageName: "com.telegram", text: "Alaa here", timestamp: 1 }), false);
    strict_1.default.equal((0, rules_js_1.ruleMatches)(rule({ packageFilter: "" }), { packageName: "com.anything", text: "Alaa", timestamp: 1 }), true);
});
(0, node_test_1.test)("empty match text matches everything from the package filter", () => {
    strict_1.default.equal((0, rules_js_1.ruleMatches)(rule({ matchText: "" }), { packageName: "com.whatsapp", text: "anything at all", timestamp: 1 }), true);
});
(0, node_test_1.test)("regex match works and an invalid regex is rejected at validation", () => {
    const r = rule({ matchKind: "regex", matchText: "^code \\d+$" });
    strict_1.default.equal((0, rules_js_1.ruleMatches)(r, { packageName: "com.whatsapp", text: "code 123", timestamp: 1 }), true);
    strict_1.default.equal((0, rules_js_1.ruleMatches)(r, { packageName: "com.whatsapp", text: "code abc", timestamp: 1 }), false);
    strict_1.default.throws(() => (0, rules_js_1.validateRule)(rule({ matchKind: "regex", matchText: "(unclosed" })), /valid regular expression/);
});
(0, node_test_1.test)("validation rejects a rule with no name, no actions, or a bad action", () => {
    strict_1.default.throws(() => (0, rules_js_1.validateRule)(rule({ name: "  " })), /name is required/);
    strict_1.default.throws(() => (0, rules_js_1.validateRule)(rule({ actions: [] })), /non-empty list/);
    strict_1.default.throws(() => (0, rules_js_1.validateRule)(rule({ actions: [{ kind: "post_to_chat" }] })), /chatId is required/);
    strict_1.default.throws(() => (0, rules_js_1.validateRule)(rule({ actions: [{ kind: "run_command" }] })), /command is required/);
    strict_1.default.equal((0, rules_js_1.validateRule)(rule({ cooldownSeconds: 99999 })).cooldownSeconds, 86400);
});
(0, node_test_1.test)("matchNotifications dedupes seen notifications and respects cooldown", () => {
    const state = (0, rules_js_1.validateState)({ version: 1, rules: [rule({ cooldownSeconds: 60 })], seen: [], events: [], lastFiredByRule: {} });
    const entry = { packageName: "com.whatsapp", text: "Alaa: hi", timestamp: 1000 };
    const first = (0, rules_js_1.matchNotifications)([entry], state, 1000000);
    strict_1.default.equal(first.fired.length, 1);
    strict_1.default.equal(first.fresh.length, 1);
    const after = (0, rules_js_1.applyPoll)(state, first, [], 1000000);
    const second = (0, rules_js_1.matchNotifications)([entry], after, 1000000);
    strict_1.default.equal(second.fired.length, 0);
    strict_1.default.equal(second.fresh.length, 0);
    const other = { packageName: "com.whatsapp", text: "Alaa: again", timestamp: 2000 };
    const cooled = (0, rules_js_1.matchNotifications)([other], after, 1000000 + 30000);
    strict_1.default.equal(cooled.fired.length, 0);
    const pastCooldown = (0, rules_js_1.matchNotifications)([other], after, 1000000 + 61000);
    strict_1.default.equal(pastCooldown.fired.length, 1);
});
(0, node_test_1.test)("disabled rules never fire", () => {
    const state = (0, rules_js_1.validateState)({ version: 1, rules: [rule({ enabled: false })], seen: [], events: [], lastFiredByRule: {} });
    const out = (0, rules_js_1.matchNotifications)([{ packageName: "com.whatsapp", text: "Alaa", timestamp: 1 }], state, 1000000);
    strict_1.default.equal(out.fired.length, 0);
    strict_1.default.equal(out.fresh.length, 1);
});
(0, node_test_1.test)("template replaces package, text, and time", () => {
    const rendered = (0, rules_js_1.renderTemplate)("From {package}: {text} at {time}", { packageName: "com.x", text: "hi", timestamp: 0 });
    strict_1.default.ok(rendered.includes("com.x") && rendered.includes("hi") && rendered.includes("1970-01-01"));
});
(0, node_test_1.test)("poll runs all action kinds and records a failed command", async () => {
    const dir = (0, fake_runtime_js_1.tempDir)();
    const deps = (0, fake_runtime_js_1.makeFileDeps)(dir);
    const rt = new fake_runtime_js_1.FakeNotificationRuntime();
    rt.commandExitCode = 3;
    rt.commandOutput = "boom";
    const state = (0, rules_js_1.validateState)({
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
    await (0, config_js_1.saveTriggerState)(deps, state);
    rt.entries = [{ packageName: "com.whatsapp", text: "Alaa: call", timestamp: 5000 }];
    const result = await (0, poll_js_1.pollNotifications)({ ...deps, runtime: rt });
    strict_1.default.equal(result.fired.length, 1);
    strict_1.default.equal(rt.notifications.length, 1);
    strict_1.default.equal(rt.chats.length, 1);
    strict_1.default.equal(rt.chats[0].message, "From com.whatsapp: Alaa: call");
    strict_1.default.deepEqual(rt.startedApps, ["com.whatsapp"]);
    strict_1.default.deepEqual(rt.commands, [{ command: "echo hi", waitMs: 5000 }]);
    strict_1.default.equal(result.fired[0].errors.length, 1);
    strict_1.default.match(result.fired[0].errors[0], /exited 3/);
    const saved = await (0, config_js_1.loadTriggerState)(deps);
    strict_1.default.equal(saved.events.length, 1);
    strict_1.default.equal(saved.seen.length, 1);
    // Second poll: same notification is already seen, nothing fires again.
    const again = await (0, poll_js_1.pollNotifications)({ ...deps, runtime: rt });
    strict_1.default.equal(again.fired.length, 0);
    strict_1.default.equal(again.fresh, 0);
});
(0, node_test_1.test)("poll with a failing host call returns empty instead of throwing", async () => {
    const dir = (0, fake_runtime_js_1.tempDir)();
    const deps = (0, fake_runtime_js_1.makeFileDeps)(dir);
    const rt = new fake_runtime_js_1.FakeNotificationRuntime();
    rt.failGet = true;
    const result = await (0, poll_js_1.pollNotifications)({ ...deps, runtime: rt });
    strict_1.default.deepEqual(result, { checked: 0, fresh: 0, fired: [] });
});
(0, node_test_1.test)("state save/load round-trips rules, seen, events, and cooldowns", async () => {
    const dir = (0, fake_runtime_js_1.tempDir)();
    const deps = (0, fake_runtime_js_1.makeFileDeps)(dir);
    const state = (0, rules_js_1.validateState)({
        version: 1,
        rules: [rule()],
        seen: ["com.whatsapp\n1\nAlaa"],
        events: [],
        lastFiredByRule: { rule_1: 12345 },
    });
    await (0, config_js_1.saveTriggerState)(deps, state);
    const loaded = await (0, config_js_1.loadTriggerState)(deps);
    strict_1.default.equal(loaded.rules.length, 1);
    strict_1.default.equal(loaded.rules[0].name, "WhatsApp from Alaa");
    strict_1.default.deepEqual(loaded.seen, ["com.whatsapp\n1\nAlaa"]);
    strict_1.default.equal(loaded.lastFiredByRule.rule_1, 12345);
    const missing = await (0, config_js_1.loadTriggerState)((0, fake_runtime_js_1.makeFileDeps)((0, fake_runtime_js_1.tempDir)()));
    strict_1.default.equal(missing.rules.length, 0);
});
(0, node_test_1.test)("corrupt state JSON throws instead of silently wiping rules", async () => {
    const dir = (0, fake_runtime_js_1.tempDir)();
    const deps = (0, fake_runtime_js_1.makeFileDeps)(dir);
    const fs = await Promise.resolve().then(() => __importStar(require("node:fs")));
    const path = await Promise.resolve().then(() => __importStar(require("node:path")));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "notification_triggers.json"), "{not json", "utf8");
    await strict_1.default.rejects(() => (0, config_js_1.loadTriggerState)(deps), /not valid JSON/);
});
(0, node_test_1.test)("newRuleId is unique across calls", () => {
    strict_1.default.notEqual((0, rules_js_1.newRuleId)(), (0, rules_js_1.newRuleId)());
});
