"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const repomix_js_1 = require("../src/repomix.js");
const repo_to_prompt_js_1 = require("../src/repo_to_prompt.js");
const config_js_1 = require("../src/config.js");
const fake_runtime_js_1 = require("./support/fake_runtime.js");
function file(path, content) {
    return { path, content, size: content.length };
}
(0, node_test_1.test)("ignore patterns: globs, dir-only, anchoring, and negation behave like gitignore", () => {
    const patterns = (0, repomix_js_1.parseIgnorePatterns)(["*.log", "node_modules/", "/dist", "**/test/**", "!keep.log", "docs/*.tmp"]);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("a.log", false, patterns), true);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("sub/a.log", false, patterns), true);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("keep.log", false, patterns), false);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("sub/keep.log", false, patterns), false);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("node_modules/pkg/index.js", false, patterns), true);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("src/node_modules/x.js", false, patterns), true);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("dist/bundle.js", false, patterns), true);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("src/dist/bundle.js", false, patterns), false);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("src/test/a.ts", false, patterns), true);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("test/a.ts", false, patterns), true);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("docs/a.tmp", false, patterns), true);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("sub/docs/a.tmp", false, patterns), false);
    strict_1.default.equal((0, repomix_js_1.isIgnored)("src/index.ts", false, patterns), false);
    strict_1.default.deepEqual((0, repomix_js_1.parseIgnorePatterns)(["", "# comment", "  "]), []);
    strict_1.default.ok(repomix_js_1.DEFAULT_IGNORE_PATTERNS.includes("node_modules/"));
    strict_1.default.ok(repomix_js_1.DEFAULT_IGNORE_PATTERNS.includes(".git/"));
});
(0, node_test_1.test)("filter applies defaults, include/exclude, and hidden-file rules", () => {
    const files = [
        file("src/index.ts", "export {}"),
        file("src/util.test.ts", "test"),
        file("node_modules/pkg/index.js", "x"),
        file("dist/bundle.js", "x"),
        file(".gitignore", "node_modules"),
        file("README.md", "# hi"),
        file("logo.png", "fake"),
    ];
    const { included, excluded } = (0, repomix_js_1.filterRepoFiles)(files, {
        ignorePatterns: repomix_js_1.DEFAULT_IGNORE_PATTERNS,
        includeHiddenFiles: false,
    });
    strict_1.default.deepEqual(included.map((f) => f.path), ["README.md", "src/index.ts", "src/util.test.ts"]);
    strict_1.default.ok(excluded.some((e) => e.path === "node_modules/pkg/index.js" && e.reason === "ignored"));
    strict_1.default.ok(excluded.some((e) => e.path === ".gitignore" && e.reason === "hidden file"));
    const onlyTests = (0, repomix_js_1.filterRepoFiles)(files, {
        ignorePatterns: repomix_js_1.DEFAULT_IGNORE_PATTERNS,
        includePatterns: ["**/*.test.ts"],
        includeHiddenFiles: false,
    });
    strict_1.default.deepEqual(onlyTests.included.map((f) => f.path), ["src/util.test.ts"]);
    const noTests = (0, repomix_js_1.filterRepoFiles)(files, {
        ignorePatterns: repomix_js_1.DEFAULT_IGNORE_PATTERNS,
        excludePatterns: ["**/*.test.ts"],
        includeHiddenFiles: false,
    });
    strict_1.default.ok(!noTests.included.some((f) => f.path.endsWith(".test.ts")));
    const withHidden = (0, repomix_js_1.filterRepoFiles)(files, {
        ignorePatterns: repomix_js_1.DEFAULT_IGNORE_PATTERNS,
        includeHiddenFiles: true,
    });
    strict_1.default.ok(withHidden.included.some((f) => f.path === ".gitignore"));
});
(0, node_test_1.test)("file tree renders nested dirs with ASCII branches", () => {
    const tree = (0, repomix_js_1.renderFileTree)(["README.md", "src/index.ts", "src/util.ts", "src/nested/deep.ts"]);
    strict_1.default.equal(tree, "├── src/\n" +
        "│   ├── nested/\n" +
        "│   │   └── deep.ts\n" +
        "│   ├── index.ts\n" +
        "│   └── util.ts\n" +
        "└── README.md");
});
(0, node_test_1.test)("render markdown includes tree and fenced contents; xml escapes and tags files", () => {
    const files = [file("src/a.ts", "const a = 1;"), file("README.md", "# Title & <stuff>")];
    const md = (0, repomix_js_1.renderRepoPrompt)(files, { format: "markdown", includeTree: true, maxFileChars: 1000, maxTotalChars: 10000, repoName: "demo" });
    strict_1.default.equal(md.includedFiles, 2);
    strict_1.default.equal(md.skippedFiles.length, 0);
    strict_1.default.ok(md.prompt.includes("# Repository: demo"));
    strict_1.default.ok(md.prompt.includes("## File tree"));
    strict_1.default.ok(md.prompt.includes("### `src/a.ts`"));
    strict_1.default.ok(md.prompt.includes("```typescript\nconst a = 1;\n```"));
    strict_1.default.ok(md.prompt.includes("### `README.md`"));
    const xml = (0, repomix_js_1.renderRepoPrompt)(files, { format: "xml", includeTree: false, maxFileChars: 1000, maxTotalChars: 10000, repoName: "demo" });
    strict_1.default.ok(xml.prompt.includes('<repository name="demo">'));
    strict_1.default.ok(xml.prompt.includes('<file path="README.md">'));
    strict_1.default.ok(xml.prompt.includes("# Title &amp; &lt;stuff&gt;"));
    strict_1.default.ok(!xml.prompt.includes("file_tree"));
    strict_1.default.equal((0, repomix_js_1.languageForPath)("a.ts"), "typescript");
    strict_1.default.equal((0, repomix_js_1.languageForPath)("a.py"), "python");
    strict_1.default.equal((0, repomix_js_1.languageForPath)("a.txt"), "");
    strict_1.default.equal((0, repomix_js_1.languageForPath)("Dockerfile"), "");
});
(0, node_test_1.test)("render skips binary and oversized files with notes, and stops at the total cap", () => {
    const files = [
        file("a.ts", "aaa"),
        file("logo.png", "fake-png"),
        file("big.ts", "x".repeat(500)),
        file("b.ts", "bbb"),
        file("c.ts", "ccc"),
    ];
    const rendered = (0, repomix_js_1.renderRepoPrompt)(files, { format: "markdown", includeTree: false, maxFileChars: 100, maxTotalChars: 8, repoName: "demo" });
    strict_1.default.equal(rendered.includedFiles, 2);
    strict_1.default.ok(rendered.skippedFiles.some((s) => s.path === "logo.png" && s.reason === "binary file"));
    strict_1.default.ok(rendered.skippedFiles.some((s) => s.path === "big.ts" && s.reason.includes("per-file cap")));
    strict_1.default.ok(rendered.skippedFiles.some((s) => s.path === "c.ts" && s.reason.includes("total cap")));
    strict_1.default.equal(rendered.truncated, true);
    strict_1.default.ok(rendered.prompt.includes("Skipped files"));
    strict_1.default.ok((0, repomix_js_1.isBinaryPath)("x.PNG"));
    strict_1.default.equal((0, repomix_js_1.isBinaryPath)("x.ts"), false);
    strict_1.default.equal((0, repomix_js_1.isBinaryContent)("a\0b"), true);
    strict_1.default.equal((0, repomix_js_1.isBinaryContent)("abc"), false);
});
(0, node_test_1.test)("local collect and build prompt end to end over a fixture tree", async () => {
    const fake = new fake_runtime_js_1.FakeFiles();
    try {
        fake.writeFile("sample/README.md", "# Sample\n");
        fake.writeFile("sample/src/index.ts", "export const x = 1;\n");
        fake.writeFile("sample/src/util.ts", "export function u() { return 2; }\n");
        fake.writeFile("sample/node_modules/pkg/index.js", "ignored\n");
        fake.writeFile("sample/dist/bundle.js", "ignored\n");
        fake.writeFile("sample/logo.png", "fake\x00png");
        const config = (0, config_js_1.defaultRepoToPromptConfig)();
        const collected = await (0, repo_to_prompt_js_1.collectLocalFiles)(fake.files, "sample");
        strict_1.default.equal(collected.length, 6);
        const built = await (0, repo_to_prompt_js_1.buildRepoPrompt)(fake.deps, new fake_runtime_js_1.FakeNet().net, config, { source: "sample" });
        strict_1.default.equal(built.includedFiles, 3);
        strict_1.default.ok(built.prompt.includes("export const x = 1;"));
        strict_1.default.ok(built.prompt.includes("src/index.ts"));
        strict_1.default.ok(!built.prompt.includes("node_modules"));
        // logo.png is filtered by the default *.png ignore, before the binary check.
        strict_1.default.ok(built.filteredOut.some((e) => e.path === "logo.png" && e.reason === "ignored"));
        strict_1.default.equal(built.repoName, "sample");
        strict_1.default.equal(built.filteredOut.length, 3);
        const listed = await (0, repo_to_prompt_js_1.listRepoFiles)(fake.deps, new fake_runtime_js_1.FakeNet().net, config, { source: "sample" });
        strict_1.default.deepEqual(listed.files.map((f) => f.path), ["README.md", "src/index.ts", "src/util.ts"]);
        const onlySrc = await (0, repo_to_prompt_js_1.buildRepoPrompt)(fake.deps, new fake_runtime_js_1.FakeNet().net, config, { source: "sample", includePatterns: ["src/**"] });
        strict_1.default.equal(onlySrc.includedFiles, 2);
        await strict_1.default.rejects((0, repo_to_prompt_js_1.buildRepoPrompt)(fake.deps, new fake_runtime_js_1.FakeNet().net, config, { source: "no-such-dir" }), /not found/);
        await strict_1.default.rejects((0, repo_to_prompt_js_1.buildRepoPrompt)(fake.deps, new fake_runtime_js_1.FakeNet().net, config, { source: "" }), /source is required/);
    }
    finally {
        fake.cleanup();
    }
});
(0, node_test_1.test)("github source parsing covers short, ref, and URL forms", () => {
    strict_1.default.deepEqual((0, repo_to_prompt_js_1.parseGitHubSource)("octocat/Hello-World"), { owner: "octocat", repo: "Hello-World", ref: "" });
    strict_1.default.deepEqual((0, repo_to_prompt_js_1.parseGitHubSource)("octocat/Hello-World@main"), { owner: "octocat", repo: "Hello-World", ref: "main" });
    strict_1.default.deepEqual((0, repo_to_prompt_js_1.parseGitHubSource)("https://github.com/octocat/Hello-World"), { owner: "octocat", repo: "Hello-World", ref: "" });
    strict_1.default.deepEqual((0, repo_to_prompt_js_1.parseGitHubSource)("https://github.com/octocat/Hello-World/tree/dev"), { owner: "octocat", repo: "Hello-World", ref: "dev" });
    strict_1.default.equal((0, repo_to_prompt_js_1.parseGitHubSource)("just-a-name"), null);
    strict_1.default.equal((0, repo_to_prompt_js_1.parseGitHubSource)("a/b/c"), null);
});
(0, node_test_1.test)("github collect reads the tree then raw files, and reports 404 and rate limits", async () => {
    const net = new fake_runtime_js_1.FakeNet();
    net.set("https://api.github.com/repos/octocat/Hello-World/git/trees/HEAD?recursive=1", 200, JSON.stringify({
        tree: [
            { path: "README.md", type: "blob" },
            { path: "src/index.ts", type: "blob" },
            { path: "src", type: "tree" },
        ],
    }));
    net.set("https://raw.githubusercontent.com/octocat/Hello-World/HEAD/README.md", 200, "# Hello\n");
    net.set("https://raw.githubusercontent.com/octocat/Hello-World/HEAD/src/index.ts", 200, "export {};\n");
    const files = await (0, repo_to_prompt_js_1.collectGitHubFiles)(net.net, { owner: "octocat", repo: "Hello-World", ref: "HEAD" });
    strict_1.default.deepEqual(files.map((f) => f.path), ["README.md", "src/index.ts"]);
    strict_1.default.equal(files[0].content, "# Hello\n");
    strict_1.default.ok(net.requested[0].includes("api.github.com"));
    const missing = new fake_runtime_js_1.FakeNet();
    missing.set("https://api.github.com/repos/nope/nope/git/trees/HEAD?recursive=1", 404, "{}");
    await strict_1.default.rejects((0, repo_to_prompt_js_1.collectGitHubFiles)(missing.net, { owner: "nope", repo: "nope", ref: "HEAD" }), /not found/);
    const limited = new fake_runtime_js_1.FakeNet();
    limited.set("https://api.github.com/repos/octocat/Hello-World/git/trees/HEAD?recursive=1", 403, "{}");
    await strict_1.default.rejects((0, repo_to_prompt_js_1.collectGitHubFiles)(limited.net, { owner: "octocat", repo: "Hello-World", ref: "HEAD" }), /rate limit/);
});
(0, node_test_1.test)("github build prompt uses the default ref and honors include patterns", async () => {
    const fake = new fake_runtime_js_1.FakeFiles();
    const net = new fake_runtime_js_1.FakeNet();
    try {
        net.set("https://api.github.com/repos/octocat/Hello-World/git/trees/main?recursive=1", 200, JSON.stringify({
            tree: [{ path: "a.ts", type: "blob" }, { path: "b.md", type: "blob" }],
        }));
        net.set("https://raw.githubusercontent.com/octocat/Hello-World/main/a.ts", 200, "const a = 1;");
        net.set("https://raw.githubusercontent.com/octocat/Hello-World/main/b.md", 200, "# B");
        const config = { ...(0, config_js_1.defaultRepoToPromptConfig)(), defaultRef: "main" };
        const built = await (0, repo_to_prompt_js_1.buildRepoPrompt)(fake.deps, net.net, config, { source: "octocat/Hello-World" });
        strict_1.default.equal(built.repoName, "octocat/Hello-World@main");
        strict_1.default.equal(built.includedFiles, 2);
        const onlyMd = await (0, repo_to_prompt_js_1.buildRepoPrompt)(fake.deps, net.net, config, { source: "octocat/Hello-World", includePatterns: ["**/*.md"] });
        strict_1.default.equal(onlyMd.includedFiles, 1);
        strict_1.default.ok(onlyMd.prompt.includes("# B"));
    }
    finally {
        fake.cleanup();
    }
});
(0, node_test_1.test)("repo-to-prompt config defaults and normalization clamp invalid values", () => {
    const defaults = (0, config_js_1.defaultRepoToPromptConfig)();
    strict_1.default.equal(defaults.outputFormat, "markdown");
    strict_1.default.equal(defaults.includeTree, true);
    strict_1.default.equal(defaults.maxFileChars, 20000);
    strict_1.default.equal(defaults.maxTotalChars, 100000);
    strict_1.default.equal(defaults.defaultRef, "HEAD");
    const normalized = (0, config_js_1.normalizeRepoToPromptConfig)({
        outputFormat: "xml", includeTree: false, maxFileChars: 5, maxTotalChars: 99999999,
        includeHiddenFiles: true, extraIgnorePatterns: "*.gen.ts\n", defaultRef: " ",
    });
    strict_1.default.equal(normalized.outputFormat, "xml");
    strict_1.default.equal(normalized.includeTree, false);
    strict_1.default.equal(normalized.maxFileChars, 100);
    strict_1.default.equal(normalized.maxTotalChars, 1000000);
    strict_1.default.equal(normalized.defaultRef, "HEAD");
    strict_1.default.deepEqual((0, config_js_1.splitExtraIgnorePatterns)("*.a.ts\n*.b.ts, *.c.ts\n# comment\n"), ["*.a.ts", "*.b.ts", "*.c.ts"]);
    strict_1.default.deepEqual((0, config_js_1.normalizeRepoToPromptConfig)({ outputFormat: "yaml" }), defaults);
    strict_1.default.deepEqual((0, config_js_1.normalizeRepoToPromptConfig)(null), defaults);
});
