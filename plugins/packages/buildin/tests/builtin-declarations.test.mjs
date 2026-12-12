// Regression audit for duplicate or conflicting built-in declarations.
// The Memory Base split shipped a preference declaration whose reference
// target moved without a layout route, so character_cards failed to open on
// every chat. Duplicate tool catalog entries and duplicate subpackage ids
// break initialization the same way, so all three are checked together here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const buildinDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(buildinDir, "..", "..", "..");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function packageDirs() {
  return readdirSync(buildinDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(buildinDir, entry.name, "manifest.json")))
    .map(entry => entry.name)
    .sort();
}

function duplicates(values) {
  const seen = new Set(), dup = new Set();
  for (const value of values) {
    if (seen.has(value)) dup.add(value);
    seen.add(value);
  }
  return [...dup];
}

test("built-in toolpkg ids and subpackage ids are unique", () => {
  const toolpkgIds = [], subpackageIds = [];
  for (const dir of packageDirs()) {
    const manifest = readJson(join(buildinDir, dir, "manifest.json"));
    assert.ok(manifest.toolpkg_id, dir + " manifest has no toolpkg_id");
    toolpkgIds.push(manifest.toolpkg_id);
    const ownSubs = (manifest.subpackages ?? []).map(sub => sub.id);
    assert.deepEqual(duplicates(ownSubs), [], dir + " declares a subpackage id twice");
    subpackageIds.push(...ownSubs);
  }
  assert.deepEqual(duplicates(toolpkgIds), [], "duplicate built-in toolpkg ids");
  assert.deepEqual(duplicates(subpackageIds), [], "duplicate built-in subpackage ids");
});

// Native preference owners declared in PreferenceSpaceMerge.rs. A plugin
// declaration may reference these plus preference files another built-in
// package declares in its own merge.json.
const nativePreferenceTargets = new Set([
  "runtime/config/preferences/model_configs.preferences.json",
  "runtime/config/preferences/tts_configs.preferences.json",
  "runtime/config/preferences/stt_configs.preferences.json",
  "runtime/config/preferences/user_preferences.preferences.json",
  "runtime/config/preferences/functional_configs.preferences.json",
]);

function mergeDeclarations() {
  // Map of preference file path to the descriptor declaring it.
  const declared = new Map();
  for (const dir of packageDirs()) {
    const manifest = readJson(join(buildinDir, dir, "manifest.json"));
    const mergePath = join(buildinDir, dir, "src", "storage", "merge.json");
    if (!existsSync(mergePath)) continue;
    for (const [name, descriptor] of Object.entries(readJson(mergePath))) {
      const path = "runtime/plugin_data/space/" + manifest.toolpkg_id + "/" + name + ".preferences.json";
      assert.ok(!declared.has(path), "two built-in packages declare " + path);
      declared.set(path, { dir, name, descriptor });
    }
  }
  return declared;
}

test("built-in preference declarations have no duplicate or dangling references", () => {
  const declared = mergeDeclarations();
  assert.ok(declared.size > 0, "no built-in preference declarations found");
  for (const [path, { descriptor }] of declared) {
    const selectors = descriptor.references.map(reference =>
      JSON.stringify(reference.key) + " " + JSON.stringify(reference.path));
    assert.deepEqual(duplicates(selectors), [], path + " declares the same reference twice");
    for (const reference of descriptor.references) {
      assert.ok(
        nativePreferenceTargets.has(reference.target) || declared.has(reference.target),
        path + " references undeclared preference file " + reference.target,
      );
    }
  }
});

test("built-in database merge declarations reference declared preference files", () => {
  const declared = mergeDeclarations();
  for (const dir of packageDirs()) {
    const mergePath = join(buildinDir, dir, "src", "storage", "memory-merge.json");
    if (!existsSync(mergePath)) continue;
    const descriptor = readJson(mergePath);
    const targets = [];
    for (const entity of descriptor.entities) {
      for (const reference of [...(entity.keyReferences ?? []), ...(entity.references ?? [])]) {
        if (reference.target?.kind === "preference") targets.push(reference.target.path);
      }
    }
    for (const target of targets) {
      assert.ok(
        nativePreferenceTargets.has(target) || declared.has(target),
        dir + " database merge references undeclared preference file " + target,
      );
    }
  }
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
