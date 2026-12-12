/* METADATA
{
    "api_version": "2.0.0",
    "name": "floating_modes_tools",
    "display_name": { "en": "Floating Modes Tools" },
    "description": {
        "en": "Operit 1 floating modes on the Operit 2 host: floating chat ball, floating screen OCR, floating window, fullscreen, and result display, started through Chat.startService initial modes, plus overlay capability and permission checks and a home screen desktop widget. Voice ball is not exposed here because voice work is owned separately. Overlay modes need the system draw-over-apps permission; floating_capabilities reports it and floating_request_permission opens the system setting."
    },
    "category": "System",
    "tools": [
        { "name": "floating_start", "description": { "en": "Start a floating mode over other apps: ball (floating chat ball), screen_ocr (capture a screen region and ask about its text), window, fullscreen, or result_display. Default is the configured mode (ball)." }, "parameters": [
            { "name": "mode", "description": { "en": "ball, screen_ocr, window, fullscreen, or result_display." }, "type": "string", "required": false },
            { "name": "timeout_ms", "description": { "en": "Startup wait in milliseconds, 1000-120000. Default is the configured value (30000)." }, "type": "number", "required": false },
            { "name": "keep_if_exists", "description": { "en": "Keep an existing floating service instead of replacing it. Default is the configured value (true)." }, "type": "boolean", "required": false }
        ] },
        { "name": "floating_stop", "description": { "en": "Stop the floating chat service." }, "parameters": [] },
        { "name": "floating_capabilities", "description": { "en": "Report floating window capabilities and overlay permission state without opening a window or a permission prompt." }, "parameters": [] },
        { "name": "floating_request_permission", "description": { "en": "Open the system overlay (draw over other apps) permission setting when the host requires it. Check floating_capabilities again afterwards." }, "parameters": [] },
        { "name": "floating_list_modes", "description": { "en": "List the floating modes this package can start, with what each one does." }, "parameters": [] },
        { "name": "get_floating_modes_settings", "description": { "en": "Show Floating Modes settings. Every option is exposed, none is hidden." }, "parameters": [] },
        { "name": "update_floating_modes_settings", "description": { "en": "Change Floating Modes settings. Only the fields given are changed. Widget title and mode apply when the package reloads." }, "parameters": [
            { "name": "default_mode", "description": { "en": "ball, screen_ocr, window, fullscreen, or result_display." }, "type": "string", "required": false },
            { "name": "timeout_ms", "description": { "en": "Startup wait in milliseconds, 1000-120000." }, "type": "number", "required": false },
            { "name": "keep_if_exists", "description": { "en": "Keep an existing floating service instead of replacing it." }, "type": "boolean", "required": false },
            { "name": "widget_title", "description": { "en": "Home screen widget title." }, "type": "string", "required": false },
            { "name": "widget_subtitle", "description": { "en": "Home screen widget subtitle." }, "type": "string", "required": false },
            { "name": "widget_mode", "description": { "en": "Mode the widget button starts: ball, screen_ocr, window, fullscreen, or result_display." }, "type": "string", "required": false }
        ] }
    ]
}*/

import {
  buildStartOptions, loadConfig, MODE_DESCRIPTIONS, normalizeFloatingModesConfig,
  parseFloatingMode, saveConfig,
  type FileDeps, type FloatingMode,
} from "../core.js";

function deps(): FileDeps {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

function wrap<T>(handler: (params: T) => Promise<unknown>, params: T): Promise<void> {
  return handler(params).then(
    (result) => { complete(result); },
    (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); },
  );
}

async function floatingStart(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const mode: FloatingMode = parseFloatingMode(params.mode, cfg.defaultMode);
  const options = buildStartOptions(cfg, mode, {
    timeoutMs: typeof params.timeout_ms === "number" ? params.timeout_ms : undefined,
    keepIfExists: typeof params.keep_if_exists === "boolean" ? params.keep_if_exists : undefined,
  });
  const result: unknown = await Tools.Chat.startService(options as never);
  return {
    success: true,
    results: "Started floating mode " + mode + " (" + MODE_DESCRIPTIONS[mode] + ") If nothing appeared, run floating_capabilities and grant the overlay permission with floating_request_permission.",
    mode,
    options,
    host_result: result ?? null,
  };
}

async function floatingStop(): Promise<unknown> {
  const result: unknown = await Tools.Chat.stopService();
  return { success: true, results: "Floating chat service stopped.", host_result: result ?? null };
}

async function floatingCapabilities(): Promise<unknown> {
  const capabilities: unknown = await ToolPkg.ui.floatingWindows.capabilities();
  return {
    success: true,
    results: "Floating capabilities: " + JSON.stringify(capabilities),
    capabilities: capabilities ?? null,
  };
}

async function floatingRequestPermission(): Promise<unknown> {
  const granted: unknown = await ToolPkg.ui.floatingWindows.requestPermission();
  return {
    success: true,
    results: "Overlay permission request sent to the system setting. Granted now: " + String(granted) + ". Run floating_capabilities again after changing it.",
    granted: granted ?? null,
  };
}

async function floatingListModes(): Promise<unknown> {
  const modes = (Object.keys(MODE_DESCRIPTIONS) as FloatingMode[]).map((mode) => ({ mode, description: MODE_DESCRIPTIONS[mode] }));
  return { success: true, results: modes.map((m) => m.mode + ": " + m.description).join("\n"), modes };
}

async function getSettings(): Promise<unknown> {
  const cfg = await loadConfig(deps());
  return { success: true, results: JSON.stringify(cfg, null, 2), ...cfg };
}

async function updateSettings(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const overrides: Record<string, unknown> = {};
  if (params.default_mode !== undefined) overrides.defaultMode = params.default_mode;
  if (params.timeout_ms !== undefined) overrides.timeoutMs = params.timeout_ms;
  if (params.keep_if_exists !== undefined) overrides.keepIfExists = params.keep_if_exists;
  if (params.widget_title !== undefined) overrides.widgetTitle = params.widget_title;
  if (params.widget_subtitle !== undefined) overrides.widgetSubtitle = params.widget_subtitle;
  if (params.widget_mode !== undefined) overrides.widgetMode = params.widget_mode;
  const next = normalizeFloatingModesConfig({ ...cfg, ...overrides });
  await saveConfig(deps(), next);
  return { success: true, results: "Floating Modes settings saved. Widget title and mode apply when the package reloads.", ...next };
}

exports.floating_start = (params: Record<string, unknown>) => wrap(floatingStart, params);
exports.floating_stop = () => wrap(floatingStop, undefined as never);
exports.floating_capabilities = () => wrap(floatingCapabilities, undefined as never);
exports.floating_request_permission = () => wrap(floatingRequestPermission, undefined as never);
exports.floating_list_modes = () => wrap(floatingListModes, undefined as never);
exports.get_floating_modes_settings = () => wrap(getSettings, undefined as never);
exports.update_floating_modes_settings = (params: Record<string, unknown>) => wrap(updateSettings, params);
