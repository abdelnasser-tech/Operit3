import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_IGNORE_PATTERNS,
  filterRepoFiles,
  isBinaryContent,
  isBinaryPath,
  isIgnored,
  languageForPath,
  parseIgnorePatterns,
  renderFileTree,
  renderRepoPrompt,
  type RepoFile,
} from "../src/repomix.js";
import { buildRepoPrompt, collectGitHubFiles, collectLocalFiles, listRepoFiles, parseGitHubSource } from "../src/repo_to_prompt.js";
import { defaultRepoToPromptConfig, normalizeRepoToPromptConfig, splitExtraIgnorePatterns } from "../src/config.js";
import { FakeFiles, FakeNet } from "./support/fake_runtime.js";

function file(path: string, content: string): RepoFile {
  return { path, content, size: content.length };
}

test("ignore patterns: globs, dir-only, anchoring, and negation behave like gitignore", () => {
  const patterns = parseIgnorePatterns(["*.log", "node_modules/", "/dist", "**/test/**", "!keep.log", "docs/*.tmp"]);
  assert.equal(isIgnored("a.log", false, patterns), true);
  assert.equal(isIgnored("sub/a.log", false, patterns), true);
  assert.equal(isIgnored("keep.log", false, patterns), false);
  assert.equal(isIgnored("sub/keep.log", false, patterns), false);
  assert.equal(isIgnored("node_modules/pkg/index.js", false, patterns), true);
  assert.equal(isIgnored("src/node_modules/x.js", false, patterns), true);
  assert.equal(isIgnored("dist/bundle.js", false, patterns), true);
  assert.equal(isIgnored("src/dist/bundle.js", false, patterns), false);
  assert.equal(isIgnored("src/test/a.ts", false, patterns), true);
  assert.equal(isIgnored("test/a.ts", false, patterns), true);
  assert.equal(isIgnored("docs/a.tmp", false, patterns), true);
  assert.equal(isIgnored("sub/docs/a.tmp", false, patterns), false);
  assert.equal(isIgnored("src/index.ts", false, patterns), false);
  assert.deepEqual(parseIgnorePatterns(["", "# comment", "  "]), []);
  assert.ok(DEFAULT_IGNORE_PATTERNS.includes("node_modules/"));
  assert.ok(DEFAULT_IGNORE_PATTERNS.includes(".git/"));
});

test("filter applies defaults, include/exclude, and hidden-file rules", () => {
  const files = [
    file("src/index.ts", "export {}"),
    file("src/util.test.ts", "test"),
    file("node_modules/pkg/index.js", "x"),
    file("dist/bundle.js", "x"),
    file(".gitignore", "node_modules"),
    file("README.md", "# hi"),
    file("logo.png", "fake"),
  ];
  const { included, excluded } = filterRepoFiles(files, {
    ignorePatterns: DEFAULT_IGNORE_PATTERNS,
    includeHiddenFiles: false,
  });
  assert.deepEqual(included.map((f) => f.path), ["README.md", "src/index.ts", "src/util.test.ts"]);
  assert.ok(excluded.some((e) => e.path === "node_modules/pkg/index.js" && e.reason === "ignored"));
  assert.ok(excluded.some((e) => e.path === ".gitignore" && e.reason === "hidden file"));
  const onlyTests = filterRepoFiles(files, {
    ignorePatterns: DEFAULT_IGNORE_PATTERNS,
    includePatterns: ["**/*.test.ts"],
    includeHiddenFiles: false,
  });
  assert.deepEqual(onlyTests.included.map((f) => f.path), ["src/util.test.ts"]);
  const noTests = filterRepoFiles(files, {
    ignorePatterns: DEFAULT_IGNORE_PATTERNS,
    excludePatterns: ["**/*.test.ts"],
    includeHiddenFiles: false,
  });
  assert.ok(!noTests.included.some((f) => f.path.endsWith(".test.ts")));
  const withHidden = filterRepoFiles(files, {
    ignorePatterns: DEFAULT_IGNORE_PATTERNS,
    includeHiddenFiles: true,
  });
  assert.ok(withHidden.included.some((f) => f.path === ".gitignore"));
});

test("file tree renders nested dirs with ASCII branches", () => {
  const tree = renderFileTree(["README.md", "src/index.ts", "src/util.ts", "src/nested/deep.ts"]);
  assert.equal(tree,
    "├── src/\n" +
    "│   ├── nested/\n" +
    "│   │   └── deep.ts\n" +
    "│   ├── index.ts\n" +
    "│   └── util.ts\n" +
    "└── README.md");
});

