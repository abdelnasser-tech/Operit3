// English-only gate (Dec 13, 2026): the AI Error Reason dialog shipped a
// Chinese warning body because the Rust empty-response warning was
// hardcoded Chinese and no check scanned user-visible strings for CJK.
// This gate scans every surface that can reach the user: Flutter UI,
// dialogs, toasts, settings, market and plugin UI, notifications,
// accessibility labels, Android resources, provider error, retry and
// empty-response paths, injected assistant and status text, copy and
// export text, saved-chat rendering, Rust prompts that surface in chat,
// plan_mode, goal_mode, the functional prompt fallback, built-in and
// external plugin copy, host error strings, and workspace templates.
// It fails on any CJK outside the explicit allowlist below.
//
// Not scanned, by design:
// - zh locale resources (app_zh.arb, app_localizations_zh.dart, zh-CN
//   tables): locale data, never selected in the English-only build.
// - test fixtures and Rust #[cfg(test)] modules: test data, not UI copy.
// - OCR and font tables (paths matching ocr/font-table rules below):
//   glyph and recognition data, not copy.
// Browser, Visible Browser, chat export, Discord/WhatsApp import,
// and windows_control were once excluded as parallel-owned. They are
// clean and scanned now, so Chinese copy cannot regress there.
// - comment-only lines and zh locale table entries paired with English:
//   not copy that can surface. Resolvers that pick between locale tables
//   are pinned to English by the guard test below.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

