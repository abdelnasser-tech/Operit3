"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const fake_runtime_js_1 = require("./support/fake_runtime.js");
const fake = new fake_runtime_js_1.FakeFiles();
const net = new fake_runtime_js_1.FakeNet();
const completed = [];
const routes = [];
const entries = [];
function installGlobals() {
    const g = globalThis;
    g.Tools = {
        Files: fake.files,
        Net: {
            async http(options) {
                return net.net.http(options);
            },
        },
    };
    g.ToolPkg = {
        getConfigDir: () => fake.configDir,
        registerUiRoute: (def) => { routes.push(def); },
        registerNavigationEntry: (def) => { entries.push(def); },
        ipc: { on: () => undefined },
    };
    g.complete = (result) => { completed.push(result); };
}
// Globals first: dist/main.js calls ToolPkg.ipc.on at load time.
installGlobals();
const tools = require("../../dist/packages/repo_to_prompt_tools.js");
const main = require("../../dist/main.js");
async function call(name, params) {
    completed.length = 0;
    await tools[name](params);
    strict_1.default.equal(completed.length, 1, `${name} must complete exactly once`);
    return completed[0];
}
(0, node_test_1.test)("registerToolPkg registers the settings route and a toolbox entry", () => {
    strict_1.default.equal(main.registerToolPkg(), true);
    strict_1.default.equal(routes.length, 1);
    strict_1.default.equal(routes[0].route, "toolpkg:com.operit.repo_to_prompt:ui:settings");
    strict_1.default.equal(entries.length, 1);
    strict_1.default.equal(entries[0].surface, "toolbox");
});
(0, node_test_1.test)("repo-to-prompt tools build and list a local repo through the wrappers", async () => {
    fake.writeFile("demo/README.md", "# Demo\n");
    fake.writeFile("demo/src/index.ts", "export const x = 1;\n");
    fake.writeFile("demo/src/util.ts", "export function u() { return 2; }\n");
    fake.writeFile("demo/node_modules/pkg/index.js", "ignored\n");
    const built = await call("build_repo_prompt", { source: "demo" });
    strict_1.default.equal(built.success, true);
    strict_1.default.equal(built.included_files, 3);
    strict_1.default.equal(built.repo, "demo");
    strict_1.default.match(String(built.results), /# Repository: demo/);
    strict_1.default.match(String(built.results), /export const x = 1;/);
    strict_1.default.ok(!String(built.results).includes("node_modules"));
    const listed = await call("list_repo_files", { source: "demo" });
    strict_1.default.equal(listed.success, true);
    strict_1.default.equal(listed.files.length, 3);
    strict_1.default.match(String(listed.results), /Files that would be included \(3\)/);
    const xml = await call("build_repo_prompt", { source: "demo", format: "xml" });
    strict_1.default.match(String(xml.results), /<repository name="demo">/);
    const missing = await call("build_repo_prompt", { source: "no-such-dir" });
    strict_1.default.equal(missing.success, false);
    strict_1.default.match(String(missing.message), /not found/);
    const noSource = await call("build_repo_prompt", { source: "" });
    strict_1.default.equal(noSource.success, false);
});
(0, node_test_1.test)("repo-to-prompt tools build a GitHub repo through the wrappers", async () => {
    net.set("https://api.github.com/repos/octocat/Hello-World/git/trees/HEAD?recursive=1", 200, JSON.stringify({
        tree: [{ path: "README.md", type: "blob" }],
    }));
    net.set("https://raw.githubusercontent.com/octocat/Hello-World/HEAD/README.md", 200, "# Hello\n");
    const built = await call("build_repo_prompt", { source: "octocat/Hello-World" });
    strict_1.default.equal(built.success, true);
    strict_1.default.equal(built.included_files, 1);
    strict_1.default.equal(built.repo, "octocat/Hello-World@HEAD");
    strict_1.default.match(String(built.results), /# Hello/);
});
(0, node_test_1.test)("repo-to-prompt settings tools round-trip through the config file", async () => {
    const before = await call("get_repo_to_prompt_settings");
    strict_1.default.equal(before.outputFormat, "markdown");
    strict_1.default.equal(before.maxTotalChars, 100000);
    const updated = await call("update_repo_to_prompt_settings", { output_format: "xml", max_total_chars: 5000 });
    strict_1.default.equal(updated.outputFormat, "xml");
    strict_1.default.equal(updated.maxTotalChars, 5000);
    strict_1.default.equal(updated.includeTree, true);
    const after = await call("get_repo_to_prompt_settings");
    strict_1.default.equal(after.outputFormat, "xml");
    strict_1.default.equal(JSON.parse(node_fs_1.default.readFileSync(node_path_1.default.join(fake.configDir, "repo_to_prompt.json"), "utf8")).maxTotalChars, 5000);
    // The new default format applies to the next build.
    const built = await call("build_repo_prompt", { source: "demo" });
    strict_1.default.match(String(built.results), /<repository name="demo">/);
});
