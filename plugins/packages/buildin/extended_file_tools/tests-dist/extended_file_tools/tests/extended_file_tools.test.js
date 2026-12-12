"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const here = __dirname;
// The compiled test lives in tests-dist/extended_file_tools/tests/; the
// flat source lives four levels up, in plugins/packages/buildin/.
const sourceDir = node_path_1.default.resolve(here, "..", "..", "..", "..");
const flatSourcePath = node_path_1.default.join(sourceDir, "extended_file_tools.ts");
function readMetadata() {
    const source = node_fs_1.default.readFileSync(flatSourcePath, "utf8");
    const match = source.match(/\/\* METADATA\n([\s\S]*?)\*\//);
    strict_1.default.ok(match, "METADATA comment missing from extended_file_tools.ts");
    return JSON.parse(match[1]);
}
function paramNames(decl) {
    return (decl.parameters ?? []).map((param) => param.name);
}
function requiredParams(decl) {
    return (decl.parameters ?? []).filter((param) => param.required).map((param) => param.name);
}
function makeFakeFiles() {
    const calls = [];
    return {
        calls,
        existsResult: { path: "", exists: true, isDirectory: false, size: 0 },
        operationResult: { operation: "", path: "", successful: true, details: "ok" },
        infoResult: { path: "", exists: true, fileType: "file", size: 0 },
    };
}
function installFakeRuntime(fake) {
    const completed = [];
    const files = {
        listMounts: async () => {
            fake.calls.push({ method: "listMounts", args: [] });
            return { mounts: [{ name: "my-docs", vfsPath: "/virtual/android/documents/my-docs", backend: "android_documents", namespace: "/virtual/android/documents" }] };
        },
        exists: async (p) => {
            fake.calls.push({ method: "exists", args: [p] });
            return { ...fake.existsResult, path: p };
        },
        move: async (s, d) => {
            fake.calls.push({ method: "move", args: [s, d] });
            return { ...fake.operationResult, operation: "move", path: s };
        },
        copy: async (s, d, recursive) => {
            fake.calls.push({ method: "copy", args: [s, d, recursive] });
            return { ...fake.operationResult, operation: "copy", path: s };
        },
        info: async (p) => {
            fake.calls.push({ method: "info", args: [p] });
            return { ...fake.infoResult, path: p };
        },
        zip: async (s, d, includeRoot) => {
            fake.calls.push({ method: "zip", args: [s, d, includeRoot] });
            return { ...fake.operationResult, operation: "zip", path: s };
        },
        unzip: async (s, d) => {
            fake.calls.push({ method: "unzip", args: [s, d] });
            return { ...fake.operationResult, operation: "unzip", path: s };
        },
        open: async (p) => {
            fake.calls.push({ method: "open", args: [p] });
            return { ...fake.operationResult, operation: "open", path: p };
        },
        share: async (p, title) => {
            fake.calls.push({ method: "share", args: [p, title] });
            return { ...fake.operationResult, operation: "share", path: p };
        },
    };
    globalThis.Tools = { Files: files };
    globalThis.complete = (value) => {
        completed.push(value);
    };
    return { completed };
}
function loadPackage() {
    return require("../../extended_file_tools.js");
}
(0, node_test_1.test)("metadata declares all eight Operit 1 tools", () => {
    const metadata = readMetadata();
    strict_1.default.deepEqual(metadata.tools.map((tool) => tool.name), ["file_exists", "move_file", "copy_file", "file_info", "zip_files", "unzip_files", "open_file", "share_file"]);
});
(0, node_test_1.test)("metadata gives every tool the Operit 1 environment parameter", () => {
    const metadata = readMetadata();
    for (const tool of metadata.tools) {
        if (tool.name === "copy_file") {
            strict_1.default.deepEqual(paramNames(tool), ["source", "destination", "recursive", "source_environment", "dest_environment"]);
            strict_1.default.deepEqual(requiredParams(tool), ["source", "destination"]);
        }
        else {
            strict_1.default.ok(paramNames(tool).includes("environment"), `${tool.name} is missing the environment parameter`);
        }
    }
    const zip = metadata.tools.find((tool) => tool.name === "zip_files");
    strict_1.default.deepEqual(paramNames(zip), ["source", "destination", "environment", "include_root_directory"]);
    const share = metadata.tools.find((tool) => tool.name === "share_file");
    strict_1.default.deepEqual(paramNames(share), ["path", "title", "environment"]);
});
(0, node_test_1.test)("file_exists passes android paths through and reports a missing file as failure", async () => {
    const fake = makeFakeFiles();
    fake.existsResult = { path: "", exists: false, isDirectory: false, size: 0 };
    const { completed } = installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.file_exists({ path: "/virtual/android/sdcard/a.txt", environment: "android" });
    strict_1.default.deepEqual(fake.calls, [{ method: "exists", args: ["/virtual/android/sdcard/a.txt"] }]);
    strict_1.default.equal(completed[0].success, false);
    strict_1.default.equal(completed[0].data.exists, false);
});
(0, node_test_1.test)("linux environment rewrites paths under /virtual/linux and leaves qualified paths alone", async () => {
    const fake = makeFakeFiles();
    const { completed } = installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.file_exists({ path: "/home/user/notes.txt", environment: "linux" });
    await pkg.file_exists({ path: "docs/readme.md", environment: "linux" });
    await pkg.file_exists({ path: "/virtual/linux/home/user/notes.txt", environment: "linux" });
    await pkg.file_exists({ path: "/virtual/android/sdcard/a.txt" });
    strict_1.default.deepEqual(fake.calls.map((call) => call.args[0]), [
        "/virtual/linux/home/user/notes.txt",
        "/virtual/linux/docs/readme.md",
        "/virtual/linux/home/user/notes.txt",
        "/virtual/android/sdcard/a.txt",
    ]);
    strict_1.default.equal(completed[0].success, true);
});
(0, node_test_1.test)("repo environment roots paths under the matching SAF tree", async () => {
    const fake = makeFakeFiles();
    installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.file_info({ path: "report.pdf", environment: "repo:my-docs" });
    await pkg.file_info({ path: "/archive.zip", environment: "repo:my-docs" });
    strict_1.default.deepEqual(fake.calls.filter((call) => call.method === "info").map((call) => call.args[0]), ["/virtual/android/documents/my-docs/report.pdf", "/virtual/android/documents/my-docs/archive.zip"]);
});
(0, node_test_1.test)("unknown environment is a hard error, not a silent Android fallback", async () => {
    const fake = makeFakeFiles();
    const { completed } = installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.file_exists({ path: "/home/user/x.txt", environment: "windows" });
    strict_1.default.equal(fake.calls.length, 0);
    strict_1.default.equal(completed[0].success, false);
    strict_1.default.match(String(completed[0].message), /Invalid environment/);
});
(0, node_test_1.test)("move_file moves in the requested environment", async () => {
    const fake = makeFakeFiles();
    installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.move_file({ source: "/home/user/a.txt", destination: "/home/user/b.txt", environment: "linux" });
    strict_1.default.deepEqual(fake.calls, [
        { method: "move", args: ["/virtual/linux/home/user/a.txt", "/virtual/linux/home/user/b.txt"] },
    ]);
});
(0, node_test_1.test)("copy_file defaults recursive to false and copies across environments per side", async () => {
    const fake = makeFakeFiles();
    installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.copy_file({ source: "/sdcard/a.txt", destination: "/home/user/a.txt", source_environment: "android", dest_environment: "linux" });
    await pkg.copy_file({ source: "/home/user/d", destination: "/home/user/e", source_environment: "linux", dest_environment: "linux", recursive: true });
    strict_1.default.deepEqual(fake.calls, [
        { method: "copy", args: ["/sdcard/a.txt", "/virtual/linux/home/user/a.txt", false] },
        { method: "copy", args: ["/virtual/linux/home/user/d", "/virtual/linux/home/user/e", true] },
    ]);
});
(0, node_test_1.test)("file_info returns host metadata for the translated path", async () => {
    const fake = makeFakeFiles();
    fake.infoResult = { path: "", exists: true, fileType: "file", size: 42 };
    const { completed } = installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.file_info({ path: "/home/user/a.txt", environment: "linux" });
    strict_1.default.deepEqual(fake.calls, [{ method: "info", args: ["/virtual/linux/home/user/a.txt"] }]);
    strict_1.default.equal(completed[0].success, true);
    strict_1.default.equal(completed[0].data.size, 42);
});
(0, node_test_1.test)("zip and unzip translate source and destination in the requested environment", async () => {
    const fake = makeFakeFiles();
    installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.zip_files({ source: "/home/user/project", destination: "/home/user/project.zip", environment: "linux", include_root_directory: false });
    await pkg.unzip_files({ source: "/home/user/a.zip", destination: "/home/user/out", environment: "linux" });
    strict_1.default.deepEqual(fake.calls, [
        { method: "zip", args: ["/virtual/linux/home/user/project", "/virtual/linux/home/user/project.zip", false] },
        { method: "unzip", args: ["/virtual/linux/home/user/a.zip", "/virtual/linux/home/user/out"] },
    ]);
});
(0, node_test_1.test)("open and share refuse the Linux environment with Operit 1's wording", async () => {
    const fake = makeFakeFiles();
    const { completed } = installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.open_file({ path: "/home/user/a.txt", environment: "linux" });
    await pkg.share_file({ path: "/home/user/a.txt", environment: "linux" });
    strict_1.default.equal(fake.calls.length, 0);
    strict_1.default.equal(completed[0].success, false);
    strict_1.default.match(String(completed[0].message), /Opening files is not supported in Linux environment/);
    strict_1.default.equal(completed[1].success, false);
    strict_1.default.match(String(completed[1].message), /File sharing is not supported in Linux environment/);
});
(0, node_test_1.test)("open and share work in the Android environment", async () => {
    const fake = makeFakeFiles();
    installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.open_file({ path: "/virtual/android/sdcard/a.txt" });
    await pkg.share_file({ path: "/virtual/android/sdcard/a.txt", title: "Notes" });
    strict_1.default.deepEqual(fake.calls, [
        { method: "open", args: ["/virtual/android/sdcard/a.txt"] },
        { method: "share", args: ["/virtual/android/sdcard/a.txt", "Notes"] },
    ]);
});
(0, node_test_1.test)("main reports one untested entry per tool, like Operit 1", async () => {
    const fake = makeFakeFiles();
    const { completed } = installFakeRuntime(fake);
    const pkg = loadPackage();
    await pkg.main();
    const results = completed[0].data.results;
    strict_1.default.deepEqual(results.map((entry) => entry.tool), ["file_exists", "move_file", "copy_file", "file_info", "zip_files", "unzip_files", "open_file", "share_file"]);
    strict_1.default.ok(results.every((entry) => entry.result.success === null));
});
