"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
// Mock the plugin runtime before loading compiled modules. repomap.ts reads
// through PluginConfig and Tools.Files only in hostDeps, which these tests
// replace with in-memory fakes.
globalThis.PluginConfig = {
    async use(_name, defaults) { return { ...defaults }; },
    async flush(_config) { },
};
globalThis.Tools = { Files: {} };
const configModule = require("../dist/config.js");
const repomap = require("../dist/repomap.js");
const { DEFAULT_SETTINGS, normalizeSettings, validateSettings } = configModule;
const { extractSymbols, generateRepoMap, estimateTokens, isIndexable, refreshIndex, findDefinitions, approximateCallees, clearIndexes, listIndexSummaries, } = repomap;
(0, node_test_1.test)("repo map defaults match Harness: index on, every limit exposed", () => {
    strict_1.default.equal(DEFAULT_SETTINGS.repoMapEnabled, true);
    strict_1.default.equal(DEFAULT_SETTINGS.repoMapMaxTokens, 2500);
    strict_1.default.equal(DEFAULT_SETTINGS.repoMapMaxFiles, 500);
    strict_1.default.equal(DEFAULT_SETTINGS.repoMapMaxSymbolsPerFile, 40);
    strict_1.default.equal(DEFAULT_SETTINGS.repoMapMaxFileChars, 200000);
    strict_1.default.equal(DEFAULT_SETTINGS.repoMapIncludeHidden, false);
    strict_1.default.ok(DEFAULT_SETTINGS.repoMapIgnoreDirs.includes("node_modules"));
    const normalized = normalizeSettings({ prompt: "old" });
    strict_1.default.equal(normalized.repoMapEnabled, true);
    strict_1.default.equal(normalized.repoMapMaxTokens, 2500);
    strict_1.default.deepEqual(validateSettings({ ...DEFAULT_SETTINGS }), DEFAULT_SETTINGS);
    strict_1.default.throws(() => validateSettings({ ...DEFAULT_SETTINGS, repoMapMaxSymbolsPerFile: 0 }), /repoMapMaxSymbolsPerFile/);
    strict_1.default.throws(() => validateSettings({ ...DEFAULT_SETTINGS, repoMapEnabled: "yes" }), /repoMapEnabled/);
});
(0, node_test_1.test)("extracts declarations across the languages in this tree", () => {
    const rust = extractSymbols("src/lib.rs", "pub struct Index {}\npub async fn refresh() {}\nimpl Index {}\n// fn commented() {}\n", 40);
    strict_1.default.deepEqual(rust.map((s) => s.name), ["Index", "refresh", "Index"]);
    const dart = extractSymbols("lib/main.dart", "class RepoMap {}\nFuture<void> refresh() async {\n}\nenum Mode { a }\n", 40);
    strict_1.default.deepEqual(dart.map((s) => s.name), ["RepoMap", "refresh", "Mode"]);
    const ts = extractSymbols("src/a.ts", "export interface Foo {}\nexport function bar() {}\nconst baz = 1;\n", 40);
    strict_1.default.deepEqual(ts.map((s) => s.name), ["Foo", "bar", "baz"]);
    const kt = extractSymbols("A.kt", "data class Point(val x: Int)\nfun main() {}\n", 40);
    strict_1.default.deepEqual(kt.map((s) => s.name), ["Point", "main"]);
    const py = extractSymbols("a.py", "class Foo:\n    def bar(self):\n        pass\n", 40);
    strict_1.default.deepEqual(py.map((s) => s.name), ["Foo", "bar"]);
    strict_1.default.equal(extractSymbols("a.rs", "fn a() {}\nfn b() {}\nfn c() {}\n", 2).length, 2);
    strict_1.default.equal(isIndexable("src/a.rs", ""), true);
    strict_1.default.equal(isIndexable("notes.xyz", ""), false);
    strict_1.default.equal(isIndexable("notes.xyz", "xyz, abc"), true);
});
function fakeDeps(tree) {
    let indexes = {};
    const reads = [];
    return {
        reads,
        async list(path) {
            const prefix = path === "/ws" ? "" : path.slice("/ws/".length) + "/";
            const names = new Map();
            for (const [relPath, file] of tree) {
                if (!relPath.startsWith(prefix))
                    continue;
                const rest = relPath.slice(prefix.length);
                const slash = rest.indexOf("/");
                if (slash >= 0) {
                    names.set(rest.slice(0, slash), { name: rest.slice(0, slash), isDirectory: true, size: 0, lastModified: "" });
                }
                else {
                    names.set(rest, { name: rest, isDirectory: false, size: file.content.length, lastModified: file.lastModified });
                }
            }
            if (names.size === 0 && prefix !== "")
                throw new Error("missing " + path);
            return { entries: [...names.values()] };
        },
        async read(path) {
            reads.push(path);
            const file = tree.get(path.slice("/ws/".length));
            if (!file)
                throw new Error("missing " + path);
            return { content: file.content };
        },
        async grep(_path, pattern) {
            const matches = [];
            for (const [relPath, file] of tree) {
                const lineMatches = file.content.split("\n")
                    .map((lineContent, index) => ({ lineNumber: index + 1, lineContent }))
                    .filter((match) => match.lineContent.includes(pattern));
                if (lineMatches.length > 0)
                    matches.push({ filePath: "/ws/" + relPath, lineMatches });
            }
            return { matches, totalMatches: matches.length };
        },
        async loadIndexes() { return indexes; },
        async saveIndexes(next) { indexes = next; },
        now: () => 1700000000000,
    };
}
(0, node_test_1.test)("index refresh is incremental and honors ignore, hidden, and limits", async () => {
    const tree = new Map([
        ["src/a.rs", { content: "pub fn alpha() {}\n", lastModified: "t1" }],
        ["src/b.rs", { content: "pub fn beta() { alpha() }\n", lastModified: "t1" }],
        ["node_modules/x.js", { content: "function ignored() {}\n", lastModified: "t1" }],
        [".hidden/c.rs", { content: "pub fn hidden() {}\n", lastModified: "t1" }],
        ["README.md", { content: "# hi\n", lastModified: "t1" }],
    ]);
    const deps = fakeDeps(tree);
    const settings = { ...DEFAULT_SETTINGS };
    const first = await refreshIndex(deps, "/ws", settings);
    strict_1.default.equal(first.changedFiles, 2);
    strict_1.default.equal(first.index.totalFilesSeen, 2);
    strict_1.default.deepEqual(Object.keys(first.index.files).sort(), ["src/a.rs", "src/b.rs"]);
    const second = await refreshIndex(deps, "/ws", settings);
    strict_1.default.equal(second.changedFiles, 0);
    strict_1.default.equal(second.reusedFiles, 2);
    strict_1.default.equal(deps.reads.length, 2);
    tree.set("src/a.rs", { content: "pub fn alpha() {}\npub fn gamma() {}\n", lastModified: "t2" });
    tree.delete("src/b.rs");
    const third = await refreshIndex(deps, "/ws", settings);
    strict_1.default.equal(third.changedFiles, 1);
    strict_1.default.equal(third.removedFiles, 1);
    strict_1.default.deepEqual(third.index.files["src/a.rs"].symbols.map((s) => s.name), ["alpha", "gamma"]);
    const forced = await refreshIndex(deps, "/ws", settings, true);
    strict_1.default.equal(forced.changedFiles, 1);
    strict_1.default.equal(forced.reusedFiles, 0);
    const limited = await refreshIndex(fakeDeps(tree), "/ws", { ...settings, repoMapMaxFiles: 0 });
    strict_1.default.equal(limited.index.truncatedByLimit, false);
    const summaries = await listIndexSummaries(deps);
    strict_1.default.equal(summaries.length, 1);
    strict_1.default.equal(summaries[0].symbols, 2);
    strict_1.default.ok(summaries[0].bytes > 0);
    strict_1.default.equal(await clearIndexes(deps, "/ws"), 1);
    strict_1.default.equal((await listIndexSummaries(deps)).length, 0);
});
(0, node_test_1.test)("map generation respects the token budget in tiers", async () => {
    const tree = new Map();
    for (let i = 0; i < 30; i++) {
        tree.set(`src/mod${i}.rs`, {
            content: `pub struct Thing${i} {}\npub fn make${i}() {}\nfn helper${i}() {}\n`,
            lastModified: "t1",
        });
    }
    const deps = fakeDeps(tree);
    const { index } = await refreshIndex(deps, "/ws", { ...DEFAULT_SETTINGS });
    const full = generateRepoMap(index, 0);
    strict_1.default.ok(full.includes("Thing0"));
    strict_1.default.ok(estimateTokens(full) > 100);
    const budgeted = generateRepoMap(index, 400);
    strict_1.default.ok(budgeted.length <= 400, `budgeted map is ${budgeted.length} chars`);
    const tiny = generateRepoMap(index, 120);
    strict_1.default.ok(tiny.length <= 160, `tiny map is ${tiny.length} chars`);
});
(0, node_test_1.test)("symbol search ranks definitions and approximates callees", async () => {
    const tree = new Map([
        ["src/a.rs", { content: "pub fn alpha() {}\npub fn alphabet() {}\n", lastModified: "t1" }],
        ["src/b.rs", { content: "pub fn beta() {\n    alpha();\n}\n", lastModified: "t1" }],
    ]);
    const deps = fakeDeps(tree);
    const { index } = await refreshIndex(deps, "/ws", { ...DEFAULT_SETTINGS });
    const definitions = findDefinitions(index, "alpha", 20);
    strict_1.default.equal(definitions[0].symbol.name, "alpha");
    strict_1.default.equal(definitions[0].match, "exact");
    strict_1.default.equal(definitions[1].symbol.name, "alphabet");
    const beta = findDefinitions(index, "beta", 5)[0];
    strict_1.default.deepEqual(approximateCallees(index, beta, ["    alpha();", "}"]), ["alpha"]);
});
