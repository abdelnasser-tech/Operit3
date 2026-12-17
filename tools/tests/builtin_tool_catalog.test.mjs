import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const configRoot = new URL('../../core/crates/provider/services/src/chat/config/', import.meta.url);
const publicPrompts = readFileSync(new URL('SystemToolPrompts.rs', configRoot), 'utf8');
const internalPrompts = readFileSync(new URL('SystemToolPromptsInternal.rs', configRoot), 'utf8');

/** Extracts a top-level Rust prompt declaration up to the next function. */
function declaration(source, name) {
  const start = source.indexOf(`\nfn ${name}(`);
  assert.notEqual(start, -1, `Missing prompt declaration: ${name}`);
  const end = source.indexOf('\nfn ', start + 1);
  return source.slice(start, end === -1 ? source.length : end);
}

/** Reads the literal tool names from a prompt category declaration. */
function toolNames(source) {
  return Array.from(source.matchAll(/\btool\(\s*"([a-z0-9_]+)"/g), match => match[1]);
}

for (const [language, suffix] of [['En', 'en'], ['Cn', 'cn']]) {
  /** Keeps pagination in the model read schema and the legacy part API internal. */
  test(`${language} read_file exposes path, pagination and media intent only`, () => {
    const files = declaration(publicPrompts, `file_system_tools_${suffix}`);
    const read = files.match(/tool\("read_file",[\s\S]*?\n\s*\]\)/)?.[0];
    assert.ok(read);
    assert.deepEqual(Array.from(read.matchAll(/param\("([a-z_]+)"/g), match => match[1]), ['path', 'offset', 'limit', 'intent', 'direct_image', 'direct_audio', 'direct_video']);
    assert.ok(!toolNames(files).includes('read_file_part'));
    const internal = toolNames(declaration(internalPrompts, `internalToolCategories${language}Source`));
    assert.ok(internal.includes('read_file_part'));
  });

  /** Requires public and internal sources to form one unambiguous catalog. */
  test(`${language} builtin catalog declares each tool exactly once`, () => {
    const publicNames = ['basic_tools', 'file_system_tools', 'http_tools']
      .flatMap(name => toolNames(declaration(publicPrompts, `${name}_${suffix}`)));
    const internalNames = toolNames(declaration(internalPrompts, `internalToolCategories${language}Source`));
    const names = [...publicNames, ...internalNames];
    assert.ok(publicNames.length > 0);
    assert.ok(internalNames.length > 0);
    const seen = new Set();
    for (const name of names) {
      assert.ok(!seen.has(name), `Duplicate builtin tool catalog entry: ${name}`);
      seen.add(name);
    }
  });

  /** Keeps text writing AI-visible with its existing optional append contract. */
  test(`${language} write_file has one public schema including append`, () => {
    const files = declaration(publicPrompts, `file_system_tools_${suffix}`);
    const write = files.match(/\btool\("write_file",[^\n]+/);
    assert.ok(write, 'write_file must remain AI-visible');
    assert.match(write[0], /param\("path", "string", [^,]+, true, None\)/);
    assert.match(write[0], /param\("content", "string", [^,]+, true, None\)/);
    assert.match(write[0], /param\("append", "boolean", [^,]+, false, Some\("false"\)\)/);
    const internalNames = toolNames(declaration(internalPrompts, `internalToolCategories${language}Source`));
    assert.ok(!internalNames.includes('write_file'));
    assert.ok(internalNames.includes('write_file_binary'));
  });
}

/** Reads one repo file relative to the repository root. */
function repoFile(path) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

const browserTools = [
  'browser_navigate_forward',
  'browser_reload',
  'browser_stop',
  'browser_scroll',
  'browser_status',
  'browser_extract',
  'browser_downloads',
  'browser_desktop_mode',
  'browser_set_user_agent',
];
const showerTools = ['shower_status', 'shower_launch', 'shower_close', 'shower_control'];

/** Browser page controls must be wired through catalog, registration,
 * SDK types and both browser hosts, not only implemented in one host. */
test('browser forward reload stop scroll status extract downloads desktop mode user agent are catalog wired', () => {
  const toolTypes = repoFile('core/crates/plugin/sdk/src/js_sdk/tool_types.rs');
  const registration = repoFile('core/crates/tool/services/src/tools/ToolRegistration.rs');
  const bindings = repoFile('core/crates/plugin/sdk/src/js_sdk/runtime_bindings.rs');
  const flutterHost = repoFile('apps/flutter/app/lib/core/host/browser/RuntimeBrowserOwnerHost.dart');
  const chromiumHost = repoFile('hosts/common/chromium_browser.rs');
  for (const suffix of ['En', 'Cn']) {
    const internal = toolNames(declaration(internalPrompts, `internalToolCategories${suffix}Source`));
    for (const name of browserTools) {
      assert.ok(internal.includes(name), `${suffix} catalog missing ${name}`);
    }
  }
  for (const name of browserTools) {
    assert.ok(toolTypes.includes(`pub ${name}: String`), `tool_types missing ${name}`);
    assert.ok(flutterHost.includes(`case '${name}':`), `Flutter host missing ${name}`);
    assert.ok(chromiumHost.includes(`"${name}" =>`), `Chromium host missing ${name}`);
  }
  for (const variant of [
    'BrowserNavigateForward', 'BrowserReload', 'BrowserStop', 'BrowserScroll',
    'BrowserStatus', 'BrowserExtract', 'BrowserDownloads',
    'BrowserDesktopMode', 'BrowserSetUserAgent',
  ]) {
    assert.ok(registration.includes(`BuiltinToolName::${variant}`), `registration missing ${variant}`);
    assert.ok(bindings.includes(`BuiltinToolName::${variant}`), `SDK binding missing ${variant}`);
  }
});

/** Shower tools must reach the Android virtual display service through
 * the host contract, and unsupported hosts must say so honestly. */
test('shower virtual display tools are wired to the Android service', () => {
  const toolTypes = repoFile('core/crates/plugin/sdk/src/js_sdk/tool_types.rs');
  const registration = repoFile('core/crates/tool/services/src/tools/ToolRegistration.rs');
  const contract = repoFile('core/crates/foundation/host-contract/src/UiAutomation.rs');
  const androidService = repoFile(
    'apps/flutter/app/android/app/src/main/kotlin/app/operit/ShowerVirtualDisplayService.kt',
  );
  const androidAutomation = repoFile(
    'apps/flutter/app/android/app/src/main/kotlin/app/operit/AndroidUiAutomation.kt',
  );
  const plugin = repoFile('plugins/packages/buildin/automatic_ui_base/src/tools.ts');
  for (const suffix of ['En', 'Cn']) {
    const internal = toolNames(declaration(internalPrompts, `internalToolCategories${suffix}Source`));
    for (const name of showerTools) {
      assert.ok(internal.includes(name), `${suffix} catalog missing ${name}`);
    }
  }
  for (const name of showerTools) {
    assert.ok(toolTypes.includes(`pub ${name}: JsonResultData`), `tool_types missing ${name}`);
    assert.ok(androidService.includes(`"${name}"`), `Android service missing ${name}`);
    assert.ok(plugin.includes(`"name": "${name}"`), `plugin metadata missing ${name}`);
    assert.ok(plugin.includes(`exports.${name}`), `plugin export missing ${name}`);
  }
  for (const variant of ['ShowerStatus', 'ShowerLaunch', 'ShowerClose', 'ShowerControl']) {
    assert.ok(registration.includes(`BuiltinToolName::${variant}`), `registration missing ${variant}`);
  }
  assert.ok(contract.includes('This host does not provide Shower virtual displays'));
  assert.ok(androidAutomation.includes('ShowerVirtualDisplayService'));
  const controlPlane = repoFile(
    'apps/flutter/app/android/app/src/main/kotlin/app/operit/ShowerControlPlane.kt',
  );
  for (const marker of ['look_only', 'one_time_code', 'observation', 'takeover',
      'handoff', 'audit']) {
    assert.ok(controlPlane.toLowerCase().includes(marker),
      `control plane missing ${marker}`);
  }
  assert.ok(androidAutomation.includes('never sent to the main screen') ||
    androidAutomation.includes('not sent to the main screen'),
    'never-fall-back guarantee missing from automation gate');
  assert.ok(androidService.includes('.createVirtualDisplay(') === false,
    'Shower service must reuse the UI server virtual display, not create its own');
});

/** DragonBones and glTF avatars render through the Dart software
 * renderer; the poster-only path must not come back. */
test('avatar model renderer is wired into ChatAvatarImage', () => {
  const renderer = repoFile('apps/flutter/app/lib/ui/common/AvatarModelRenderer.dart');
  const chatAvatar = repoFile('apps/flutter/app/lib/ui/common/ChatAvatarImage.dart');
  const avatarRenderer = repoFile('apps/flutter/app/lib/ui/common/AvatarRenderer.dart');
  assert.ok(renderer.includes('class GltfAvatarModel'));
  assert.ok(renderer.includes('class DragonBonesAvatarModel'));
  assert.ok(renderer.includes('class AvatarModelView'));
  assert.ok(chatAvatar.includes('AvatarModelView('));
  assert.ok(chatAvatar.includes('GltfAvatarModel.parse'));
  assert.ok(chatAvatar.includes('DragonBonesAvatarModel.parse'));
  assert.ok(avatarRenderer.includes('kind != ChatAvatarKind.unknown'));
});

/** Coding Suite, Characters, Memory Base, Workflow, UI Automation, and
 * Office documents stay enabled by default. They are independent packages
 * with no proven conflict, and an explicit user disable is stored
 * separately from the manifest default. */
test('independent builtin packages are enabled by default', () => {
  for (const name of [
    'coding_suite', 'character_cards', 'memory_base', 'workflow',
    'automatic_ui_base', 'docs_editor',
  ]) {
    const manifest = JSON.parse(repoFile(`plugins/packages/buildin/${name}/manifest.json`));
    assert.equal(manifest.enabled_by_default, true, `${name} enabled_by_default`);
    for (const subpackage of manifest.subpackages ?? []) {
      assert.notEqual(subpackage.enabled_by_default, false,
        `${name} subpackage ${subpackage.id} enabled_by_default`);
    }
  }
});
