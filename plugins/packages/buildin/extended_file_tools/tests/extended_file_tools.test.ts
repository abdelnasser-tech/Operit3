import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

declare const require: (id: string) => any;
declare const __dirname: string;

const here = __dirname;
// The compiled test lives in tests-dist/extended_file_tools/tests/; the
// flat source lives four levels up, in plugins/packages/buildin/.
const sourceDir = path.resolve(here, "..", "..", "..", "..");
const flatSourcePath = path.join(sourceDir, "extended_file_tools.ts");

interface ToolParam {
  name: string;
  required?: boolean;
}

interface ToolDecl {
  name: string;
  parameters?: ToolParam[];
}

function readMetadata(): { tools: ToolDecl[] } {
  const source = fs.readFileSync(flatSourcePath, "utf8");
  const match = source.match(/\/\* METADATA\n([\s\S]*?)\*\//);
  assert.ok(match, "METADATA comment missing from extended_file_tools.ts");
  return JSON.parse(match[1]);
}

function paramNames(decl: ToolDecl): string[] {
  return (decl.parameters ?? []).map((param) => param.name);
}

function requiredParams(decl: ToolDecl): string[] {
  return (decl.parameters ?? []).filter((param) => param.required).map((param) => param.name);
}

interface FakeFiles {
  calls: { method: string; args: unknown[] }[];
  existsResult: { path: string; exists: boolean; isDirectory: boolean; size: number };
  operationResult: { operation: string; path: string; successful: boolean; details: string };
  infoResult: { path: string; exists: boolean; fileType: string; size: number };
}

function makeFakeFiles(): FakeFiles {
  const calls: { method: string; args: unknown[] }[] = [];
  return {
    calls,
    existsResult: { path: "", exists: true, isDirectory: false, size: 0 },
    operationResult: { operation: "", path: "", successful: true, details: "ok" },
    infoResult: { path: "", exists: true, fileType: "file", size: 0 },
  };
}

function installFakeRuntime(fake: FakeFiles): { completed: unknown[] } {
  const completed: unknown[] = [];
  const files = {
    listMounts: async () => {
      fake.calls.push({ method: "listMounts", args: [] });
      return { mounts: [{ name: "my-docs", vfsPath: "/virtual/android/documents/my-docs", backend: "android_documents", namespace: "/virtual/android/documents" }] };
    },
    exists: async (p: string) => {
      fake.calls.push({ method: "exists", args: [p] });
      return { ...fake.existsResult, path: p };
    },
    move: async (s: string, d: string) => {
      fake.calls.push({ method: "move", args: [s, d] });
      return { ...fake.operationResult, operation: "move", path: s };
    },
    copy: async (s: string, d: string, recursive?: boolean) => {
      fake.calls.push({ method: "copy", args: [s, d, recursive] });
      return { ...fake.operationResult, operation: "copy", path: s };
    },
    info: async (p: string) => {
      fake.calls.push({ method: "info", args: [p] });
      return { ...fake.infoResult, path: p };
    },
    zip: async (s: string, d: string, includeRoot?: boolean) => {
      fake.calls.push({ method: "zip", args: [s, d, includeRoot] });
      return { ...fake.operationResult, operation: "zip", path: s };
    },
    unzip: async (s: string, d: string) => {
      fake.calls.push({ method: "unzip", args: [s, d] });
      return { ...fake.operationResult, operation: "unzip", path: s };
    },
    open: async (p: string) => {
      fake.calls.push({ method: "open", args: [p] });
      return { ...fake.operationResult, operation: "open", path: p };
    },
    share: async (p: string, title?: string) => {
      fake.calls.push({ method: "share", args: [p, title] });
      return { ...fake.operationResult, operation: "share", path: p };
    },
  };
  (globalThis as any).Tools = { Files: files };
  (globalThis as any).complete = (value: unknown) => {
    completed.push(value);
  };
  return { completed };
}

function loadPackage(): any {
  return require("../../extended_file_tools.js");
}

test("metadata declares all eight Operit 1 tools", () => {
  const metadata = readMetadata();
  assert.deepEqual(
    metadata.tools.map((tool) => tool.name),
    ["file_exists", "move_file", "copy_file", "file_info", "zip_files", "unzip_files", "open_file", "share_file"],
  );
});

test("metadata gives every tool the Operit 1 environment parameter", () => {
  const metadata = readMetadata();
  for (const tool of metadata.tools) {
    if (tool.name === "copy_file") {
      assert.deepEqual(paramNames(tool), ["source", "destination", "recursive", "source_environment", "dest_environment"]);
      assert.deepEqual(requiredParams(tool), ["source", "destination"]);
    } else {
      assert.ok(paramNames(tool).includes("environment"), `${tool.name} is missing the environment parameter`);
    }
  }
  const zip = metadata.tools.find((tool) => tool.name === "zip_files")!;
  assert.deepEqual(paramNames(zip), ["source", "destination", "environment", "include_root_directory"]);
  const share = metadata.tools.find((tool) => tool.name === "share_file")!;
  assert.deepEqual(paramNames(share), ["path", "title", "environment"]);
});

test("file_exists passes android paths through and reports a missing file as failure", async () => {
  const fake = makeFakeFiles();
  fake.existsResult = { path: "", exists: false, isDirectory: false, size: 0 };
  const { completed } = installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.file_exists({ path: "/virtual/android/sdcard/a.txt", environment: "android" });
  assert.deepEqual(fake.calls, [{ method: "exists", args: ["/virtual/android/sdcard/a.txt"] }]);
  assert.equal((completed[0] as any).success, false);
  assert.equal((completed[0] as any).data.exists, false);
});

test("linux environment rewrites paths under /virtual/linux and leaves qualified paths alone", async () => {
  const fake = makeFakeFiles();
  const { completed } = installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.file_exists({ path: "/home/user/notes.txt", environment: "linux" });
  await pkg.file_exists({ path: "docs/readme.md", environment: "linux" });
  await pkg.file_exists({ path: "/virtual/linux/home/user/notes.txt", environment: "linux" });
  await pkg.file_exists({ path: "/virtual/android/sdcard/a.txt" });
  assert.deepEqual(
    fake.calls.map((call) => call.args[0]),
    [
      "/virtual/linux/home/user/notes.txt",
      "/virtual/linux/docs/readme.md",
      "/virtual/linux/home/user/notes.txt",
      "/virtual/android/sdcard/a.txt",
    ],
  );
  assert.equal((completed[0] as any).success, true);
});

test("repo environment roots paths under the matching SAF tree", async () => {
  const fake = makeFakeFiles();
  installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.file_info({ path: "report.pdf", environment: "repo:my-docs" });
  await pkg.file_info({ path: "/archive.zip", environment: "repo:my-docs" });
  assert.deepEqual(
    fake.calls.filter((call) => call.method === "info").map((call) => call.args[0]),
    ["/virtual/android/documents/my-docs/report.pdf", "/virtual/android/documents/my-docs/archive.zip"],
  );
});

test("unknown environment is a hard error, not a silent Android fallback", async () => {
  const fake = makeFakeFiles();
  const { completed } = installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.file_exists({ path: "/home/user/x.txt", environment: "windows" });
  assert.equal(fake.calls.length, 0);
  assert.equal((completed[0] as any).success, false);
  assert.match(String((completed[0] as any).message), /Invalid environment/);
});

test("move_file moves in the requested environment", async () => {
  const fake = makeFakeFiles();
  installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.move_file({ source: "/home/user/a.txt", destination: "/home/user/b.txt", environment: "linux" });
  assert.deepEqual(fake.calls, [
    { method: "move", args: ["/virtual/linux/home/user/a.txt", "/virtual/linux/home/user/b.txt"] },
  ]);
});

test("copy_file defaults recursive to false and copies across environments per side", async () => {
  const fake = makeFakeFiles();
  installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.copy_file({ source: "/sdcard/a.txt", destination: "/home/user/a.txt", source_environment: "android", dest_environment: "linux" });
  await pkg.copy_file({ source: "/home/user/d", destination: "/home/user/e", source_environment: "linux", dest_environment: "linux", recursive: true });
  assert.deepEqual(fake.calls, [
    { method: "copy", args: ["/sdcard/a.txt", "/virtual/linux/home/user/a.txt", false] },
    { method: "copy", args: ["/virtual/linux/home/user/d", "/virtual/linux/home/user/e", true] },
  ]);
});

test("file_info returns host metadata for the translated path", async () => {
  const fake = makeFakeFiles();
  fake.infoResult = { path: "", exists: true, fileType: "file", size: 42 };
  const { completed } = installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.file_info({ path: "/home/user/a.txt", environment: "linux" });
  assert.deepEqual(fake.calls, [{ method: "info", args: ["/virtual/linux/home/user/a.txt"] }]);
  assert.equal((completed[0] as any).success, true);
  assert.equal((completed[0] as any).data.size, 42);
});

test("zip and unzip translate source and destination in the requested environment", async () => {
  const fake = makeFakeFiles();
  installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.zip_files({ source: "/home/user/project", destination: "/home/user/project.zip", environment: "linux", include_root_directory: false });
  await pkg.unzip_files({ source: "/home/user/a.zip", destination: "/home/user/out", environment: "linux" });
  assert.deepEqual(fake.calls, [
    { method: "zip", args: ["/virtual/linux/home/user/project", "/virtual/linux/home/user/project.zip", false] },
    { method: "unzip", args: ["/virtual/linux/home/user/a.zip", "/virtual/linux/home/user/out"] },
  ]);
});

test("open and share refuse the Linux environment with Operit 1's wording", async () => {
  const fake = makeFakeFiles();
  const { completed } = installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.open_file({ path: "/home/user/a.txt", environment: "linux" });
  await pkg.share_file({ path: "/home/user/a.txt", environment: "linux" });
  assert.equal(fake.calls.length, 0);
  assert.equal((completed[0] as any).success, false);
  assert.match(String((completed[0] as any).message), /Opening files is not supported in Linux environment/);
  assert.equal((completed[1] as any).success, false);
  assert.match(String((completed[1] as any).message), /File sharing is not supported in Linux environment/);
});

test("open and share work in the Android environment", async () => {
  const fake = makeFakeFiles();
  installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.open_file({ path: "/virtual/android/sdcard/a.txt" });
  await pkg.share_file({ path: "/virtual/android/sdcard/a.txt", title: "Notes" });
  assert.deepEqual(fake.calls, [
    { method: "open", args: ["/virtual/android/sdcard/a.txt"] },
    { method: "share", args: ["/virtual/android/sdcard/a.txt", "Notes"] },
  ]);
});

test("main reports one untested entry per tool, like Operit 1", async () => {
  const fake = makeFakeFiles();
  const { completed } = installFakeRuntime(fake);
  const pkg = loadPackage();
  await pkg.main();
  const results = (completed[0] as any).data.results as { tool: string; result: { success: unknown } }[];
  assert.deepEqual(
    results.map((entry) => entry.tool),
    ["file_exists", "move_file", "copy_file", "file_info", "zip_files", "unzip_files", "open_file", "share_file"],
  );
  assert.ok(results.every((entry) => entry.result.success === null));
});
