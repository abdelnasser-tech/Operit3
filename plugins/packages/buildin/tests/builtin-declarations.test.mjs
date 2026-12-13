// Regression audit for duplicate or conflicting built-in declarations.
// The Memory Base split shipped a preference declaration whose reference
// target moved without a layout route, so character_cards failed to open on
// every chat. Duplicate tool catalog entries and duplicate subpackage ids
// break initialization the same way, so all three are checked together here.
//
// Prevention gates added Dec 12, 2026, after the merged build shipped four
// errors at once (conflicting preference declarations, Memory database
// identity mismatch, broken browser chrome, foreground notification with no
// Exit). Established patterns behind these checks:
// - Plugin registries enforce unique identifiers in CI and fail the build on
//   a duplicate instead of letting the second registration win silently
//   (lobe-chat-plugins checkUniqueIdentifier in its test workflow).
// - Android requires an action to stop a foreground service because its
//   notification cannot be dismissed
//   (developer.android.com/design/ui/mobile/guides/home-screen/notifications).
// - Migration safety is proven by opening a database created by the old
//   version with data in it, not by a fresh install (Android Room
//   MigrationTestHelper pattern). That half lives in the operit-store Rust
//   tests wired into CI next to this file: copied_memory_database_relocates_
//   to_memory_base_space and routed_reference_target_move_combines_old_and_
//   current_declarations. Browser chrome theming is covered by
//   test/browser_chrome_test.dart in the Flutter step of the same workflow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const buildinDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = join(buildinDir, "..");
const repoRoot = join(buildinDir, "..", "..", "..");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function packageDirsIn(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(root, entry.name, "manifest.json")))
    .map(entry => join(root, entry.name))
    .sort();
}

// Every package that can be installed side by side: built-in and external
// ship in the APK, examples can be installed by hand, so ids must be unique
// across all three, not just within one folder.
function allPackageDirs() {
  return ["buildin", "external", "examples"].flatMap(scope =>
    packageDirsIn(join(packagesDir, scope)).map(dir => ({ scope, dir })));
}

function duplicates(values) {
  const seen = new Set(), dup = new Set();
  for (const value of values) {
    if (seen.has(value)) dup.add(value);
    seen.add(value);
  }
  return [...dup];
}

test("toolpkg ids and subpackage ids are unique across all packages", () => {
  const toolpkgIds = [], subpackageIds = [];
  for (const { dir } of allPackageDirs()) {
    const manifest = readJson(join(dir, "manifest.json"));
    assert.ok(manifest.toolpkg_id, dir + " manifest has no toolpkg_id");
    toolpkgIds.push(manifest.toolpkg_id);
    const ownSubs = (manifest.subpackages ?? []).map(sub => sub.id);
    assert.ok(ownSubs.every(Boolean), dir + " declares a subpackage without an id");
    assert.deepEqual(duplicates(ownSubs), [], dir + " declares a subpackage id twice");
    subpackageIds.push(...ownSubs);
  }
  assert.ok(toolpkgIds.length > 40, "package scan looks empty");
  assert.deepEqual(duplicates(toolpkgIds), [], "duplicate toolpkg ids");
  assert.deepEqual(duplicates(subpackageIds), [], "duplicate subpackage ids");
  const collisions = subpackageIds.filter(id => toolpkgIds.includes(id));
  assert.deepEqual(collisions, [], "subpackage id collides with a toolpkg id");
});

test("package requirements name real packages, once, never themselves", () => {
  const known = new Set();
  const manifests = allPackageDirs().map(({ dir }) => ({
    dir, manifest: readJson(join(dir, "manifest.json")),
  }));
  for (const { manifest } of manifests) {
    known.add(manifest.toolpkg_id);
    for (const sub of manifest.subpackages ?? []) known.add(sub.id);
  }
  for (const { dir, manifest } of manifests) {
    for (const field of ["requires", "optional_requires"]) {
      const ids = (manifest[field] ?? []).map(entry => entry.id);
      assert.deepEqual(duplicates(ids), [], dir + " lists a " + field + " entry twice");
      for (const id of ids) {
        assert.notEqual(id, manifest.toolpkg_id, dir + " requires itself");
        assert.ok(known.has(id), dir + " " + field + " names unknown package " + id);
      }
    }
  }
});