test("render markdown includes tree and fenced contents; xml escapes and tags files", () => {
  const files = [file("src/a.ts", "const a = 1;"), file("README.md", "# Title & <stuff>")];
  const md = renderRepoPrompt(files, { format: "markdown", includeTree: true, maxFileChars: 1000, maxTotalChars: 10000, repoName: "demo" });
  assert.equal(md.includedFiles, 2);
  assert.equal(md.skippedFiles.length, 0);
  assert.ok(md.prompt.includes("# Repository: demo"));
  assert.ok(md.prompt.includes("## File tree"));
  assert.ok(md.prompt.includes("### `src/a.ts`"));
  assert.ok(md.prompt.includes("```typescript\nconst a = 1;\n```"));
  assert.ok(md.prompt.includes("### `README.md`"));
  const xml = renderRepoPrompt(files, { format: "xml", includeTree: false, maxFileChars: 1000, maxTotalChars: 10000, repoName: "demo" });
  assert.ok(xml.prompt.includes('<repository name="demo">'));
  assert.ok(xml.prompt.includes('<file path="README.md">'));
  assert.ok(xml.prompt.includes("# Title &amp; &lt;stuff&gt;"));
  assert.ok(!xml.prompt.includes("file_tree"));
  assert.equal(languageForPath("a.ts"), "typescript");
  assert.equal(languageForPath("a.py"), "python");
  assert.equal(languageForPath("a.txt"), "");
  assert.equal(languageForPath("Dockerfile"), "");
});

test("render skips binary and oversized files with notes, and stops at the total cap", () => {
  const files = [
    file("a.ts", "aaa"),
    file("logo.png", "fake-png"),
    file("big.ts", "x".repeat(500)),
    file("b.ts", "bbb"),
    file("c.ts", "ccc"),
  ];
  const rendered = renderRepoPrompt(files, { format: "markdown", includeTree: false, maxFileChars: 100, maxTotalChars: 8, repoName: "demo" });
  assert.equal(rendered.includedFiles, 2);
  assert.ok(rendered.skippedFiles.some((s) => s.path === "logo.png" && s.reason === "binary file"));
  assert.ok(rendered.skippedFiles.some((s) => s.path === "big.ts" && s.reason.includes("per-file cap")));
  assert.ok(rendered.skippedFiles.some((s) => s.path === "c.ts" && s.reason.includes("total cap")));
  assert.equal(rendered.truncated, true);
  assert.ok(rendered.prompt.includes("Skipped files"));
  assert.ok(isBinaryPath("x.PNG"));
  assert.equal(isBinaryPath("x.ts"), false);
  assert.equal(isBinaryContent("a\0b"), true);
  assert.equal(isBinaryContent("abc"), false);
});

test("local collect and build prompt end to end over a fixture tree", async () => {
  const fake = new FakeFiles();
  try {
    fake.writeFile("sample/README.md", "# Sample\n");
    fake.writeFile("sample/src/index.ts", "export const x = 1;\n");
    fake.writeFile("sample/src/util.ts", "export function u() { return 2; }\n");
    fake.writeFile("sample/node_modules/pkg/index.js", "ignored\n");
    fake.writeFile("sample/dist/bundle.js", "ignored\n");
    fake.writeFile("sample/logo.png", "fake\x00png");
    const config = defaultRepoToPromptConfig();
    const collected = await collectLocalFiles(fake.files, "sample");
    assert.equal(collected.length, 6);
    const built = await buildRepoPrompt(fake.deps, new FakeNet().net, config, { source: "sample" });
    assert.equal(built.includedFiles, 3);
    assert.ok(built.prompt.includes("export const x = 1;"));
    assert.ok(built.prompt.includes("src/index.ts"));
    assert.ok(!built.prompt.includes("node_modules"));
    // logo.png is filtered by the default *.png ignore, before the binary check.
    assert.ok(built.filteredOut.some((e) => e.path === "logo.png" && e.reason === "ignored"));
    assert.equal(built.repoName, "sample");
    assert.equal(built.filteredOut.length, 3);
    const listed = await listRepoFiles(fake.deps, new FakeNet().net, config, { source: "sample" });
    assert.deepEqual(listed.files.map((f) => f.path), ["README.md", "src/index.ts", "src/util.ts"]);
    const onlySrc = await buildRepoPrompt(fake.deps, new FakeNet().net, config, { source: "sample", includePatterns: ["src/**"] });
    assert.equal(onlySrc.includedFiles, 2);
    await assert.rejects(buildRepoPrompt(fake.deps, new FakeNet().net, config, { source: "no-such-dir" }), /not found/);
    await assert.rejects(buildRepoPrompt(fake.deps, new FakeNet().net, config, { source: "" }), /source is required/);
  } finally {
    fake.cleanup();
  }
});

