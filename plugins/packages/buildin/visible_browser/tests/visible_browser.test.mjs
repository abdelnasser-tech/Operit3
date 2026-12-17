import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

test("manifest upgrades device-only v0.1.5 in place", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.toolpkg_id, "com.operit.visible_browser");
  assert.equal(manifest.version, "0.2.3");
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
    "browser_screenshot",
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
    "browser_find",
    "browser_storage",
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

test("find, storage, and network idle wait reach the live page", () => {
  const ui = read("ui/browser/index.ui.js");
  assert.ok(ui.includes('action === "find"'));
  assert.ok(ui.includes('action === "storage"'));
  assert.ok(ui.includes("networkIdle"));
  assert.ok(ui.includes("export_session"));
  assert.ok(ui.includes("HttpOnly cookies are not included"));
  const tools = read("packages/browser_open.js");
  assert.ok(tools.includes('action: "find"'));
  assert.ok(tools.includes('action: "storage"'));
  assert.ok(tools.includes('"name": "networkIdle"'));
});

test("builtin browser package exposes host tools it used to hide", () => {
  const pkg = read("../browser.ts");
  const metadata = JSON.parse(
    pkg.match(/\/\* METADATA\n(\{[\s\S]*?\})\*\//)[1],
  );
  const names = metadata.tools.map((tool) => tool.name);
  assert.equal(new Set(names).size, names.length);
  for (const name of [
    "forward",
    "reload",
    "stop",
    "status",
    "scroll",
    "read_page",
    "find",
    "act",
    "downloads",
    "storage",
  ]) {
    assert.ok(names.includes(name), name);
    assert.ok(pkg.includes(`exports.${name} =`), name);
  }
  const waitFor = metadata.tools.find((tool) => tool.name === "wait_for");
  const waitParams = waitFor.parameters.map((param) => param.name);
  for (const param of ["selector", "urlContains", "networkIdle", "timeout"]) {
    assert.ok(waitParams.includes(param), param);
  }
  const screenshot = metadata.tools.find(
    (tool) => tool.name === "take_screenshot",
  );
  assert.ok(screenshot.description.en.includes("Android"));
  assert.equal(screenshot.description.en.includes("do not yet support"), false);
});

test("screenshot reaches the host capture and errors stay loud", () => {
  const ui = read("ui/browser/index.ui.js");
  assert.ok(ui.includes('action === "screenshot"'));
  assert.ok(ui.includes("controller.captureScreenshot()"));
  assert.ok(ui.includes("data:image/png;base64,"));
  assert.ok(ui.includes("Visible Browser v0.2.3"));
  const tools = read("packages/browser_open.js");
  assert.ok(tools.includes('action: "screenshot"'));
  assert.ok(tools.includes("image_link"));
  assert.ok(tools.includes("full-page screenshots are not supported"));
  const main = read("main.js");
  assert.ok(main.includes('version: "0.2.3"'));
});

test("not-attached commands return a clear error, never a blank", () => {
  const main = read("main.js");
  assert.ok(main.includes("browser bridge not attached"));
  const tools = read("packages/browser_open.js");
  assert.ok(tools.includes("browser bridge call failed"));
  assert.ok(tools.includes("attached: false"));
  assert.ok(tools.includes("open the Browser page (sidebar) once"));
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