// Explicit allowlist. Every entry must match at least one scanned line,
// so a stale entry fails instead of silently widening the gate.
const ALLOWLIST = [
  {
    file: "apps/flutter/app/lib/ui/features/chat/components/part/CustomXmlRenderer.dart",
    pattern: /警告：/,
    reason: "legacy persisted warning bodies, mapped to English at render time",
  },
  {
    file: "apps/flutter/app/lib/core/web_visit/RuntimeWebVisitSession.dart",
    pattern: /人机验证/,
    reason: "captcha page detection string, never displayed",
  },
  {
    file: "plugins/packages/buildin/character_cards/src/lang.ts",
    pattern: /cardDescription|value ===/,
    reason: "legacy shipped Chinese card caption, mapped to English at display time",
  },
  {
    file: "apps/flutter/app/lib/ui/features/settings/about/AboutOperitScreen.dart",
    pattern: /_qqChannelId/,
    reason: "QQ channel identifier copied verbatim, not UI copy",
  },
  {
    file: "core/crates/provider/services/src/chat/config/SystemPromptConfig.rs",
    pattern: /./,
    reason: "Chinese prompt table, never selected: getSystemPrompt forces English",
  },
  {
    file: "core/crates/provider/services/src/chat/config/SystemToolPrompts.rs",
    pattern: /./,
    reason: "Chinese tool catalog, never selected: getSystemPrompt forces English",
  },
  {
    file: "core/crates/provider/services/src/chat/config/SystemToolPromptsInternal.rs",
    pattern: /./,
    reason: "Chinese tool catalog, never selected: getSystemPrompt forces English",
  },
  {
    file: "core/crates/foundation/model/src/ModelCatalog.rs",
    pattern: /\|/,
    reason: "zh column of the provider catalog table; picker resolves English",
  },
  {
    file: "core/crates/foundation/model/collects/TtsCatalog.rs",
    pattern: /MIMO_TTS/,
    reason: "provider voice ids required by the MiMo API; display names are English",
  },
  {
    file: "plugins/packages/buildin/worldbook/src/i18n/service.ts",
    pattern: /./,
    reason: "zh worldbook service table; resolver forces English",
  },
  {
    file: "plugins/packages/buildin/worldbook/src/i18n/snippets.ts",
    pattern: /./,
    reason: "zh worldbook snippet table; resolver forces English",
  },
  {
    file: "plugins/packages/external/message_insert/src/shared.ts",
    pattern: /./,
    reason: "zh extra-info table and dead zh branches; normalizeLocale forces English",
  },
  {
    file: "plugins/packages/external/baidu_map.ts",
    pattern: /./,
    reason: "Chinese city name lookup keys and comments for the Baidu Map API",
  },
  {
    file: "plugins/packages/external/12306.ts",
    pattern: /./,
    reason: "Chinese station data and API response matching for 12306",
  },
  {
    file: "plugins/packages/external/google_search.ts",
    pattern: /人机身份验证/,
    reason: "captcha page detection string, never displayed",
  },
  {
    file: "plugins/packages/external/douyin_download.ts",
    pattern: /testUrl/,
    reason: "sample Douyin share text used to exercise link parsing",
  },
  {
    file: "plugins/packages/external/project_maintenance/src/app-recovery.ts",
    pattern: /test\(value\)/,
    reason: "Chinese user-message detection regexes, never displayed",
  },
  {
    file: "plugins/packages/external/project_maintenance/src/capture.ts",
    pattern: /test\(value\)|test\(text\.trim\(\)\)|matchAll|some\(text/,
    reason: "Chinese user-message detection regexes, never displayed",
  },
  {
    file: "plugins/packages/external/wechat/src/api.ts",
    pattern: /微信用户/,
    reason: "inbound WeChat marker stripping regex, never displayed",
  },
  {
    file: "plugins/packages/external/zhipu_search.ts",
    pattern: /"author":/,
    reason: "plugin author name in metadata",
  },
  {
    file: "plugins/packages/external/deepseek_dafeiyu/resources/source/provenance.json",
    pattern: /"path":/,
    reason: "upstream asset file paths in provenance data",
  },
  {
    file: "apps/flutter/app/assets/operit/plugins/external/12306.js",
    pattern: /./,
    reason: "bundled copy of 12306.ts: Chinese station data and API response matching",
  },
  {
    file: "apps/flutter/app/assets/operit/plugins/external/baidu_map.js",
    pattern: /./,
    reason: "bundled copy of baidu_map.ts: Chinese city name lookup keys for the Baidu Map API",
  },
  {
    file: "apps/flutter/app/assets/operit/plugins/external/douyin_download.js",
    pattern: /testUrl/,
    reason: "bundled copy: sample Douyin share text used to exercise link parsing",
  },
  {
    file: "apps/flutter/app/assets/operit/plugins/external/google_search.js",
    pattern: /人机身份验证/,
    reason: "bundled copy: captcha page detection string, never displayed",
  },
  {
    file: "apps/flutter/app/assets/operit/plugins/external/zhipu_search.js",
    pattern: /"author":/,
    reason: "bundled copy: plugin author name in metadata",
  },
];

const GENERATED_ASSETS = "core/crates/runtime/application/assets/";
const SCAN_ROOTS = [
  "apps/flutter/app/lib",
  "apps/flutter/app/android/app/src/main",
  "apps/flutter/packages",
  // Bundled plugin assets ship in the APK exactly as written here.
  "apps/flutter/app/assets/operit/plugins",
  "core/crates",
  "plugins/packages/buildin",
  "plugins/packages/external",
  "hosts/android",
  "hosts/common",
];

const SCAN_EXTENSIONS = new Set([".dart", ".arb", ".rs", ".ts", ".js", ".json", ".kt", ".java", ".xml", ".html", ".md", ".py", ".go", ".properties", ".txt"]);

function isExcluded(relPath) {
  const p = relPath.split(sep).join("/");
  if (p.startsWith(GENERATED_ASSETS)) return true;
  if (p.includes("/l10n/app_zh.arb")) return true;
  if (p.includes("app_localizations_zh")) return true;
  if (/(^|\/)(zh|zh-CN|zh_CN)(\/|\.|_)/.test(p)) return true;
  if (p.includes("/test/") || p.includes("/tests/") || p.includes("/fixtures/")) return true;
  if (/(^|\/)[A-Za-z]+Tests\//.test(p)) return true;
  if (/(Tests|Test|_tests|_test)\.(rs|dart|ts|js)$/.test(p)) return true;
  if (/\.tests\.(rs|dart|ts|js)$/.test(p) || p.endsWith("/tests.rs")) return true;
  if (p.includes("/examples/")) return true;
  if (/ocr|font[-_]?table|glyph[-_]?table/i.test(p)) return true;
  if (p.includes("/node_modules/") || p.includes("/dist/") || p.includes("/tests-dist/")) return true;
  if (p.includes("/target/") || p.includes("/build/") || p.includes("/temp/")) return true;
  // READMEs are documentation, except workspace template READMEs, which
  // are copied into user workspaces.
  if (p.endsWith(".md") && !p.includes("workspace_templates")) return true;
  if (p.endsWith("README-zh.md")) return true;
  return false;
}

function collectFiles(root) {
  const abs = join(repoRoot, root);
  if (!existsSync(abs)) return [];
  if (statSync(abs).isFile()) return [abs];
  const out = [];
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    if (["node_modules", "target", "dist", "tests-dist", "build", "temp"].includes(entry.name)) continue;
    const child = join(abs, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(relative(repoRoot, child)));
    else if ([...SCAN_EXTENSIONS].some(ext => entry.name.endsWith(ext))) out.push(child);
  }
  return out;
}

// Returns the set of 1-based line numbers inside Rust #[cfg(test)] modules,
// so CJK test data does not need allowlist entries. Strings, raw strings,
// and comments are stripped before brace counting.
function rustTestLines(text) {
  const lines = text.split("\n");
  const testLines = new Set();
  let depth = 0;
  let pendingTestMod = false;
  let testDepth = null;
  let inBlockComment = false;
  let rawStringHashes = null;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (testDepth !== null) testLines.add(i + 1);
    if (/#\[cfg\((all\()?test\b/.test(raw)) pendingTestMod = true;
    let line = "";
    for (let j = 0; j < raw.length; j++) {
      const rest = raw.slice(j);
      if (rawStringHashes !== null) {
        const end = '"' + "#".repeat(rawStringHashes);
        if (rest.startsWith(end)) {
          j += end.length - 1;
          rawStringHashes = null;
        }
        continue;
      }
      if (inBlockComment) {
        if (rest.startsWith("*/")) {
          inBlockComment = false;
          j += 1;
        }
        continue;
      }
      if (rest.startsWith("//")) break;
      if (rest.startsWith("/*")) {
        inBlockComment = true;
        j += 1;
        continue;
      }
      const rawStart = rest.match(/^r(#+)"/);
      if (rawStart) {
        rawStringHashes = rawStart[1].length;
        j += rawStart[0].length - 1;
        continue;
      }
      if (raw[j] === '"') {
        j += 1;
        while (j < raw.length && raw[j] !== '"') {
          if (raw[j] === "\\") j += 1;
          j += 1;
        }
        continue;
      }
      line += raw[j];
    }
    if (pendingTestMod && /\bmod\s+\w+\s*\{/.test(line)) {
      testDepth = depth;
      testLines.add(i + 1);
      pendingTestMod = false;
    }
    for (const ch of line) {
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
    }
    if (testDepth !== null && depth <= testDepth) testDepth = null;
  }
  return testLines;
}

test("user-visible strings carry no CJK outside the explicit allowlist", () => {
  const files = SCAN_ROOTS.flatMap(collectFiles)
    .map(abs => relative(repoRoot, abs))
    .filter(rel => !isExcluded(rel))
    .sort();
  assert.ok(files.length > 1000, `scan looks empty: ${files.length} files`);

  const usedAllowlist = new Set();
  const violations = [];
  for (const rel of files) {
    const text = readFileSync(join(repoRoot, rel), "utf8");
    const testLines = rel.endsWith(".rs") ? rustTestLines(text) : new Set();
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (!CJK.test(lines[i]) || testLines.has(i + 1)) continue;
      const trimmed = lines[i].trim();
      // Comment-only lines are not user-visible copy.
      if (/^(\/\/|\/\*|\*|#)/.test(trimmed)) continue;
      // zh locale entries paired with English in the same table.
      if (/("zh"|\bzh)\s*:/.test(lines[i])) continue;
      if (/\("zh"\.to_string\(\)/.test(lines[i])) continue;
      const relPosix = rel.split(sep).join("/");
      const entryIndex = ALLOWLIST.findIndex(
        entry => entry.file === relPosix && entry.pattern.test(lines[i]),
      );
      if (entryIndex >= 0) {
        usedAllowlist.add(entryIndex);
      } else {
        violations.push(`${relPosix}:${i + 1}: ${lines[i].trim().slice(0, 160)}`);
      }
    }
  }
  assert.deepEqual(
    violations,
    [],
    "CJK in user-visible strings. Translate it, or add an explicit " +
      "allowlist entry with a reason in english-only-ui.test.mjs:\n" +
      violations.join("\n"),
  );
  const stale = ALLOWLIST.filter((entry, index) => !usedAllowlist.has(index) && existsSync(join(repoRoot, entry.file)));
  assert.deepEqual(
    stale.map(entry => entry.file),
    [],
    "stale allowlist entries no longer match any scanned line; remove them",
  );
});

test("the Chinese prompt catalog cannot be selected", () => {
  const config = readFileSync(
    join(repoRoot, "core/crates/provider/services/src/chat/config/SystemPromptConfig.rs"),
    "utf8",
  );
  assert.match(config, /options\.use_english = true;/);
  assert.match(config, /options\.base\.use_english = true;/);
  const functional = readFileSync(
    join(repoRoot, "core/crates/provider/services/src/chat/config/FunctionalPrompts.rs"),
    "utf8",
  );
  assert.ok(!CJK.test(functional), "functional prompts must stay English only");
  const markup = readFileSync(
    join(repoRoot, "core/crates/tool/services/src/ConversationMarkupManager.rs"),
    "utf8",
  );
  const warnings = markup.split("#[cfg(test)]")[0];
  assert.ok(!CJK.test(warnings), "enhanced warnings must stay English only");
  assert.match(warnings, /ENHANCED_EMPTY_RESPONSE_WARNING: &str = "Warning: this round returned empty content/);
  const read = rel => readFileSync(join(repoRoot, rel), "utf8");
  // Locale resolvers that pick between zh and en tables stay English.
  assert.match(
    read("plugins/packages/external/message_insert/src/shared.ts"),
    /function normalizeLocale\(_locale\?: string\): string \{[^}]*return "en-US";/,
  );
  assert.match(
    read("plugins/packages/buildin/worldbook/src/i18n/index.ts"),
    /return "en-US";/,
  );
  assert.ok(
    !read("plugins/packages/external/ai_chat_presentation/src/main.ts").includes("startsWith(\"zh\")"),
    "AI segmented chat toggle must not select Chinese copy",
  );
  assert.match(
    read("apps/flutter/app/lib/ui/features/settings/model/ProviderTypePicker.dart"),
    /displayNames\['en'\]/,
  );
  assert.match(
    read("core/crates/plugin/sdk/src/package.rs"),
    /values\s*\.get\("en"\)/,
  );
  for (const rel of [
    "apps/flutter/app/lib/ui/main/screens/OperitMainScreen.dart",
    "apps/flutter/app/lib/ui/features/chat/components/MessageContextMenu.dart",
    "apps/flutter/app/lib/ui/common/contributions/EmbeddedContributionDialog.dart",
    "apps/flutter/app/lib/ui/features/chat/components/workspace/WorkspacePanel.dart",
  ]) {
    assert.ok(
      !read(rel).includes("languageCode == 'en'"),
      `${rel} must not send French locales to Chinese plugin text`,
    );
  }
});