test("github source parsing covers short, ref, and URL forms", () => {
  assert.deepEqual(parseGitHubSource("octocat/Hello-World"), { owner: "octocat", repo: "Hello-World", ref: "" });
  assert.deepEqual(parseGitHubSource("octocat/Hello-World@main"), { owner: "octocat", repo: "Hello-World", ref: "main" });
  assert.deepEqual(parseGitHubSource("https://github.com/octocat/Hello-World"), { owner: "octocat", repo: "Hello-World", ref: "" });
  assert.deepEqual(parseGitHubSource("https://github.com/octocat/Hello-World/tree/dev"), { owner: "octocat", repo: "Hello-World", ref: "dev" });
  assert.equal(parseGitHubSource("just-a-name"), null);
  assert.equal(parseGitHubSource("a/b/c"), null);
});

test("github collect reads the tree then raw files, and reports 404 and rate limits", async () => {
  const net = new FakeNet();
  net.set("https://api.github.com/repos/octocat/Hello-World/git/trees/HEAD?recursive=1", 200, JSON.stringify({
    tree: [
      { path: "README.md", type: "blob" },
      { path: "src/index.ts", type: "blob" },
      { path: "src", type: "tree" },
    ],
  }));
  net.set("https://raw.githubusercontent.com/octocat/Hello-World/HEAD/README.md", 200, "# Hello\n");
  net.set("https://raw.githubusercontent.com/octocat/Hello-World/HEAD/src/index.ts", 200, "export {};\n");
  const files = await collectGitHubFiles(net.net, { owner: "octocat", repo: "Hello-World", ref: "HEAD" });
  assert.deepEqual(files.map((f) => f.path), ["README.md", "src/index.ts"]);
  assert.equal(files[0].content, "# Hello\n");
  assert.ok(net.requested[0].includes("api.github.com"));
  const missing = new FakeNet();
  missing.set("https://api.github.com/repos/nope/nope/git/trees/HEAD?recursive=1", 404, "{}");
  await assert.rejects(collectGitHubFiles(missing.net, { owner: "nope", repo: "nope", ref: "HEAD" }), /not found/);
  const limited = new FakeNet();
  limited.set("https://api.github.com/repos/octocat/Hello-World/git/trees/HEAD?recursive=1", 403, "{}");
  await assert.rejects(collectGitHubFiles(limited.net, { owner: "octocat", repo: "Hello-World", ref: "HEAD" }), /rate limit/);
});

test("github build prompt uses the default ref and honors include patterns", async () => {
  const fake = new FakeFiles();
  const net = new FakeNet();
  try {
    net.set("https://api.github.com/repos/octocat/Hello-World/git/trees/main?recursive=1", 200, JSON.stringify({
      tree: [{ path: "a.ts", type: "blob" }, { path: "b.md", type: "blob" }],
    }));
    net.set("https://raw.githubusercontent.com/octocat/Hello-World/main/a.ts", 200, "const a = 1;");
    net.set("https://raw.githubusercontent.com/octocat/Hello-World/main/b.md", 200, "# B");
    const config = { ...defaultRepoToPromptConfig(), defaultRef: "main" };
    const built = await buildRepoPrompt(fake.deps, net.net, config, { source: "octocat/Hello-World" });
    assert.equal(built.repoName, "octocat/Hello-World@main");
    assert.equal(built.includedFiles, 2);
    const onlyMd = await buildRepoPrompt(fake.deps, net.net, config, { source: "octocat/Hello-World", includePatterns: ["**/*.md"] });
    assert.equal(onlyMd.includedFiles, 1);
    assert.ok(onlyMd.prompt.includes("# B"));
  } finally {
    fake.cleanup();
  }
});

test("repo-to-prompt config defaults and normalization clamp invalid values", () => {
  const defaults = defaultRepoToPromptConfig();
  assert.equal(defaults.outputFormat, "markdown");
  assert.equal(defaults.includeTree, true);
  assert.equal(defaults.maxFileChars, 20000);
  assert.equal(defaults.maxTotalChars, 100000);
  assert.equal(defaults.defaultRef, "HEAD");
  const normalized = normalizeRepoToPromptConfig({
    outputFormat: "xml", includeTree: false, maxFileChars: 5, maxTotalChars: 99999999,
    includeHiddenFiles: true, extraIgnorePatterns: "*.gen.ts\n", defaultRef: " ",
  });
  assert.equal(normalized.outputFormat, "xml");
  assert.equal(normalized.includeTree, false);
  assert.equal(normalized.maxFileChars, 100);
  assert.equal(normalized.maxTotalChars, 1000000);
  assert.equal(normalized.defaultRef, "HEAD");
  assert.deepEqual(splitExtraIgnorePatterns("*.a.ts\n*.b.ts, *.c.ts\n# comment\n"), ["*.a.ts", "*.b.ts", "*.c.ts"]);
  assert.deepEqual(normalizeRepoToPromptConfig({ outputFormat: "yaml" }), defaults);
  assert.deepEqual(normalizeRepoToPromptConfig(null), defaults);
});
