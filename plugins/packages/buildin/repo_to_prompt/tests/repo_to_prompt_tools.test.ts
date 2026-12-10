import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { FakeFiles, FakeNet } from "./support/fake_runtime.js";

const fake = new FakeFiles();
const net = new FakeNet();
const completed: Record<string, unknown>[] = [];
const routes: { id: string; route: string }[] = [];
const entries: { id: string; surface: string }[] = [];

function installGlobals(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  g.Tools = {
    Files: fake.files,
    Net: {
      async http(options: { url: string; method?: string; headers?: Record<string, string> }) {
        return net.net.http(options);
      },
    },
  };
  g.ToolPkg = {
    getConfigDir: () => fake.configDir,
    registerUiRoute: (def: { id: string; route: string }) => { routes.push(def); },
    registerNavigationEntry: (def: { id: string; surface: string }) => { entries.push(def); },
    ipc: { on: () => undefined },
  };
  g.complete = (result: unknown) => { completed.push(result as Record<string, unknown>); };
}

// Globals first: dist/main.js calls ToolPkg.ipc.on at load time.
installGlobals();
const tools = require("../../dist/packages/repo_to_prompt_tools.js") as Record<string, (params: any) => Promise<void>>;
const main = require("../../dist/main.js") as { registerToolPkg: () => boolean };

async function call(name: string, params?: unknown): Promise<Record<string, unknown>> {
  completed.length = 0;
  await tools[name](params);
  assert.equal(completed.length, 1, `${name} must complete exactly once`);
  return completed[0];
}

test("registerToolPkg registers the settings route and a toolbox entry", () => {
  assert.equal(main.registerToolPkg(), true);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].route, "toolpkg:com.operit.repo_to_prompt:ui:settings");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].surface, "toolbox");
});

test("repo-to-prompt tools build and list a local repo through the wrappers", async () => {
  fake.writeFile("demo/README.md", "# Demo\n");
  fake.writeFile("demo/src/index.ts", "export const x = 1;\n");
  fake.writeFile("demo/src/util.ts", "export function u() { return 2; }\n");
  fake.writeFile("demo/node_modules/pkg/index.js", "ignored\n");
  const built = await call("build_repo_prompt", { source: "demo" });
  assert.equal(built.success, true);
  assert.equal(built.included_files, 3);
  assert.equal(built.repo, "demo");
  assert.match(String(built.results), /# Repository: demo/);
  assert.match(String(built.results), /export const x = 1;/);
  assert.ok(!String(built.results).includes("node_modules"));
  const listed = await call("list_repo_files", { source: "demo" });
  assert.equal(listed.success, true);
  assert.equal((listed.files as { path: string }[]).length, 3);
  assert.match(String(listed.results), /Files that would be included \(3\)/);
  const xml = await call("build_repo_prompt", { source: "demo", format: "xml" });
  assert.match(String(xml.results), /<repository name="demo">/);
  const missing = await call("build_repo_prompt", { source: "no-such-dir" });
  assert.equal(missing.success, false);
  assert.match(String(missing.message), /not found/);
  const noSource = await call("build_repo_prompt", { source: "" });
  assert.equal(noSource.success, false);
});

test("repo-to-prompt tools build a GitHub repo through the wrappers", async () => {
  net.set("https://api.github.com/repos/octocat/Hello-World/git/trees/HEAD?recursive=1", 200, JSON.stringify({
    tree: [{ path: "README.md", type: "blob" }],
  }));
  net.set("https://raw.githubusercontent.com/octocat/Hello-World/HEAD/README.md", 200, "# Hello\n");
  const built = await call("build_repo_prompt", { source: "octocat/Hello-World" });
  assert.equal(built.success, true);
  assert.equal(built.included_files, 1);
  assert.equal(built.repo, "octocat/Hello-World@HEAD");
  assert.match(String(built.results), /# Hello/);
});

test("repo-to-prompt settings tools round-trip through the config file", async () => {
  const before = await call("get_repo_to_prompt_settings");
  assert.equal(before.outputFormat, "markdown");
  assert.equal(before.maxTotalChars, 100000);
  const updated = await call("update_repo_to_prompt_settings", { output_format: "xml", max_total_chars: 5000 });
  assert.equal(updated.outputFormat, "xml");
  assert.equal(updated.maxTotalChars, 5000);
  assert.equal(updated.includeTree, true);
  const after = await call("get_repo_to_prompt_settings");
  assert.equal(after.outputFormat, "xml");
  assert.equal(JSON.parse(fs.readFileSync(path.join(fake.configDir, "repo_to_prompt.json"), "utf8")).maxTotalChars, 5000);
  // The new default format applies to the next build.
  const built = await call("build_repo_prompt", { source: "demo" });
  assert.match(String(built.results), /<repository name="demo">/);
});
