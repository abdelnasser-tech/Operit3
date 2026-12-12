import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildStartOptions, defaultFloatingModesConfig, MODE_DESCRIPTIONS, MODE_TO_INITIAL_MODE,
  normalizeFloatingModesConfig, parseFloatingMode,
} from "../src/core.js";

test("modes map to host initial modes, voice ball excluded", () => {
  assert.equal(MODE_TO_INITIAL_MODE.ball, "BALL");
  assert.equal(MODE_TO_INITIAL_MODE.screen_ocr, "SCREEN_OCR");
  assert.equal(MODE_TO_INITIAL_MODE.window, "WINDOW");
  assert.equal(MODE_TO_INITIAL_MODE.fullscreen, "FULLSCREEN");
  assert.equal(MODE_TO_INITIAL_MODE.result_display, "RESULT_DISPLAY");
  assert.equal(Object.values(MODE_TO_INITIAL_MODE).includes("VOICE_BALL"), false);
  assert.equal(Object.keys(MODE_DESCRIPTIONS).length, 5);
});

test("parse mode falls back", () => {
  assert.equal(parseFloatingMode("screen_ocr", "ball"), "screen_ocr");
  assert.equal(parseFloatingMode("voice_ball", "ball"), "ball");
  assert.equal(parseFloatingMode(undefined, "window"), "window");
});

test("config normalization clamps timeout and keeps widget text", () => {
  const cfg = normalizeFloatingModesConfig({ timeoutMs: 999999, defaultMode: "bogus", widgetTitle: "  Mine  " });
  assert.equal(cfg.timeoutMs, 120000);
  assert.equal(cfg.defaultMode, "ball");
  assert.equal(cfg.widgetTitle, "Mine");
  assert.equal(defaultFloatingModesConfig().keepIfExists, true);
});

test("start options honor overrides and clamp", () => {
  const cfg = defaultFloatingModesConfig();
  assert.deepEqual(buildStartOptions(cfg, "screen_ocr"), {
    initial_mode: "SCREEN_OCR",
    timeout_ms: 30000,
    keep_if_exists: true,
  });
  assert.equal(buildStartOptions(cfg, "ball", { timeoutMs: 5 }).timeout_ms, 1000);
  assert.equal(buildStartOptions(cfg, "ball", { keepIfExists: false }).keep_if_exists, false);
});
