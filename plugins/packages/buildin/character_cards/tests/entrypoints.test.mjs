import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { importedCallCount } from "./runtime.mjs";
import { createDiskHarness } from "./disk-files.mjs";
import { openPlugin } from "./plugin-entry-harness.mjs";
import { checkRouting } from "../scripts/check.mjs";

/** Checks real TypeScript import/call edges while explicitly leaving live persistence acceptance separate. */
test("command API and UI entrypoints invoke the same plugin-owned service module", () => {
  assert.ok(importedCallCount("../src/commands.ts", "./service-runtime", "dispatchDomain") > 0);
  assert.ok(importedCallCount("../src/public-api.ts", "./service-runtime", "dispatchDomain") > 0);
  assert.ok(importedCallCount("../src/host.ts", "./service-runtime", "dispatch") > 0);
});

/** Reuses the routing owner's static source and catalog fixture checks, not a second provider implementation. */
test("generic routing source contracts include explicit unknown disabled and provider errors", () => {
  assert.equal(checkRouting(), 0, "Routing static/catalog checks failed; Rust and production plugin services were not executed");
});


/** Memory job hooks now register in Memory Base; character_cards main must not import or register them. */
test("actual main registers no memory hooks and leaves memory job registration to Memory Base", async t => {
  const disk = await createDiskHarness(t), plugin = openPlugin(disk);
  const mainSource = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.doesNotMatch(mainSource, /registerMemoryJobHooks|memory-jobs\/hooks|onMemoryMessagePersisted|onMemoryInterval/);
  assert.equal(plugin.chatMessageHooks.length, 0);
  assert.equal(plugin.hostEventHooks.length, 0);
  assert.equal(plugin.main.onMemoryMessagePersisted, undefined);
  assert.equal(plugin.main.onMemoryInterval, undefined);
  const memoryBaseMain = readFileSync(new URL("../../memory_base/src/main.ts", import.meta.url), "utf8");
  assert.match(memoryBaseMain, /registerMemoryJobHooks/);
  assert.equal(disk.calls.length, 0, "Registering must not initialize storage or execute memory jobs");
  assert.deepEqual(await disk.entries(), ["config", "local"], "Real plugin registration must leave the new plugin directory empty");
  assert.deepEqual((await disk.files.list(disk.directory + "/local")).entries, []);
});
