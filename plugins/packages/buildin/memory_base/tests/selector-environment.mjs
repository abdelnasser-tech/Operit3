import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFile, stat } from "node:fs/promises";
import { createDiskHarness } from "./disk-files.mjs";
import { fixture } from "./fixtures.mjs";
import { openPlugin } from "./plugin-entry-harness.mjs";
import { plain } from "./runtime.mjs";
import { createNativeChatHost } from "./native-chat-host.mjs";

/** Opens real plugin files and registrations with an explicitly controlled generic chat host; memory has no character bindings or directory sources. */
export async function selectorEnvironment(t, configurationSettings = {}, runtimeGlobals = {}, composeModules = undefined) {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), readonly = fixture().snapshot, records = new Map([["selector-chat", { extension: null }]]);
  const native = createNativeChatHost(records), { calls } = native, directoryCalls = [];
  const chat = {
    ...native.chat,
    /** Exposes real host summaries for the memory screens that list chats. */
    async listAll() {
      native.observe("listAll");
      const chats = [...records].map(([id, record]) => ({
        id, title: id, messageCount: 0, createdAt: "2026-10-08T12:00:00Z",
        updatedAt: "2026-10-08T12:00:00Z", isCurrent: id === "selector-chat",
        inputTokens: 0, outputTokens: 0, ...record.summary,
      }));
      return { totalCount: chats.length, currentChatId: "selector-chat", chats };
    },
  };
  const tools = { Files: disk.files, Storage: disk.storage, Chat: chat, Theme: {
    ...configurationSettings.Theme
  } };
  const plugin = openPlugin({ ...disk, composeModules, globals: { ...disk.globals, ...runtimeGlobals, Tools: tools, ToolPkg: { ...disk.globals.ToolPkg,
    /** Resolves and verifies one actually declared plugin resource on disk, never a fabricated capability. */
    async readResource(key, name) {
      assert.ok(["character_memory_html"].includes(key));
      const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
      const found = manifest.resources.filter(
        /** Requires an exact registered resource key instead of guessing a directory or source. */
        resource => resource.key === key,
      );
      assert.equal(found.length, 1); assert.equal(found[0].path.split("/").pop(), name);
      const file = fileURLToPath(new URL("../" + found[0].path, import.meta.url)); assert.ok((await stat(file)).size > 0); return file;
    },
  } } });
  assert.equal(disk.calls.length, 0); assert.deepEqual(calls, []); assert.deepEqual(directoryCalls, []);
  return {
    ...plugin, disk, records, calls, tools,
    /** Schedules an original error on the object commit boundary exercised by memory writes. */
    failNext(method, failure) { disk.failNext(method, failure); },
  };
}
