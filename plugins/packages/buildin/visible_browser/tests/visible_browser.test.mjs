import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

test("manifest upgrades device-only v0.1.5 in place", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.toolpkg_id, "com.operit.visible_browser");
  assert.equal(manifest.version, "0.2.6");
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
  // One UA policy: generic fallback model, no device-specific
  // SM-S938U string, desktop twin with the same Chrome version.
  assert.equal(ui.includes("SM-S938U"), false);
  assert.ok(ui.includes("Android 14; Pixel 7"));
  assert.ok(ui.includes("X11; Linux x86_64"));
  assert.ok(ui.includes("Chrome/131.0.0.0"));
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
    "browser_console_messages",
    "browser_network_requests",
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
    "desktop_mode",
    "set_user_agent",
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
  assert.ok(screenshot.description.en.includes("full page"));
  assert.ok(screenshot.description.en.includes("32768"));
  assert.ok(screenshot.description.en.includes("real JPEG"));
  const shotParams = screenshot.parameters.map((param) => param.name);
  for (const param of ["type", "quality", "ref", "selector", "fullPage"]) {
    assert.ok(shotParams.includes(param), param);
  }
  assert.equal(screenshot.description.en.includes("not supported"), false);
});

test("screenshot reaches the host capture and errors stay loud", () => {
  const ui = read("ui/browser/index.ui.js");
  assert.ok(ui.includes('action === "screenshot"'));
  assert.ok(ui.includes("controller.captureScreenshot(options)"));
  assert.ok(ui.includes("data:image/png;base64,"));
  assert.ok(ui.includes("data:image/jpeg;base64,"));
  assert.ok(ui.includes("Visible Browser v0.2.6"));
  const tools = read("packages/browser_open.js");
  assert.ok(tools.includes('action: "screenshot"'));
  assert.ok(tools.includes("image_link"));
  assert.ok(tools.includes("32768"));
  assert.equal(tools.includes("full-page screenshots are not supported"), false);
  assert.equal(tools.includes("element screenshots are not supported"), false);
  const main = read("main.js");
  assert.ok(main.includes('version: "0.2.6"'));
});

test("browser_screenshot writes honest jpeg and full-page metadata", async () => {
  const vm = await import("node:vm");
  const jpegBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 0xff, 0xd9]).toString("base64");
  const written = [];
  const commands = [];
  const sandbox = {
    exports: {},
    console,
    OPERIT_CLEAN_ON_EXIT_DIR: "/tmp/clean",
    ToolPkg: {
      ipc: {
        call: async (name, payload) => {
          commands.push(payload.command);
          return {
            ok: true,
            result: {
              url: "https://example.com/",
              screenshot: {
                screenshot: "data:image/jpeg;base64," + jpegBase64,
                type: "jpeg",
                width: 800,
                height: 4000,
                fullPage: true,
                element: false,
                scrolled: true,
                stickyHidden: 1,
                strips: 5,
              },
            },
          };
        },
      },
    },
    Tools: {
      Files: {
        mkdir: async () => {},
        writeBinary: async (path, data) => written.push([path, data]),
      },
      Media: { registerFromPath: async () => ({ link: "image://shot" }) },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(read("packages/browser_open.js"), sandbox);
  const result = await sandbox.exports.browser_screenshot({
    type: "jpeg",
    quality: 80,
    fullPage: true,
  });
  assert.equal(result.success, true);
  assert.equal(result.type, "jpeg");
  assert.equal(result.width, 800);
  assert.equal(result.height, 4000);
  assert.equal(result.fullPage, true);
  assert.equal(result.scrolled, true);
  assert.ok(result.file_path.endsWith(".jpg"));
  assert.equal(written[0][1], jpegBase64);
  assert.equal(commands[0].type, "jpeg");
  assert.equal(commands[0].quality, 80);
  assert.equal(commands[0].fullPage, true);

  const conflict = await sandbox.exports.browser_screenshot({
    fullPage: true,
    ref: "e3",
  });
  assert.equal(conflict.success, false);
  assert.ok(conflict.error.includes("cannot combine fullPage"));
});

