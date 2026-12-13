// Systematic bug gate, Dec 13, 2026. One named check per failure class
// that reached the device or was ordered into the smoke list: workspace
// read-only, duplicate settings, Chinese UI, nav clipping, scheduler
// limits, Visible Browser preference, Memory, plus every settings
// screen, browser both entries, chat send, model config, plugins,
// notification Exit, keyboard app-switch, tool permission bulk, and
// workspace config save.
//
// This file is the fast half. It runs in the build job before the long
// compile, so a failure here blocks the APK. The slow half is the
// Flutter, Kotlin, Rust, and package suites wired in the test job of
// the same workflow; the last test here fails if any of those steps is
// dropped, so coverage cannot drift silently again.
//
// A failing test here is a real open bug or a real coverage gap, with
// the fix named in the assertion message. Do not weaken a check to
// make the gate green. Fix the app, or fix the wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const buildinDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(buildinDir, "..", "..", "..");
const read = (rel) => readFileSync(join(repoRoot, rel), "utf8");
const workflow = () => read(".github/workflows/android-english-build.yml");

function duplicates(values) {
  const seen = new Set(), dup = new Set();
  for (const value of values) {
    if (seen.has(value)) dup.add(value);
    seen.add(value);
  }
  return [...dup];
}

const settingsModels = () =>
  read("apps/flutter/app/lib/ui/features/settings/models/SettingsModels.dart");
const settingsDetail = () =>
  read("apps/flutter/app/lib/ui/features/settings/components/SettingsDetailView.dart");

function settingsCategories() {
  const block = settingsModels().match(/enum SettingsCategory \{([\s\S]*?)\}/);
  assert.ok(block, "SettingsCategory enum not found");
  return block[1].split("\n").map((line) => line.trim().replace(/,$/, ""))
    .filter(Boolean);
}

