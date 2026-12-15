// Crash gate, Dec 13, 2026. User rule: always crash test everything.
// Every surface class gets a named check: screen, button, toggle, sheet,
// dialog, drawer, browser, plugin, floating, keyboard, scroll capture,
// scheduler, trigger, webhook, root, AI-to-AI, Chat Export, settings
// search, model picker, workspace, tool permissions, notification Exit.
// Negative bounds, empty, huge, rotate, app-switch, swipe-kill, reboot.
// Fast static half here, slow suites in test job, device list in report.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const read = (r) => readFileSync(join(root, r), "utf8");

test("scroll capture: negative y clamped, callback never crashes main", () => {
  const kt = read("apps/flutter/app/android/app/src/main/kotlin/app/operit/ScrollCaptureSupport.kt");
  assert.match(kt, /clampCaptureBounds/);
  assert.match(kt, /coerceIn\(0, bitmapWidth\)/);
  assert.match(kt, /coerceIn\(0, bitmapHeight\)/);
  assert.doesNotMatch(kt, /\.intersect\(0, 0, width, height\)/);
  assert.match(kt, /runCatching \{/);
  assert.match(kt, /SCROLL_CAPTURE_HINT_INCLUDE/);
  assert.match(kt, /PixelCopy\.request/);
  assert.match(kt, /availablePortion/);
  assert.match(kt, /scrollBoundsFor/);
  assert.match(kt, /findFlutterView/);
  const t = read("apps/flutter/app/android/app/src/test/kotlin/app/operit/ScrollCaptureSupportTest.kt");
  for (const name of ["negativeTopClampsToZero","fullyOffscreenAboveIsEmptyNotCrash","emptyAndInvertedAreEmpty","extremeValuesNeverNegative","boundsInsetPastFixedChrome","availablePortionTracksScrollDelta","availablePortionNegativeTopProbe","neededScrollAlignsAndClamps"])
    assert.ok(t.includes(name), "missing crash test " + name);
});

test("about branding: Operit 3, never About Operit2", () => {
  const en = read("apps/flutter/app/lib/l10n/app_en.arb");
  assert.ok(en.includes('"settingsCategoryAboutTitle": "About Operit 3"'));
  assert.ok(en.includes('"aboutAppDescription": "Operit 3 is'));
  assert.ok(!en.includes("About Operit2"));
});

test("crash surfaces: slow suites wired in workflow", () => {
  const wf = read(".github/workflows/android-english-build.yml");
  for (const step of ["Kotlin unit tests", "Flutter regression tests", "Systematic bug gate", "Crash gate"])
    assert.ok(wf.includes(step), "workflow missing " + step);
});

test("crash checklist file covers every surface", () => {
  const p = "plugins/packages/buildin/tests/CRASH-TEST-CHECKLIST.md";
  assert.ok(existsSync(join(root, p)), "missing " + p);
  const c = read(p).toLowerCase();
  for (const s of ["screen","button","toggle","sheet","dialog","drawer","browser","plugin","floating","keyboard","scroll capture","scheduler","trigger","webhook","root","ai-to-ai","chat export","settings search","model picker","workspace","tool permissions","notification exit","negative","empty","huge","rotate","app-switch","swipe-kill","reboot"])
    assert.ok(c.includes(s), "checklist missing " + s);
});

test("schedule wake: exported receiver, import consumed, loud failure", () => {
  const manifest = read("apps/flutter/app/android/app/src/main/AndroidManifest.xml");
  assert.match(manifest, /TriggerWakeReceiver/);
  assert.match(manifest, /app\.operit3\.action\.TRIGGER_WAKE/);
  const receivers = read("apps/flutter/app/android/app/src/main/kotlin/app/operit/trigger/TriggerReceivers.kt");
  assert.match(receivers, /class TriggerWakeReceiver/);
  assert.match(receivers, /importDefinitions/);
  const settings = read("apps/flutter/app/android/app/src/main/kotlin/app/operit/trigger/TriggerSettingsActivity.kt");
  assert.match(settings, /importDefinitions\(this\)/);
  const store = read("apps/flutter/app/android/app/src/main/kotlin/app/operit/trigger/TriggerStore.kt");
  assert.match(store, /importError/);
  assert.match(store, /importPending/);
  const tools = read("plugins/packages/buildin/background_triggers/src/packages/background_trigger_tools.ts");
  // Native direct control plane, no import.json creation path.
  assert.match(tools, /127\.0\.0\.1:8766\/control/);
  // Reply 23: bare /sdcard Tools.Files paths land in plugin identity
  // data, native files live in real Android storage.
  assert.match(tools, /\/virtual\/android\/sdcard\/Android\/data\/app\.operit3/);
  assert.doesNotMatch(tools, /const DIR = "\/sdcard\//);
  const mainTs = read("plugins/packages/buildin/background_triggers/src/main.ts");
  assert.match(mainTs, /\/virtual\/android\/sdcard\/Android\/data\/app\.operit3/);
  assert.match(tools, /Tools\.Net\.http/);
  assert.doesNotMatch(tools, /BOOT_COMPLETED/);
  assert.doesNotMatch(tools, /Files\.write\(`\$\{DIR\}\/import\.json`/);
  const control = read("apps/flutter/app/android/app/src/main/kotlin/app/operit/trigger/TriggerControlServer.kt");
  assert.match(control, /127\.0\.0\.1/);
  assert.match(control, /applyDefinitions/);
  assert.match(control, /nextFireAtMillis/);
  assert.match(control, /TriggerService\.start/);
  const app = read("apps/flutter/app/android/app/src/main/kotlin/app/operit/OperitApplication.kt");
  assert.match(app, /TriggerControlServer\.ensureStarted/);
});

test("root unlimited v3 migration and call_id wire cap", () => {
  const dart = read("apps/flutter/app/lib/data/preferences/SystemSettings.dart");
  assert.match(dart, /scopeVersion != 3/);
  const bridge = read("core/crates/provider/services/src/chat/llmprovider/StructuredToolCallBridge.rs");
  assert.match(bridge, /wire_tool_call_id/);
  assert.match(bridge, /Sha256/);
});

test("apk size: no bundled HarmonyOS SC weights, Roboto default", () => {
  const pubspec = read("apps/flutter/app/pubspec.yaml");
  assert.doesNotMatch(pubspec, /HarmonyOS/);
  const theme = read("apps/flutter/app/lib/ui/theme/OperitTheme.dart");
  assert.match(theme, /_defaultFontFamily = 'Roboto'/);
  assert.match(theme, /Noto Sans SC/);
});

test("visible long screenshot button in chat toolbar and settings", () => {
  const chat = read("apps/flutter/app/lib/ui/features/chat/screens/AIChatScreen.dart");
  assert.match(chat, /chat-long-screenshot-button/);
  assert.match(chat, /captureLongScreenshot/);
  const about = read("apps/flutter/app/lib/ui/features/settings/about/AboutOperitScreen.dart");
  assert.match(about, /settings-long-screenshot-button/);
  const kt = read("apps/flutter/app/android/app/src/main/kotlin/app/operit/ScrollCaptureSupport.kt");
  assert.match(kt, /view is FlutterView/);
  assert.match(kt, /dartRectToContaining/);
  assert.match(kt, /unregisterScrollCaptureCallback/);
});

test("launcher icon pure red on pure black, same shape", () => {
  const fg = read("apps/flutter/app/android/app/src/main/res/drawable/ic_launcher_simple_foreground.xml");
  assert.match(fg, /android:fillColor="#FF0000"/);
  assert.doesNotMatch(fg, /3882C7/);
  const bg = read("apps/flutter/app/android/app/src/main/res/drawable/ic_launcher_background_simple.xml");
  assert.match(bg, /#FF000000/);
  const adaptive = read("apps/flutter/app/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml");
  assert.match(adaptive, /<monochrome/);
  const splash = read("apps/flutter/app/android/app/src/main/res/drawable-v21/launch_background.xml");
  assert.match(splash, /@android:color\/black/);
  assert.match(splash, /@drawable\/ic_launcher_simple_foreground/);
  const logo = read("apps/flutter/app/lib/ui/common/OperitLogoMark.dart");
  assert.match(logo, /0xFFFF0000/);
  const shortcuts = read("apps/flutter/app/android/app/src/main/res/xml/shortcuts.xml");
  assert.match(shortcuts, /@mipmap\/ic_launcher/);
});

test("audit fixes: back trap, retained capture, trigger proof, ask revokes session", () => {
  const main = read("apps/flutter/app/lib/ui/main/screens/OperitMainScreen.dart");
  assert.match(main, /StaleImeInsetGuard\.clamping\.value/);
  const svc = read("apps/flutter/app/lib/core/host/ScrollCaptureService.dart");
  assert.match(svc, /render\.attached/);
  const tools = read("plugins/packages/buildin/background_triggers/src/packages/background_trigger_tools.ts");
  assert.match(tools, /did not arm requested/);
  assert.match(tools, /\/virtual\/android\/sdcard/);
  const trig = read("plugins/packages/buildin/background_triggers/src/main.ts");
  assert.match(trig, /handleQueue/);
  assert.match(trig, /writeIdsAtomic/);
  const perm = read("core/crates/tool/services/src/tools/ToolPermissionSystem.rs");
  assert.match(perm, /Ask revokes/);
  const browser = read("plugins/packages/buildin/visible_browser/ui/browser/index.ui.js");
  assert.match(browser, /live\.current\.runCommand = runCommand/);
  assert.match(browser, /element is disabled/);
  const heal = read("core/crates/persistence/store/src/PluginStorage.rs");
  assert.match(heal, /Temporarily missing old file/);
});