test("browser_screenshot refuses mislabelled bytes", async () => {
  const vm = await import("node:vm");
  const pngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).toString("base64");
  const sandbox = {
    exports: {},
    console,
    OPERIT_CLEAN_ON_EXIT_DIR: "/tmp/clean",
    ToolPkg: {
      ipc: {
        call: async () => ({
          ok: true,
          result: {
            screenshot: {
              screenshot: "data:image/jpeg;base64," + pngBase64,
              type: "jpeg",
              width: 10,
              height: 10,
            },
          },
        }),
      },
    },
    Tools: {
      Files: { mkdir: async () => {}, writeBinary: async () => {} },
      Media: { registerFromPath: async () => ({ link: "image://shot" }) },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(read("packages/browser_open.js"), sandbox);
  const result = await sandbox.exports.browser_screenshot({ type: "jpeg" });
  assert.equal(result.success, false);
  assert.ok(result.error.includes("bytes do not match"));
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

test("console and network tools use native host capture", async () => {
  const ui = read("ui/browser/index.ui.js");
  assert.ok(ui.includes('action === "console_messages"'));
  assert.ok(ui.includes('action === "network_requests"'));
  assert.ok(ui.includes("controller.getConsoleMessages"));
  assert.ok(ui.includes("controller.getNetworkRequests"));
  assert.ok(ui.includes("console capture is not supported by this host build"));
  assert.ok(ui.includes("network capture is not supported by this host build"));

  const tools = read("packages/browser_open.js");
  // Level is documented as a severity threshold, not exact match.
  assert.ok(tools.includes("Severity threshold"));
  assert.ok(tools.includes("everything above it"));
  assert.ok(tools.includes("Headers are never recorded"));

  // Builtin package documents the same semantics.
  const pkg = read("../browser.ts");
  const metadata = JSON.parse(
    pkg.match(/\/\* METADATA\n(\{[\s\S]*?\})\*\//)[1],
  );
  const consoleTool = metadata.tools.find(
    (tool) => tool.name === "console_messages",
  );
  assert.ok(consoleTool.description.en.includes("native console capture"));
  assert.ok(consoleTool.description.en.includes("cap 500"));
  const level = consoleTool.parameters.find(
    (param) => param.name === "level",
  );
  assert.ok(level.description.en.includes("severity threshold"));
  const networkTool = metadata.tools.find(
    (tool) => tool.name === "network_requests",
  );
  assert.ok(networkTool.description.en.includes("native network capture"));
  assert.ok(networkTool.description.en.includes("Cookie and Authorization"));
  assert.deepEqual(
    networkTool.parameters.map((param) => param.name),
    ["includeStatic", "filename"],
  );

  // Command routing and level validation, exercised for real.
  const vm = await import("node:vm");
  const commands = [];
  const sandbox = {
    exports: {},
    console,
    OPERIT_CLEAN_ON_EXIT_DIR: "/tmp/clean",
    ToolPkg: {
      ipc: {
        call: async (name, payload) => {
          commands.push(payload.command);
          return { ok: true, result: [{ level: "error", message: "x" }] };
        },
      },
    },
    Tools: { Files: {}, Media: {} },
  };
  vm.createContext(sandbox);
  vm.runInContext(tools, sandbox);
  const ok = await sandbox.exports.browser_console_messages({
    level: "WARNING",
  });
  assert.equal(ok.success, true);
  assert.equal(
    JSON.stringify(commands[0]),
    JSON.stringify({ action: "console_messages", level: "warning" }),
  );
  const bad = await sandbox.exports.browser_console_messages({
    level: "verbose",
  });
  assert.equal(bad.success, false);
  assert.ok(bad.error.includes("severity threshold"));
  const net = await sandbox.exports.browser_network_requests({
    includeStatic: true,
  });
  assert.equal(net.success, true);
  assert.equal(
    JSON.stringify(commands[1]),
    JSON.stringify({ action: "network_requests", includeStatic: true }),
  );
});

test("desktop mode and user agent tools reach the page with validation", async () => {
  const ui = read("ui/browser/index.ui.js");
  for (const action of ["desktop_mode", "set_user_agent"]) {
    assert.ok(ui.includes(`action === "${action}"`), action);
  }
  assert.ok(ui.includes("controller.setUserAgent(userAgent)"));
  assert.ok(ui.includes("uaPreference"));
  assert.ok(ui.includes("width=1280"));
  const tools = read("packages/browser_open.js");
  for (const name of ["browser_desktop_mode", "browser_set_user_agent"]) {
    assert.ok(tools.includes(`"name": "${name}"`), name);
    assert.ok(tools.includes(`exports.${name}`), name);
  }
  assert.ok(tools.includes("client hints"));
  assert.ok(tools.includes("visible browser only"));

  // Validation and command routing, exercised for real.
  const vm = await import("node:vm");
  const commands = [];
  const sandbox = {
    exports: {},
    console,
    ToolPkg: {
      ipc: {
        call: async (name, payload) => {
          commands.push(payload.command);
          return { ok: true, result: { success: true } };
        },
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(tools, sandbox);
  const enable = await sandbox.exports.browser_desktop_mode({
    action: "enable",
    scope: "global",
    reload: false,
  });
  assert.equal(enable.success, true);
  assert.equal(
    JSON.stringify(commands[0]),
    JSON.stringify({
      action: "desktop_mode",
      modeAction: "enable",
      scope: "global",
      reload: false,
    }),
  );
  const set = await sandbox.exports.browser_set_user_agent({
    action: "set",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0.0.0",
  });
  assert.equal(set.success, true);
  assert.equal(commands[1].action, "set_user_agent");
  for (const [fn, params] of [
    ["browser_desktop_mode", { action: "toggle" }],
    ["browser_desktop_mode", { action: "enable", scope: "window" }],
    ["browser_desktop_mode", { action: "status", reload: true }],
    ["browser_desktop_mode", { action: "enable", bogus: 1 }],
    ["browser_set_user_agent", { action: "set" }],
    ["browser_set_user_agent", { action: "set", userAgent: "  Mozilla/5.0  " }],
    ["browser_set_user_agent", { action: "set", userAgent: "abc" }],
    ["browser_set_user_agent", { action: "preset", preset: "tablet" }],
    ["browser_set_user_agent", { action: "clear", userAgent: "Mozilla/5.0" }],
  ]) {
    const bad = await sandbox.exports[fn](params);
    assert.equal(bad.success, false, fn + " " + JSON.stringify(params));
    assert.ok(bad.error.length > 0);
  }
  assert.equal(commands.length, 2);
});
