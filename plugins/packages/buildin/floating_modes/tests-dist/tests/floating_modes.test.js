"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const core_js_1 = require("../src/core.js");
(0, node_test_1.test)("modes map to host initial modes, voice ball excluded", () => {
    strict_1.default.equal(core_js_1.MODE_TO_INITIAL_MODE.ball, "BALL");
    strict_1.default.equal(core_js_1.MODE_TO_INITIAL_MODE.screen_ocr, "SCREEN_OCR");
    strict_1.default.equal(core_js_1.MODE_TO_INITIAL_MODE.window, "WINDOW");
    strict_1.default.equal(core_js_1.MODE_TO_INITIAL_MODE.fullscreen, "FULLSCREEN");
    strict_1.default.equal(core_js_1.MODE_TO_INITIAL_MODE.result_display, "RESULT_DISPLAY");
    strict_1.default.equal(Object.values(core_js_1.MODE_TO_INITIAL_MODE).includes("VOICE_BALL"), false);
    strict_1.default.equal(Object.keys(core_js_1.MODE_DESCRIPTIONS).length, 5);
});
(0, node_test_1.test)("parse mode falls back", () => {
    strict_1.default.equal((0, core_js_1.parseFloatingMode)("screen_ocr", "ball"), "screen_ocr");
    strict_1.default.equal((0, core_js_1.parseFloatingMode)("voice_ball", "ball"), "ball");
    strict_1.default.equal((0, core_js_1.parseFloatingMode)(undefined, "window"), "window");
});
(0, node_test_1.test)("config normalization clamps timeout and keeps widget text", () => {
    const cfg = (0, core_js_1.normalizeFloatingModesConfig)({ timeoutMs: 999999, defaultMode: "bogus", widgetTitle: "  Mine  " });
    strict_1.default.equal(cfg.timeoutMs, 120000);
    strict_1.default.equal(cfg.defaultMode, "ball");
    strict_1.default.equal(cfg.widgetTitle, "Mine");
    strict_1.default.equal((0, core_js_1.defaultFloatingModesConfig)().keepIfExists, true);
});
(0, node_test_1.test)("start options honor overrides and clamp", () => {
    const cfg = (0, core_js_1.defaultFloatingModesConfig)();
    strict_1.default.deepEqual((0, core_js_1.buildStartOptions)(cfg, "screen_ocr"), {
        initial_mode: "SCREEN_OCR",
        timeout_ms: 30000,
        keep_if_exists: true,
    });
    strict_1.default.equal((0, core_js_1.buildStartOptions)(cfg, "ball", { timeoutMs: 5 }).timeout_ms, 1000);
    strict_1.default.equal((0, core_js_1.buildStartOptions)(cfg, "ball", { keepIfExists: false }).keep_if_exists, false);
});