// JSON.parse silently keeps the last value when an object repeats a key, so
// a duplicated declaration key in a manifest, merge descriptor, or arb file
// would ship whichever copy came last with no error anywhere. Scan the raw
// text and fail on any repeated key inside one object.
function duplicateJsonKeys(text) {
  const found = [];
  const stack = [];
  let i = 0;
  const readString = () => {
    let value = "";
    i++; // opening quote
    while (i < text.length && text[i] !== '"') {
      if (text[i] === "\\") { value += text[i + 1] ?? ""; i += 2; }
      else { value += text[i]; i++; }
    }
    i++; // closing quote
    return value;
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"') {
      const value = readString();
      let j = i;
      while (j < text.length && /\s/.test(text[j])) j++;
      const top = stack[stack.length - 1];
      if (text[j] === ":" && top?.kind === "object") {
        if (top.keys.has(value)) found.push(value);
        top.keys.add(value);
      }
    } else if (ch === "{") { stack.push({ kind: "object", keys: new Set() }); i++; }
    else if (ch === "[") { stack.push({ kind: "array" }); i++; }
    else if (ch === "}" || ch === "]") { stack.pop(); i++; }
    else i++;
  }
  return found;
}

test("manifests, storage descriptors, and arb files repeat no JSON key", () => {
  const files = [];
  for (const { dir } of allPackageDirs()) {
    files.push(join(dir, "manifest.json"));
    const storage = join(dir, "src", "storage");
    if (existsSync(storage)) {
      for (const name of readdirSync(storage)) {
        if (name.endsWith(".json")) files.push(join(storage, name));
      }
    }
  }
  for (const locale of ["en", "fr", "zh"]) {
    files.push(join(repoRoot, "apps/flutter/app/lib/l10n", "app_" + locale + ".arb"));
  }
  assert.ok(files.length > 50, "JSON scan looks empty");
  for (const file of files) {
    assert.deepEqual(
      duplicateJsonKeys(readFileSync(file, "utf8")), [],
      relative(repoRoot, file).split(sep).join("/") + " repeats a JSON key, the last copy would silently win",
    );
  }
});

test("arb locales carry the same message keys", () => {
  const keys = locale => new Set(Object.keys(
    readJson(join(repoRoot, "apps/flutter/app/lib/l10n", "app_" + locale + ".arb")),
  ).filter(key => !key.startsWith("@")));
  const en = keys("en");
  assert.ok(en.size > 1000, "arb scan looks empty");
  for (const locale of ["fr", "zh"]) {
    const other = keys(locale);
    assert.deepEqual([...en].filter(key => !other.has(key)), [],
      locale + " arb is missing en keys");
    assert.deepEqual([...other].filter(key => !en.has(key)), [],
      locale + " arb has keys en does not");
  }
});