test("settings: every category is listed once, routed once, and searchable", () => {
  const categories = settingsCategories();
  assert.ok(categories.length >= 20, "settings category scan looks empty");
  const models = settingsModels();
  const groups = models.split("settingsListGroups")[1]
    .split("searchSettingsCategories")[0];
  const listed = [...groups.matchAll(/SettingsCategory\.(\w+)/g)]
    .map((match) => match[1]);
  assert.deepEqual(duplicates(listed), [], "settings category listed twice");
  // Profile opens from the settings header, so it is the one category
  // allowed outside the list. It must still be findable by search,
  // which only scans the listed groups today.
  const unlisted = categories.filter((name) => !listed.includes(name));
  assert.deepEqual(unlisted, [],
    "settings categories missing from the list and from search: "
    + unlisted.join(", ")
    + ". Fix: list each category in settingsListGroups, or extend "
    + "searchSettingsCategories to scan header-opened categories.");
  const routed = [...settingsDetail()
    .matchAll(/SettingsCategory\.(\w+) =>/g)].map((match) => match[1]);
  assert.deepEqual(duplicates(routed), [], "settings category routed twice");
  assert.deepEqual(categories.filter((name) => !routed.includes(name)), [],
    "settings categories with no panel route");
  const specs = [...models.matchAll(/SettingsCategory\.(\w+) => SettingsCategorySpec\(/g)]
    .map((match) => match[1]);
  assert.deepEqual(categories.filter((name) => !specs.includes(name)), [],
    "settings categories with no title spec, search cannot name them");
});

test("settings search: every category indexes its own controls", () => {
  const categories = settingsCategories();
  const index = settingsModels().split("settingsControlIndex")[1]
    .split("settingsListGroups")[0];
  const indexed = [...index.matchAll(/SettingsCategory\.(\w+):/g)]
    .map((match) => match[1]);
  const missing = categories.filter((name) => !indexed.includes(name));
  assert.deepEqual(missing, [],
    "settings categories whose controls are not searchable by name: "
    + missing.join(", ")
    + ". Fix: add each panel control title to settingsControlIndex, "
    + "matching the panel text exactly.");
});

test("workspace: default path handed to the config editor is writable", () => {
  // The device failure: summary.workspaceRoot is the VFS collection
  // path /operitapp/workspaces, and WorkspaceConfigEditor feeds it to
  // dart:io File, so Save targets the read-only root filesystem.
  const layout = read(
    "core/crates/foundation/host-contract/src/RuntimeStorageLayout.rs");
  const vfsRoot = layout.match(/VFS_WORKSPACE_ROOT: &str = "([^"]+)"/)[1];
  const service = read(
    "core/crates/runtime/application/src/services/WorkspaceService.rs");
  const panel = read(
    "apps/flutter/app/lib/ui/features/settings/workspace/WorkspaceSettingsPanel.dart");
  const editor = read(
    "apps/flutter/app/lib/ui/features/settings/workspace/WorkspaceConfigEditor.dart");
  const summaryIsVfs = service.includes("VfsPath::workspaceCollectionPath()");
  const editorUsesIo = /File\(p\.join\(_path/.test(editor);
  const editorTranslatesVfs = editor.includes(vfsRoot)
    || /workspaceCollection|VfsPath|resolveWorkspace|core.*[Bb]ridge/.test(editor);
  assert.ok(!(summaryIsVfs && panel.includes("workspaceRoot: data.workspaceRoot")
    && editorUsesIo && !editorTranslatesVfs),
    "workspace config editor receives the VFS path " + vfsRoot
    + " and writes it with dart:io File, which is read-only on Android. "
    + "Fix: pass a real writable workspace folder, or save through the "
    + "core VFS bridge instead of dart:io.");
});

test("workspace config save: load, save, and unknown keys survive", () => {
  const editor = read(
    "apps/flutter/app/lib/ui/features/settings/workspace/WorkspaceConfigEditor.dart");
  for (const needle of ["fromJsonText", "toJsonText", "unknownKeys",
    "defaultWorkspaceConfigPath", "readWorkspaceConfigFile",
    "writeWorkspaceConfigFile"]) {
    assert.ok(editor.includes(needle),
      "workspace config editor lost save behavior: " + needle);
  }
  const testFile = read("apps/flutter/app/test/system_settings_test.dart");
  assert.ok(testFile.includes("WorkspaceConfigData"),
    "no Flutter test covers WorkspaceConfigData round trip");
});

test("duplicate entry: settings, toolpkg, and preference gates stay wired", () => {
  const yaml = workflow();
  for (const needle of ["tests/builtin-declarations.test.mjs",
    "test/functional_config_panel_test.dart"]) {
    assert.ok(yaml.includes(needle), "CI no longer runs " + needle);
  }
});

test("CJK scan: English-only gate blocks the build job", () => {
  const yaml = workflow();
  const buildJob = yaml.split("\n  test:")[0];
  assert.ok(buildJob.includes("tests/english-only-ui.test.mjs"),
    "english-only CJK gate is not in the build job, Chinese UI can ship");
  assert.ok(existsSync(join(buildinDir, "tests/english-only-ui.test.mjs")),
    "english-only-ui.test.mjs is missing");
});

test("nav inset: bottom inset guard and its widget test stay wired", () => {
  assert.ok(existsSync(join(repoRoot,
    "apps/flutter/app/lib/ui/common/layout/SystemBottomInset.dart")),
    "SystemBottomInset.dart is missing, nav clipping guard is gone");
  const yaml = workflow();
  for (const needle of ["test/nav_bar_inset_test.dart",
    "test/app_content_safe_area_test.dart",
    "test/phone_layout_safe_area_test.dart"]) {
    assert.ok(yaml.includes(needle), "CI no longer runs " + needle);
  }
});

test("browser both entries: built-in route and Visible Browser package", () => {
  const registry = read(
    "apps/flutter/app/lib/ui/main/screens/ScreenRouteRegistry.dart");
  assert.ok(registry.includes("main.browser"),
    "built-in browser entry main.browser is gone");
  const manifest = JSON.parse(read(
    "plugins/packages/buildin/visible_browser/manifest.json"));
  assert.equal(manifest.toolpkg_id, "com.operit.visible_browser",
    "Visible Browser package id changed, device upgrade breaks");
  assert.equal(manifest.enabled_by_default, true,
    "Visible Browser is no longer enabled by default");
  const yaml = workflow();
  assert.ok(yaml.includes("visible_browser") && yaml.includes("tests/visible_browser.test.mjs"),
    "CI no longer runs Visible Browser node tests");
  assert.ok(yaml.includes("test/browser_chrome_test.dart"),
    "CI no longer runs built-in browser chrome tests");
});

test("Visible Browser preference: no undeclared preference storage", () => {
  // The device failure was a conflicting preference declaration. A
  // package that stores preferences must declare them in merge.json
  // so the declaration audit can see the owner. Visible Browser keeps
  // state in the native browser store, so it must not grow a private
  // preference file without declaring it.
  const main = read("plugins/packages/buildin/visible_browser/main.js");
  const open = read(
    "plugins/packages/buildin/visible_browser/packages/browser_open.js");
  const usesPreferences = /preferences|Preference/.test(main + open);
  const declared = existsSync(join(buildinDir,
    "visible_browser/src/storage/merge.json"));
  assert.ok(!usesPreferences || declared,
    "Visible Browser uses preferences with no src/storage/merge.json "
    + "declaration. Fix: declare the preference owner or stop storing "
    + "preferences in the package.");
});

test("chat send: submit decision and composer send tests stay wired", () => {
  const yaml = workflow();
  for (const needle of ["test/chat_input_submit_decision_test.dart",
    "test/chat_composer_send_action_menu_test.dart",
    "test/startup_conversation_test.dart"]) {
    assert.ok(yaml.includes(needle),
      "CI does not run chat send test " + needle
      + ". Fix: add it to the Flutter regression list.");
  }
});

test("model config: assignment, search, filter, and parameter tests wired", () => {
  const yaml = workflow();
  for (const needle of ["test/functional_config_panel_test.dart",
    "test/model_search_test.dart", "test/model_filter_test.dart",
    "test/model_parameters_test.dart",
    "test/provider_limit_fields_validation_test.dart"]) {
    assert.ok(yaml.includes(needle),
      "CI does not run model config test " + needle);
  }
});

test("plugins: catalog, subpackage, and declaration tests stay wired", () => {
  const yaml = workflow();
  for (const needle of ["test/subpackages_overview_test.dart",
    "test/extension_catalog_manager_test.dart",
    "tests/builtin-declarations.test.mjs"]) {
    assert.ok(yaml.includes(needle), "CI no longer runs " + needle);
  }
});

test("Memory: storage, migration, and recall suites stay wired", () => {
  const yaml = workflow();
  for (const needle of ["tests/migrate-space.test.mjs",
    "tests/storage-initialization.test.mjs",
    "tests/storage-persistence.test.mjs",
    "cargo test -p operit-store"]) {
    assert.ok(yaml.includes(needle),
      "CI does not run Memory test " + needle
      + ". Fix: wire the memory_base storage suites, not only migration.");
  }
});

test("notification Exit: foreground action gate and native tests wired", () => {
  const yaml = workflow();
  assert.ok(yaml.includes("tests/builtin-declarations.test.mjs"),
    "foreground notification Exit audit is not wired");
  assert.ok(/testDebugUnitTest|testReleaseUnitTest/.test(yaml),
    "CI never runs the Kotlin unit tests, so notification Exit, "
    + "scheduler restore, and trigger behavior are untested in CI. "
    + "Fix: add a Gradle unit test step for apps/flutter/app/android.");
});

test("keyboard app-switch: stale inset and resume tests stay wired", () => {
  const yaml = workflow();
  for (const needle of ["test/stale_ime_inset_guard_test.dart",
    "test/app_switch_keyboard_resume_test.dart",
    "test/chat_input_ime_keyboard_test.dart"]) {
    assert.ok(yaml.includes(needle),
      "CI does not run keyboard test " + needle);
  }
});

test("scheduler process-dead: boot receiver, restore, and exact alarms", () => {
  const manifest = read(
    "apps/flutter/app/android/app/src/main/AndroidManifest.xml");
  for (const needle of ["RECEIVE_BOOT_COMPLETED", "SCHEDULE_EXACT_ALARM",
    "TriggerBootReceiver", "BOOT_COMPLETED", "MY_PACKAGE_REPLACED"]) {
    assert.ok(manifest.includes(needle),
      "AndroidManifest lost scheduler process-dead wiring: " + needle);
  }
  const scheduler = read(
    "apps/flutter/app/android/app/src/main/kotlin/app/operit/HostEventScheduler.kt");
  assert.ok(scheduler.includes("fun restoreAll"),
    "HostEventScheduler.restoreAll is gone, alarms die with the process");
  const engine = read(
    "apps/flutter/app/android/app/src/main/kotlin/app/operit/trigger/TriggerEngine.kt");
  assert.ok(engine.includes("AndroidHostEventScheduler.restoreAll"),
    "nothing calls restoreAll after boot or process death");
  const yaml = workflow();
  assert.ok(/testDebugUnitTest|testReleaseUnitTest/.test(yaml),
    "Kotlin scheduler tests exist but CI never runs them");
});

test("scheduler limit: no silent cap behind an unlimited claim", () => {
  const panel = read(
    "apps/flutter/app/lib/ui/features/settings/system/SystemSettingsPanels.dart");
  const settings = read(
    "apps/flutter/app/lib/data/preferences/SystemSettings.dart");
  const claimsUnlimited = /Unlimited schedules/.test(panel);
  const scheduleBlock = settings.split("schedules: <ScheduledAutomation>[")[1]
    ?.split("],")[0] ?? "";
  assert.ok(!(claimsUnlimited && /\.take\(\d+\)/.test(scheduleBlock)),
    "scheduler UI claims unlimited schedules but parsing silently "
    + "caps the list. Fix: remove the cap or state the real limit.");
  assert.ok(/intervalSeconds: _int\(json\['intervalSeconds'\], 3600, 5,/.test(settings),
    "schedule interval floor changed from the claimed 5 seconds");
});

test("tool permissions bulk: set many at once, not only reset all", () => {
  const panel = read(
    "apps/flutter/app/lib/ui/features/settings/tools/ToolPermissionSettingsPanel.dart");
  for (const label of ["Allow all", "Ask all", "Forbid all"]) {
    assert.ok(panel.includes(label),
      "tool permissions bulk action is missing: " + label
      + ". Fix: add Allow all, Ask all, and Forbid all for a chosen "
      + "scope (all tools, search results, category, package).");
  }
  const yaml = workflow();
  assert.ok(yaml.includes("test/tool_permission_settings_test.dart"),
    "CI does not run tool permission settings tests");
});

test("settings smoke: every panel opens in a widget test wired in CI", () => {
  assert.ok(existsSync(join(repoRoot,
    "apps/flutter/app/test/systematic_settings_smoke_test.dart")),
    "systematic_settings_smoke_test.dart is missing, no test opens "
    + "every settings panel");
  const yaml = workflow();
  assert.ok(yaml.includes("test/systematic_settings_smoke_test.dart"),
    "CI does not run the every-settings-panel smoke test");
});

test("gate the gates: this file blocks the build and runs in the test job", () => {
  const yaml = workflow();
  const buildJob = yaml.split("\n  test:")[0];
  assert.ok(buildJob.includes("tests/systematic-bug-gate.test.mjs"),
    "systematic bug gate is not in the build job, it cannot block an APK");
  const occurrences = yaml.split("systematic-bug-gate.test.mjs").length - 1;
  assert.ok(occurrences >= 2,
    "systematic bug gate must run in both the build job and the test job");
});

test("limits: no invented ceiling or silent truncation in system settings", () => {
  const settings = read(
    "apps/flutter/app/lib/data/preferences/SystemSettings.dart");
  assert.ok(!/\.take\(\d+\)/.test(settings),
    "SystemSettings silently caps a list with take(N). "
    + "Fix: keep every entry, floors only.");
  assert.ok(!/substring\(0, maxLength\)/.test(settings),
    "SystemSettings truncates stored text on decode. "
    + "Fix: keep text verbatim, validate explicitly.");
  const panel = read(
    "apps/flutter/app/lib/ui/features/settings/system/SystemSettingsPanels.dart");
  assert.ok(!/maxLength: \d+/.test(panel),
    "a system settings field caps text length. Fix: remove maxLength.");
  assert.ok(!/canAdd: [^t]/.test(panel.replace(/canAdd: true,/g, "")),
    "a system settings list stops adding at a cap. Fix: canAdd true.");
  const rust = read("core/crates/provider/services/src/system_settings.rs");
  assert.ok(!/\.take\(\d+\)|chain\.len\(\) >= \d+/.test(rust),
    "Rust system settings caps a list or the fallback chain.");
  assert.ok(workflow().includes(
    "cargo test -p operit-providers --lib system_settings"),
    "CI does not run the Rust system settings tests");
  const params = read(
    "apps/flutter/app/lib/ui/features/settings/model/ModelParameters.dart");
  assert.ok(!/\.take\(4\)/.test(params),
    "stop sequences silently drop past four in the editor.");
});

test("nav inset: every bottom sheet clears the navigation bar", () => {
  const roots = ["apps/flutter/app/lib"];
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(join(repoRoot, dir),
        { withFileTypes: true })) {
      const rel = dir + "/" + entry.name;
      if (entry.isDirectory()) walk(rel);
      else if (entry.name.endsWith(".dart")) {
        const text = read(rel);
        for (const match of text.matchAll(/showModalBottomSheet/g)) {
          const head = text.slice(match.index, match.index + 900)
            .split("builder")[0];
          if (!head.includes("useSafeArea: true")) {
            offenders.push(rel);
          }
        }
      }
    }
  };
  roots.forEach(walk);
  assert.deepEqual(offenders, [],
    "bottom sheet without useSafeArea clips under the nav bar: "
    + offenders.join(", "));
});

test("duplicate entry: settings search index has no repeated control", () => {
  const models = settingsModels();
  const index = models.split("settingsControlIndex")[1]
    .split("settingsListGroups")[0];
  const titles = [...index.matchAll(/'([^']+)'/g)]
    .map((match) => match[1].toLowerCase());
  assert.ok(titles.length > 100, "settings control index scan looks empty");
  assert.deepEqual(duplicates(titles), [],
    "settings search index lists a control twice, search shows "
    + "duplicate results for one screen");
});
