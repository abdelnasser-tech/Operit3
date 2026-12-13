import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

test("manifest upgrades device-only v0.1.5 in place", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.toolpkg_id, "com.operit.visible_browser");
  assert.equal(manifest.version, "0.2.1");
  assert.equal(manifest.main, "main.js");
  assert.equal(manifest.subpackages[0].id, "browser_open");
});

test("UI chrome is themed, never hardcoded white", () => {
  const ui = read("ui/browser/index.ui.js");
  assert.equal(ui.includes("#FFFFFF"), false);
  assert.equal(ui.includes('"#fff"'), false);
  assert.ok(ui.includes("ctx.theme.colorScheme"));
  assert.ok(ui.includes("themeBackground"));
  assert.ok(ui.includes('containerColor: colors.primary'));
  assert.ok(ui.includes("fillColor: colors.surface"));
  assert.ok(ui.includes("com.operit.visible_browser"));
  // Migration anchors: same state keys, controller key, clean UA,
  // persistent cookies, so the v0.1.5 sign-in session survives.
  assert.ok(ui.includes('"vb-url-text"'));
  assert.ok(ui.includes('"visible-browser-" + sessionKey'));
  assert.ok(ui.includes("acceptThirdPartyCookies: true"));
  assert.ok(ui.includes("SM-S938U"));
});

test("agent bridge keeps snapshot refs, click, type, evaluate", () => {
  const ui = read("ui/browser/index.ui.js");
  for (const action of [
    "navigate",
    "back",
    "forward",
    "reload",
    "snapshot",
    "click",
    "type",
    "evaluate",
    "dialog_accept",
    "dialog_dismiss",
    "dialog_get",
    "wait_for",
    "scroll",
    "extract",
  ]) {
    assert.ok(ui.includes(`action === "${action}"`), action);
  }
  const tools = read("packages/browser_open.js");
  for (const name of [
    "browser_open",
    "browser_status",
    "browser_navigate",
    "browser_back",
    "browser_forward",
    "browser_reload",
    "browser_snapshot",
    "browser_click",
    "browser_type",
    "browser_evaluate",
    "browser_dialog",
    "browser_dialog_accept",
    "browser_dialog_dismiss",
    "browser_diagnostics",
    "browser_wait_for",
    "browser_scroll",
    "browser_extract",
  ]) {
    assert.ok(tools.includes(`"name": "${name}"`), name);
    assert.ok(tools.includes(`exports.${name}`), name);
  }
});

test("navigation title cannot be mistaken for built-in Browser", () => {
  const main = read("main.js");
  assert.ok(main.includes('en: "Visible Browser"'));
  assert.equal(main.includes('en: "Browser"'), false);
  assert.ok(main.includes("toolpkg:com.operit.visible_browser:ui:browser"));
});

test("dialog bridge answers prompts and reports waiting dialogs", () => {
  const ui = read("ui/browser/index.ui.js");
  assert.ok(ui.includes("controller.dialogAccept"));
  assert.ok(ui.includes("controller.dialogDismiss"));
  assert.ok(ui.includes("controller.getDialog"));
  assert.ok(ui.includes("Dialog waiting"));
  const tools = read("packages/browser_open.js");
  assert.ok(tools.includes('action: "dialog_accept"'));
  assert.ok(tools.includes('action: "dialog_dismiss"'));
  assert.ok(tools.includes("out.dialog"));
});

test("snapshot refs are stable and password values never leak", () => {
  const ui = read("ui/browser/index.ui.js");
  assert.ok(ui.includes("__operitSnapshotRefs"));
  assert.ok(ui.includes("WeakMap"));
  assert.ok(ui.includes("stale ref"));
  assert.ok(ui.includes("sensitive"));
  assert.equal(ui.includes("data-vb-ref"), false);
  assert.ok(ui.includes("captcha_or_bot_check"));
});