// Native preference owners come from PreferenceSpaceMerge.rs, resolved
// through the RuntimeStorageLayout constants it references, so adding an
// owner in Rust extends this gate instead of drifting from a copied list.
function nativePreferenceTargets() {
  const layout = readFileSync(
    join(repoRoot, "core/crates/foundation/host-contract/src/RuntimeStorageLayout.rs"), "utf8");
  const paths = new Map();
  for (const match of layout.matchAll(
    /pub const ([A-Z0-9_]+): &str =\s*"([^"]+)"/g)) paths.set(match[1], match[2]);
  for (const match of layout.matchAll(
    /pub const ([A-Z0-9_]+): RuntimeStoragePathDefinition =\s*RuntimeStoragePathDefinition::\w+\(\s*"([^"]+)"/g)) {
    paths.set(match[1], match[2]);
  }
  for (const match of layout.matchAll(
    /pub const ([A-Z0-9_]+): &str = ([A-Z0-9_]+)\.path;/g)) {
    if (paths.has(match[2])) paths.set(match[1], paths.get(match[2]));
  }
  const merge = readFileSync(
    join(repoRoot, "core/crates/runtime/application/src/data/preferences/PreferenceSpaceMerge.rs"),
    "utf8");
  const targets = new Set();
  for (const match of merge.matchAll(/RuntimeStorageLayout::([A-Z0-9_]+)/g)) {
    if (paths.has(match[1])) targets.add(paths.get(match[1]));
  }
  assert.ok(targets.has("runtime/config/preferences/model_configs.preferences.json"),
    "native preference owner scan missed model_configs");
  assert.ok(targets.size >= 10, "native preference owner scan looks empty");
  return targets;
}

function mergeDeclarations() {
  // Map of preference file path to the descriptor declaring it.
  const declared = new Map();
  for (const { dir } of allPackageDirs()) {
    const manifest = readJson(join(dir, "manifest.json"));
    const mergePath = join(dir, "src", "storage", "merge.json");
    if (!existsSync(mergePath)) continue;
    for (const [name, descriptor] of Object.entries(readJson(mergePath))) {
      const path = "runtime/plugin_data/space/" + manifest.toolpkg_id + "/" + name + ".preferences.json";
      assert.ok(!declared.has(path), "two packages declare " + path);
      assert.ok(Number.isInteger(descriptor.version) && descriptor.version >= 1,
        path + " declaration has no positive integer version");
      assert.ok(Array.isArray(descriptor.references),
        path + " declaration has no references array");
      declared.set(path, { dir, name, descriptor });
    }
  }
  return declared;
}

test("preference declarations have no duplicate or dangling references", () => {
  const declared = mergeDeclarations();
  const native = nativePreferenceTargets();
  assert.ok(declared.size > 0, "no preference declarations found");
  for (const [path, { descriptor }] of declared) {
    const selectors = descriptor.references.map(reference =>
      JSON.stringify(reference.key) + " " + JSON.stringify(reference.path));
    assert.deepEqual(duplicates(selectors), [], path + " declares the same reference twice");
    for (const reference of descriptor.references) {
      assert.ok(
        native.has(reference.target) || declared.has(reference.target),
        path + " references undeclared preference file " + reference.target,
      );
    }
  }
});

test("database merge declarations are unique and reference declared files", () => {
  const declared = mergeDeclarations();
  const native = nativePreferenceTargets();
  let databases = 0;
  for (const { dir } of allPackageDirs()) {
    const storage = join(dir, "src", "storage");
    if (!existsSync(storage)) continue;
    for (const name of readdirSync(storage)) {
      if (!name.endsWith("-merge.json")) continue;
      databases++;
      const descriptor = readJson(join(storage, name));
      const label = relative(repoRoot, join(storage, name)).split(sep).join("/");
      assert.ok(Number.isInteger(descriptor.version) && descriptor.version >= 1,
        label + " has no positive integer version");
      const entityNames = descriptor.entities.map(entity => entity.name);
      assert.deepEqual(duplicates(entityNames), [], label + " declares an entity twice");
      for (const entity of descriptor.entities) {
        const references = [...(entity.keyReferences ?? []), ...(entity.references ?? [])];
        const selectors = references.map(reference => JSON.stringify(reference));
        assert.deepEqual(duplicates(selectors), [],
          label + " entity " + entity.name + " declares the same reference twice");
        for (const reference of references) {
          if (reference.target?.kind !== "preference") continue;
          assert.ok(
            native.has(reference.target.path) || declared.has(reference.target.path),
            label + " references undeclared preference file " + reference.target.path,
          );
        }
      }
    }
  }
  assert.ok(databases > 0, "no database merge declarations found");
});

