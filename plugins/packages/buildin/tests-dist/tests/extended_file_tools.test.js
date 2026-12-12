"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const completed = [];
const calls = [];
const fakeMounts = [
    { name: "MyDrive", vfsPath: "/virtual/android/documents/aaa", backend: "android_documents", namespace: "/virtual/android/documents" },
    { name: "Photos", vfsPath: "/virtual/android/documents/bbb", backend: "android_documents", namespace: "/virtual/android/documents" },
];
const fakeFiles = {
    listMounts: async () => {
        calls.push({ name: "listMounts", args: [] });
        return { mounts: fakeMounts };
    },
    exists: async (path) => {
        calls.push({ name: "exists", args: [path] });
        return { path, exists: true, isDirectory: false, size: 12 };
    },
    move: async (source, destination) => {
        calls.push({ name: "move", args: [source, destination] });
        return { operation: "move", path: source, successful: true, details: `Moved ${source} to ${destination}` };
    },
    copy: async (source, destination, recursive) => {
        calls.push({ name: "copy", args: [source, destination, recursive] });
        return { operation: "copy", path: source, successful: true, details: `Copied ${source} to ${destination}` };
    },
    info: async (path) => {
        calls.push({ name: "info", args: [path] });
        return { path, exists: true, fileType: "file", size: 12, permissions: "rw-r--r--", owner: "user", group: "user", lastModified: "2026-12-10", rawStatOutput: "" };
    },
    zip: async (source, destination, includeRoot) => {
        calls.push({ name: "zip", args: [source, destination, includeRoot] });
        return { operation: "zip", path: source, successful: true, details: `Zipped ${source} to ${destination}` };
    },
    unzip: async (source, destination) => {
        calls.push({ name: "unzip", args: [source, destination] });
        return { operation: "unzip", path: source, successful: true, details: `Unzipped ${source} to ${destination}` };
    },
    open: async (path) => {
        calls.push({ name: "open", args: [path] });
        return { operation: "open", path, successful: true, details: `Opened ${path}` };
    },
    share: async (path, title) => {
        calls.push({ name: "share", args: [path, title] });
        return { operation: "share", path, successful: true, details: `Shared ${path}` };
    },
};
const g = globalThis;
g.Tools = { Files: fakeFiles };
g.complete = (result) => {
    completed.push(result);
};
// The compiled package lives next to the compiled test file in tests-dist.
const tools = require("../extended_file_tools.js");
async function call(name, params) {
    completed.length = 0;
    calls.length = 0;
    await tools[name](params);
    strict_1.default.equal(completed.length, 1, `${name} must complete exactly once`);
    return completed[0];
}
(0, node_test_1.test)("main reports the package as loaded", async () => {
    const result = await call("main");
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.message, "Extended file tools package loaded (no destructive tests run)");
});
(0, node_test_1.test)("all eight Operit 1 tools are exported", () => {
    for (const name of ["file_exists", "move_file", "copy_file", "file_info", "zip_files", "unzip_files", "open_file", "share_file", "main"]) {
        strict_1.default.equal(typeof tools[name], "function", `${name} must be exported`);
    }
});
(0, node_test_1.test)("move_file moves inside one environment and reports the host result", async () => {
    const result = await call("move_file", { source: "/a/file.txt", destination: "/b/file.txt" });
    strict_1.default.equal(result.success, true);
    strict_1.default.deepEqual(calls, [{ name: "move", args: ["/a/file.txt", "/b/file.txt"] }]);
});
(0, node_test_1.test)("copy_file passes recursive through and reports the host result", async () => {
    const result = await call("copy_file", { source: "/a/dir", destination: "/b/dir", recursive: true });
    strict_1.default.equal(result.success, true);
    strict_1.default.deepEqual(calls, [{ name: "copy", args: ["/a/dir", "/b/dir", true] }]);
});
(0, node_test_1.test)("file_info returns the host info record", async () => {
    const result = await call("file_info", { path: "/a/file.txt" });
    strict_1.default.equal(result.success, true);
    const data = result.data;
    strict_1.default.equal(data.fileType, "file");
    strict_1.default.equal(data.size, 12);
    strict_1.default.deepEqual(calls, [{ name: "info", args: ["/a/file.txt"] }]);
});
(0, node_test_1.test)("linux environment maps plain paths under /virtual/linux", async () => {
    await call("file_exists", { path: "/home/user/file.txt", environment: "linux" });
    strict_1.default.deepEqual(calls, [{ name: "exists", args: ["/virtual/linux/home/user/file.txt"] }]);
    await call("zip_files", { source: "/home/user/dir", destination: "/home/user/out.zip", environment: "linux", include_root_directory: false });
    strict_1.default.deepEqual(calls, [{ name: "zip", args: ["/virtual/linux/home/user/dir", "/virtual/linux/home/user/out.zip", false] }]);
    await call("unzip_files", { source: "/home/user/in.zip", destination: "/home/user/out", environment: "linux" });
    strict_1.default.deepEqual(calls, [{ name: "unzip", args: ["/virtual/linux/home/user/in.zip", "/virtual/linux/home/user/out"] }]);
});
(0, node_test_1.test)("android environment leaves paths unchanged, and qualified VFS paths are used as given", async () => {
    await call("file_exists", { path: "/sdcard/Download/x.txt", environment: "android" });
    strict_1.default.deepEqual(calls, [{ name: "exists", args: ["/sdcard/Download/x.txt"] }]);
    await call("file_exists", { path: "/virtual/linux/home/user/x.txt", environment: "linux" });
    strict_1.default.deepEqual(calls, [{ name: "exists", args: ["/virtual/linux/home/user/x.txt"] }]);
});
(0, node_test_1.test)("copy_file resolves each side in its own environment for cross-environment copies", async () => {
    const result = await call("copy_file", {
        source: "/home/user/file.txt",
        destination: "/sdcard/Download/file.txt",
        source_environment: "linux",
        dest_environment: "android",
    });
    strict_1.default.equal(result.success, true);
    strict_1.default.deepEqual(calls, [{ name: "copy", args: ["/virtual/linux/home/user/file.txt", "/sdcard/Download/file.txt", false] }]);
});
(0, node_test_1.test)("an unknown environment fails with a clear message and never touches the host", async () => {
    const result = await call("move_file", { source: "/a", destination: "/b", environment: "windows" });
    strict_1.default.equal(result.success, false);
    strict_1.default.match(String(result.message), /Invalid environment: expected "android", "linux", or "repo:<repositoryName>"/);
    strict_1.default.equal(calls.length, 0);
});
(0, node_test_1.test)("repo: environment resolves paths under the named mount", async () => {
    await call("file_exists", { path: "/work/index.html", environment: "repo:MyDrive" });
    strict_1.default.deepEqual(calls, [
        { name: "listMounts", args: [] },
        { name: "exists", args: ["/virtual/android/documents/aaa/work/index.html"] },
    ]);
    await call("file_exists", { path: "/", environment: "repo:Photos" });
    // The mount catalog is loaded once and cached for the package lifetime.
    strict_1.default.deepEqual(calls, [
        { name: "exists", args: ["/virtual/android/documents/bbb"] },
    ]);
});
(0, node_test_1.test)("repo: name matching is case-insensitive and the mount list is loaded once", async () => {
    await call("copy_file", {
        source: "/a.txt",
        destination: "/b.txt",
        source_environment: "repo:mydrive",
        dest_environment: "repo:Photos",
    });
    // The mount catalog is cached from the earlier repo: test, so no
    // listMounts call is made here; the name still matches case-insensitively.
    strict_1.default.deepEqual(calls, [
        { name: "copy", args: ["/virtual/android/documents/aaa/a.txt", "/virtual/android/documents/bbb/b.txt", false] },
    ]);
});
(0, node_test_1.test)("copy_file rejects a repository to Linux copy with the Operit 1 error and never touches the host", async () => {
    const toLinux = await call("copy_file", {
        source: "/a.txt",
        destination: "/b.txt",
        source_environment: "repo:MyDrive",
        dest_environment: "linux",
    });
    strict_1.default.equal(toLinux.success, false);
    strict_1.default.equal(String(toLinux.message), "Error: Repository environment cannot be used with linux environment");
    strict_1.default.equal(calls.length, 0);
    const fromLinux = await call("copy_file", {
        source: "/a.txt",
        destination: "/b.txt",
        source_environment: "linux",
        dest_environment: "repo:Photos",
    });
    strict_1.default.equal(fromLinux.success, false);
    strict_1.default.equal(String(fromLinux.message), "Error: Repository environment cannot be used with linux environment");
    strict_1.default.equal(calls.length, 0);
});
(0, node_test_1.test)("copy_file still copies between a repository and Android in both directions", async () => {
    const toAndroid = await call("copy_file", {
        source: "/a.txt",
        destination: "/sdcard/Download/a.txt",
        source_environment: "repo:MyDrive",
        dest_environment: "android",
    });
    strict_1.default.equal(toAndroid.success, true);
    strict_1.default.deepEqual(calls, [
        { name: "copy", args: ["/virtual/android/documents/aaa/a.txt", "/sdcard/Download/a.txt", false] },
    ]);
    const fromAndroid = await call("copy_file", {
        source: "/sdcard/Download/b.txt",
        destination: "/b.txt",
        source_environment: "android",
        dest_environment: "repo:Photos",
    });
    strict_1.default.equal(fromAndroid.success, true);
    strict_1.default.deepEqual(calls, [
        { name: "copy", args: ["/sdcard/Download/b.txt", "/virtual/android/documents/bbb/b.txt", false] },
    ]);
});
(0, node_test_1.test)("an unknown repository fails with a clear message and never touches the host files", async () => {
    const result = await call("file_exists", { path: "/a.txt", environment: "repo:Missing" });
    strict_1.default.equal(result.success, false);
    strict_1.default.match(String(result.message), /Unknown repository "Missing"/);
    // The mount catalog is cached from earlier repo: tests, so no host call
    // is made at all for the missing repository.
    strict_1.default.deepEqual(calls, []);
});
(0, node_test_1.test)("an empty repository name fails with a clear message", async () => {
    const result = await call("file_exists", { path: "/a.txt", environment: "repo:" });
    strict_1.default.equal(result.success, false);
    strict_1.default.match(String(result.message), /Invalid environment: expected "android", "linux", or "repo:<repositoryName>"/);
    strict_1.default.equal(calls.length, 0);
});
(0, node_test_1.test)("open_file and share_file refuse the Linux environment, matching Operit 1", async () => {
    const opened = await call("open_file", { path: "/home/user/file.txt", environment: "linux" });
    strict_1.default.equal(opened.success, false);
    strict_1.default.match(String(opened.message), /not supported in Linux environment/);
    const shared = await call("share_file", { path: "/home/user/file.txt", environment: "linux" });
    strict_1.default.equal(shared.success, false);
    strict_1.default.match(String(shared.message), /not supported in Linux environment/);
    strict_1.default.equal(calls.length, 0);
});
(0, node_test_1.test)("open_file and share_file work in the Android environment", async () => {
    const opened = await call("open_file", { path: "/sdcard/Download/x.pdf" });
    strict_1.default.equal(opened.success, true);
    strict_1.default.deepEqual(calls, [{ name: "open", args: ["/sdcard/Download/x.pdf"] }]);
    const shared = await call("share_file", { path: "/sdcard/Download/x.pdf", title: "Report" });
    strict_1.default.equal(shared.success, true);
    strict_1.default.deepEqual(calls, [{ name: "share", args: ["/sdcard/Download/x.pdf", "Report"] }]);
});