test("internal tool catalog names are unique in both listings", () => {
  const internal = readFileSync(
    join(repoRoot, "core/crates/provider/services/src/chat/config/SystemToolPromptsInternal.rs"),
    "utf8",
  );
  const ai = readFileSync(
    join(repoRoot, "core/crates/provider/services/src/chat/config/SystemToolPrompts.rs"),
    "utf8",
  );
  const section = (source, start, end) => source.split(start)[1].split(end)[0];
  const toolNames = listing => [...listing.matchAll(/\btool\(\s*"([^"]+)"/g)].map(match => match[1]);
  // The catalog merges the AI listing with the internal listing, so a name
  // present in both is the duplicate that broke Memory initialization.
  const listings = {
    en: section(internal, "fn internalToolCategoriesEnSource", "fn internalToolCategoriesCnSource")
      + section(ai, "fn basic_tools_en", "fn basic_tools_cn")
      + section(ai, "fn file_system_tools_en", "fn file_system_tools_cn")
      + section(ai, "fn http_tools_en", "fn http_tools_cn"),
    cn: section(internal, "fn internalToolCategoriesCnSource", "fn tool(")
      + section(ai, "fn basic_tools_cn", "fn file_system_tools_en")
      + section(ai, "fn file_system_tools_cn", "fn http_tools_en")
      + section(ai, "fn http_tools_cn", "fn read_file_params"),
  };
  for (const [label, listing] of Object.entries(listings)) {
    const names = toolNames(listing);
    assert.ok(names.length > 50, label + " tool catalog listing looks empty");
    assert.deepEqual(duplicates(names), [], label + " tool catalog has duplicate entries");
  }
});

// A foreground service notification cannot be dismissed, so Android
// requires an action that stops the service. The merged build shipped one
// with no Exit at all. Static check, because driving a real notification
// needs a device: every file that calls startForeground must add an
// exit/stop action to its notification. One bounded exception below.
const foregroundExitExceptions = new Map([
  // Direct-boot restore attempt before first unlock: no UI to exit to, and
  // the worker always stopSelf()s in its finally block. The gate re-checks
  // that stopSelf is still there, so the exception cannot outlive its reason.
  ["apps/flutter/app/android/app/src/main/kotlin/app/operit/shizuku/EmbeddedShizukuLockedBootService.kt",
    "bounded pre-unlock attempt that always stops itself"],
]);

function sourceFiles(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).flatMap(entry => {
    const path = join(root, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(kt|java)$/.test(entry.name) ? [path] : [];
  });
}

test("every foreground service notification has an Exit or Stop action", () => {
  const roots = [
    join(repoRoot, "apps/flutter/app/android/app/src/main"),
    join(repoRoot, "apps/flutter/thirdparty/operit_keep_alive/android/src/main"),
  ];
  const foreground = roots.flatMap(sourceFiles)
    .filter(file => /\bstartForeground\s*\(/.test(readFileSync(file, "utf8")));
  assert.ok(foreground.length >= 3, "foreground service scan looks empty");
  for (const file of foreground) {
    const source = readFileSync(file, "utf8");
    const label = relative(repoRoot, file).split(sep).join("/");
    const hasExitAction = /\.addAction\s*\([\s\S]{0,600}?(exit|stop)/i.test(source)
      || /addOperitActions\s*\(/.test(source);
    if (hasExitAction) continue;
    assert.ok(foregroundExitExceptions.has(label),
      label + " starts a foreground service whose notification has no Exit or Stop action");
    assert.ok(/stopSelf\s*\(/.test(source),
      label + " is excepted from the Exit action gate but no longer stops itself");
  }
  for (const label of foregroundExitExceptions.keys()) {
    assert.ok(existsSync(join(repoRoot, label)),
      "stale foreground Exit exception, file is gone: " + label);
  }
});

// A shipped package whose manifest main or subpackage entry has no source
// counterpart packs into a toolpkg that fails to load, and nothing else
// checks it: dist is gitignored and built at pack time, so the entry path
// itself never exists in a fresh checkout. Accept the TypeScript source
// the entry compiles from, or a package build script that names the entry
// as its output (memory_base generates dist/tools.js that way). Resource
// keys are looked up by key at runtime, so a repeated key silently shadows
// the first resource.
test("shipped manifest entries have sources and resource keys are unique", () => {
  let entries = 0;
  for (const scope of ["buildin", "external"]) {
    for (const dir of packageDirsIn(join(packagesDir, scope))) {
      const manifest = readJson(join(dir, "manifest.json"));
      const declared = [
        ...(manifest.main ? [manifest.main] : []),
        ...(manifest.subpackages ?? []).map(sub => sub.entry).filter(Boolean),
      ];
      const scriptsDir = join(dir, "scripts");
      const buildScripts = existsSync(scriptsDir)
        ? readdirSync(scriptsDir)
            .filter(name => /\.(mjs|js|py)$/.test(name))
            .map(name => readFileSync(join(scriptsDir, name), "utf8"))
            .join("\n")
        : "";
      for (const entry of declared) {
        entries++;
        const candidates = entry.startsWith("dist/")
          ? ["src/" + entry.slice(5),
             "src/" + entry.slice(5).replace(/\.js$/, ".ts"),
             "src/" + entry.slice(5).replace(/\.js$/, ".tsx")]
          : [entry];
        assert.ok(
          candidates.some(candidate => existsSync(join(dir, candidate)))
            || buildScripts.includes(entry),
          relative(repoRoot, dir).split(sep).join("/")
            + " manifest entry " + entry + " has no source counterpart",
        );
      }
      const resourceKeys = (manifest.resources ?? []).map(resource => resource.key);
      assert.deepEqual(duplicates(resourceKeys), [],
        relative(repoRoot, dir).split(sep).join("/") + " repeats a resource key");
    }
  }
  assert.ok(entries > 40, "manifest entry scan looks empty");
});

// Dependency packages copy the provider's public client into
// src/dependencies/<package>/api.ts so they stay self-contained. The copy
// drifted once already (voice_call missed two character_cards methods),
// and only that package's own test noticed. Check every copy here, where
// CI always runs, instead of relying on each consumer remembering a test.
test("copied dependency clients match their provider api", () => {
  let copies = 0;
  for (const { dir } of allPackageDirs()) {
    const dependencies = join(dir, "src", "dependencies");
    if (!existsSync(dependencies)) continue;
    for (const name of readdirSync(dependencies)) {
      const copy = join(dependencies, name, "api.ts");
      if (!existsSync(copy)) continue;
      const provider = ["buildin", "external"]
        .map(scope => join(packagesDir, scope, name, "src", "api.ts"))
        .find(candidate => existsSync(candidate));
      assert.ok(provider,
        relative(repoRoot, copy).split(sep).join("/")
        + " copies a provider with no api.ts: " + name);
      copies++;
      assert.equal(
        readFileSync(copy, "utf8"), readFileSync(provider, "utf8"),
        relative(repoRoot, copy).split(sep).join("/")
        + " drifted from " + relative(repoRoot, provider).split(sep).join("/")
        + ", re-copy it",
      );
    }
  }
  assert.ok(copies > 0, "dependency client scan looks empty");
});

// Settings redundancy gate (Dec 13, 2026): one canonical screen per
// setting. Function model assignment and speech providers live inside
// Models and AI; a standalone Settings entry for either, a second route
// to the same panel, a category listed twice, or a search control title
// declared twice all fail here. Tool ids, subpackage ids, and preference
// declarations are covered by the gates above.
test("settings routes, panels, and search controls are not duplicated", () => {
  const settingsDir = join(repoRoot,
    "apps/flutter/app/lib/ui/features/settings");
  const models = readFileSync(
    join(settingsDir, "models/SettingsModels.dart"), "utf8");
  const detail = readFileSync(
    join(settingsDir, "components/SettingsDetailView.dart"), "utf8");

  assert.ok(!existsSync(join(settingsDir, "model/FunctionalConfigPanel.dart")),
    "standalone Function model assignment panel is back; it lives inside Models and AI");
  for (const removed of ["functionalConfig", "SettingsCategory.tts"]) {
    assert.ok(!models.includes(removed) && !detail.includes(removed),
      "duplicate settings entry is back: " + removed);
  }

  const groups = models.split("settingsListGroups")[1]
    .split("searchSettingsCategories")[0];
  const listed = [...groups.matchAll(/SettingsCategory\.(\w+)/g)]
    .map(match => match[1]);
  assert.ok(listed.length > 15, "settings list scan looks empty");
  assert.deepEqual(duplicates(listed), [],
    "settings category listed twice");

  const panels = [...detail.matchAll(
    /SettingsCategory\.(\w+) =>\s*(?:const )?(\w+)\(/g)];
  assert.ok(panels.length > 15, "settings detail scan looks empty");
  assert.deepEqual(duplicates(panels.map(match => match[1])), [],
    "settings category routed twice");
  assert.deepEqual(duplicates(panels.map(match => match[2])), [],
    "two settings categories open the same panel");

  const index = models.split("settingsListGroups")[0];
  const controls = [...index.matchAll(/^\s*'([^']+)',$/gm)]
    .map(match => match[1].toLowerCase());
  assert.ok(controls.length > 50, "settings search index scan looks empty");
  assert.deepEqual(duplicates(controls), [],
    "settings search control declared twice");
  assert.equal(
    controls.filter(control => control === "function model assignment").length,
    1, "search must find function model assignment exactly once");

  // The canonical screen keeps every assignment action the standalone
  // panel had, on the same stored bindings.
  const canonical = readFileSync(
    join(settingsDir, "model/ModelSettingsPanel.dart"), "utf8");
  for (const action of ["setModelForFunction", "setFunctionFollowChat",
      "setAllFunctionsFollowChat", "testFunctionModelConnection",
      "resetFunctionConfig", "resetAllFunctionConfigs"]) {
    assert.ok(canonical.includes(action),
      "Models and AI lost function assignment action: " + action);
  }
});

// Gate the gates: the Dec 12 errors each had a test that existed but was not
// wired into CI, or no test at all. Fail if a later edit drops one of these
// steps from the workflow instead of silently losing the coverage.
test("CI workflow still runs every prevention gate", () => {
  const workflow = readFileSync(
    join(repoRoot, ".github/workflows/android-english-build.yml"), "utf8");
  const required = [
    "tests/builtin-declarations.test.mjs",
    "test/browser_chrome_test.dart",
    "test/startup_conversation_test.dart",
    "test/functional_config_panel_test.dart",
    "test/subpackages_overview_test.dart",
    "cargo test -p operit-store",
    "copied_memory_database_relocates_to_memory_base_space",
    "routed_reference_target_move_combines_old_and_current_declarations",
    // Suites that drifted silently while unwired (Dec 12, 2026 reliability
    // wave): English labels renamed under change_review and workflow
    // template tests, WebView controller fakes left on the old void
    // contract, the voice_call copied client, and goal re-arm had no test.
    "Change Review workspace node tests",
    "Workflow template node tests",
    "Goal re-arm node tests",
    "Music Studio theme node tests",
    "OpenUI plugin node tests",
    "Project Maintenance web host node tests",
    "Voice Call identity node tests",
    "cargo test -p operit-plugin-sdk --lib",
  ];
  for (const needle of required) {
    assert.ok(workflow.includes(needle),
      "android-english-build.yml no longer runs prevention gate: " + needle);
  }
});
