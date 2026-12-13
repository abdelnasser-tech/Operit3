import { test } from "node:test";
import assert from "node:assert/strict";

import { defaultCodeRunnerConfig, normalizeCodeRunnerConfig, type CodeRunnerConfig } from "../src/config.js";
import * as runner from "../src/runner.js";
import type { ExecResult, RunnerDeps } from "../src/runner.js";

function fakeDeps(
  handler: (command: string) => Partial<ExecResult> = () => ({}),
  configOverrides: Partial<CodeRunnerConfig> = {},
): { deps: RunnerDeps; commands: string[] } {
  const commands: string[] = [];
  let tick = 1000;
  const deps: RunnerDeps = {
    config: { ...defaultCodeRunnerConfig(), ...configOverrides },
    exec: async (command) => {
      commands.push(command);
      const r = handler(command);
      return { output: r.output ?? "", exitCode: r.exitCode ?? 0, timedOut: r.timedOut };
    },
    readFile: async (path) => `content of ${path}`,
    now: () => tick++,
    random: () => 0.5,
  };
  return { deps, commands };
}

test("config defaults keep Operit 1 flags, mirror off, clamps apply", () => {
  const cfg = defaultCodeRunnerConfig();
  assert.equal(cfg.cargoFlags, "--release");
  assert.equal(cfg.cCompileFlags, "-O3 -march=native -fopenmp");
  assert.equal(cfg.cargoMirror, "none");
  assert.equal(cfg.nodeWorkspaceDir, "$HOME/.code_runner/node");
  const normalized = normalizeCodeRunnerConfig({
    timeoutMs: 1, maxOutputChars: 99999999, cargoMirror: "bogus",
    nodePackageManager: "npm", cargoFlags: "",
  });
  assert.equal(normalized.timeoutMs, 1000);
  assert.equal(normalized.maxOutputChars, 1000000);
  assert.equal(normalized.cargoMirror, "none");
  assert.equal(normalized.nodePackageManager, "npm");
  assert.equal(normalized.cargoFlags, "");
});

test("shell quoting, pipe args, and base64 file writes are collision-proof", () => {
  assert.equal(runner.shellQuote("a'b"), "'a'\\''b'");
  assert.equal(runner.pipeArgs("arg1|arg with space|--name=alice"), "'arg1' 'arg with space' '--name=alice'");
  assert.equal(runner.pipeArgs(""), "");
  const script = "echo start\nEOF\necho 'quoted' $HOME `whoami`";
  const command = runner.writeFileCommand("/tmp/x.sh", script);
  assert.ok(!command.includes("EOF\n"));
  const encoded = command.match(/printf %s '([^']+)'/)?.[1] ?? "";
  const decoded = Buffer.from(encoded, "base64").toString("utf8");
  assert.equal(decoded, script);
  assert.deepEqual(runner.packageList("axios| lodash |@types/node", "t"), ["axios", "lodash", "@types/node"]);
  assert.throws(() => runner.packageList("", "install_node_packages"), /separated by \|/);
});

test("in-process JavaScript captures console, return value, and promises", async () => {
  assert.equal(
    await runner.executeJavaScript("console.log('hi', 42); return 'done';"),
    "hi 42\nReturn value: done");
  assert.equal(await runner.executeJavaScript("console.warn('careful')"), "WARN: careful");
  assert.equal(
    await runner.executeJavaScript("return Promise.resolve(7);"),
    "Return value: 7");
  assert.equal(await runner.executeJavaScript("const x = 1;"), "(No output from console.log or return value)");
  await assert.rejects(
    runner.executeJavaScript("console.log('before'); throw new Error('boom');"),
    /Script execution failed: boom\n\nLogs before error:\nbefore/);
});

test("exit code decides success, error-looking output is not failure", async () => {
  const { deps, commands } = fakeDeps((command) => {
    if (command.includes("--version")) return { output: "v20.0.0" };
    if (command.includes("mkdir")) return {};
    return { output: "0 failed, no error: all good", exitCode: 0 };
  });
  const result = await runner.runJavascriptNode(deps, { script: "console.log('x')" });
  assert.equal(result.exitCode, 0);
  assert.ok(result.output.includes("0 failed"));
  assert.ok(commands.some((c) => c.includes("NODE_PATH=$HOME/.code_runner/node/node_modules")));
});

test("python run uses the venv, quotes args, feeds stdin, cleans up", async () => {
  const { deps, commands } = fakeDeps((command) => {
    if (command.includes("[ -x")) return { output: "OK" };
    return { output: "hello" };
  });
  const result = await runner.runPython(deps, {
    script: "import sys; print(sys.argv)",
    script_args: "a b|--name=alice",
    stdin: "input text",
    python_flags: "-u",
  });
  assert.equal(result.output, "hello");
  const run = commands.find((c) => c.includes("/bin/python -u"));
  assert.ok(run, commands.join("\n"));
  assert.ok(run?.startsWith("printf %s 'input text' | "));
  assert.ok(run?.includes("'a b' '--name=alice'"));
  assert.ok(commands.some((c) => c.startsWith("rm -rf")));
  const scriptPaths = commands.filter((c) => c.includes("temp_script_"));
  assert.ok(scriptPaths.length >= 1);
});

test("temp names are unique across calls", async () => {
  const { deps, commands } = fakeDeps((command) =>
    command.includes("[ -x") ? { output: "OK" } : { output: "" });
  await runner.runPython(deps, { script: "print(1)" });
  await runner.runPython(deps, { script: "print(2)" });
  const writes = commands.filter((c) => c.includes("base64 -d"));
  assert.equal(writes.length, 2);
  assert.notEqual(writes[0], writes[1]);
});

test("installers quote package names and honor manager and upgrade", async () => {
  const node = fakeDeps((command) => command.includes("--version") ? { output: "v20" } : { output: "added" });
  await runner.installNodePackages(node.deps, { packages: "axios|lodash@^4", save_dev: true });
  assert.ok(node.commands.some((c) => c.includes("pnpm add -D 'axios' 'lodash@^4'")));
  const npm = fakeDeps((command) => command.includes("--version") ? { output: "v20" } : { output: "added" });
  await runner.installNodePackages(npm.deps, { packages: "axios", package_manager: "npm" });
  assert.ok(npm.commands.some((c) => c.includes("npm install --save 'axios'")));
  await assert.rejects(
    runner.installNodePackages(npm.deps, { packages: "x", package_manager: "bogus" }),
    /package_manager must be/);

  const py = fakeDeps((command) => command.includes("[ -x") ? { output: "OK" } : { output: "installed" });
  await runner.installPythonPackages(py.deps, { packages: "numpy|pydantic==2.*", upgrade: true });
  assert.ok(py.commands.some((c) => c.includes("-m pip install -U 'numpy' 'pydantic==2.*'")));
});

test("missing interpreters produce install instructions, not raw shell noise", async () => {
  const { deps } = fakeDeps(() => ({ output: "node: command not found", exitCode: 127 }));
  await assert.rejects(runner.runJavascriptNode(deps, { script: "1" }), /Node\.js is not available/);
  const py = fakeDeps((command) => command.includes("[ -x")
    ? { output: "NO" }
    : { output: "python3: command not found", exitCode: 127 });
  await assert.rejects(runner.runPython(py.deps, { script: "print(1)" }), /Could not create Python venv/);
});

test("rust honors empty cargo_flags as debug and mirror settings", async () => {
  const make = (overrides: Partial<CodeRunnerConfig>) => fakeDeps((command) => {
    if (command.includes("rustc --version")) return { output: "rustc 1.80" };
    return { output: "Rust OK" };
  }, overrides);
  const release = make({});
  await runner.runRust(release.deps, { script: "fn main() {}" });
  assert.ok(release.commands.some((c) => c.includes("cargo' build --release") || c.includes("cargo build --release")));
  assert.ok(release.commands.some((c) => c.includes("/target/release/temp_rust_script")));
  assert.ok(!release.commands.some((c) => c.includes("mirrors.ustc")));

  const debug = make({});
  await runner.runRust(debug.deps, { script: "fn main() {}", cargo_flags: "" });
  assert.ok(debug.commands.some((c) => c.includes("/target/debug/temp_rust_script")));

  const mirror = make({ cargoMirror: "ustc" });
  await runner.runRust(mirror.deps, { script: "fn main() {}" });
  assert.ok(mirror.commands.some((c) => c.includes("mirrors.ustc.edu.cn/crates.io-index")));

  assert.throws(() => runner.cargoMirrorEnv({ ...defaultCodeRunnerConfig(), cargoMirror: "custom" }),
    /cargo_mirror_index is empty/);
});

test("go, c, and cpp compile then run, compile failure stops", async () => {
  const ok = fakeDeps(() => ({ output: "ran" }));
  const go = await runner.runGo(ok.deps, { script: "package main", script_args: "x" });
  assert.equal(go.output, "ran");
  assert.ok(ok.commands.some((c) => c.includes("'go' build") && c.includes("-o main main.go")));
  const c = await runner.runC(ok.deps, { script: "int main(){}" });
  assert.equal(c.exitCode, 0);
  assert.ok(ok.commands.some((cmd) => cmd.includes("'gcc' -O3 -march=native -fopenmp")));
  await runner.runCpp(ok.deps, { script: "int main(){}", compile_flags: "-O0 -g" });
  assert.ok(ok.commands.some((cmd) => cmd.includes("'g++' -O0 -g")));

  const bad = fakeDeps((command) => command.includes("build")
    ? { output: "syntax error", exitCode: 1 }
    : { output: "" });
  await assert.rejects(runner.runGo(bad.deps, { script: "broken" }), /Go compilation failed:\nsyntax error/);
});

test("file variants check existence and quote paths with spaces", async () => {
  const missing = fakeDeps((command) => command.startsWith("test -f")
    ? { exitCode: 1 }
    : { output: "OK" });
  await assert.rejects(
    runner.runPythonFile(missing.deps, { file_path: "/tmp/no such.py" }),
    /Python file does not exist/);
  assert.ok(missing.commands[0].includes("'/tmp/no such.py'"));

  const { deps, commands } = fakeDeps((command) => {
    if (command.includes("[ -x")) return { output: "OK" };
    return { output: "done" };
  });
  await runner.runRubyFile(deps, { file_path: "/tmp/my script.rb" });
  assert.ok(commands.some((c) => c.includes("'ruby'") && c.includes("'/tmp/my script.rb'")));
});

test("output cap truncates with a marker, env and cwd are applied", async () => {
  const { deps, commands } = fakeDeps((command) => {
    if (command.includes("[ -x")) return { output: "OK" };
    return { output: "x".repeat(5000) };
  }, { maxOutputChars: 1000 });
  const result = await runner.runPython(deps, {
    script: "print('x')",
    working_directory: "/tmp/work dir",
    env: { FOO: "bar baz" },
  });
  assert.equal(result.truncated, true);
  assert.ok(result.output.includes("[output truncated at 1000 characters"));
  const run = commands.find((c) => c.includes("/bin/python") && c.includes("temp_script"));
  assert.ok(run?.startsWith("cd '/tmp/work dir' && FOO='bar baz' "));
  await assert.rejects(
    runner.runPython(deps, { script: "print(1)", env: { "BAD-NAME": "x" } }),
    /Invalid environment variable name/);
});

test("self-test reports installed, failed, and missing languages separately", async () => {
  const { deps } = fakeDeps((command) => {
    if (command.includes("ruby") && command.includes("--version")) return { output: "not found", exitCode: 127 };
    if (command.includes("--version") || command.includes("go' version") || command.includes("rustc")) return { output: "version 1" };
    if (command.includes("[ -x")) return { output: "OK" };
    if (command.includes("base64 -d")) {
      if (command.includes("temp_script_node")) return {};
      return {};
    }
    if (command.includes("node_modules")) return { output: "Node OK" };
    if (command.includes("/bin/python")) return { output: "Python OK" };
    if (command.includes("main.go") || command.includes("go' build")) return { output: "" };
    if (command.includes("/main")) return { output: "Go OK" };
    if (command.includes("cargo")) return { output: "" };
    if (command.includes("temp_rust_script")) return { output: "Rust OK" };
    if (command.includes("temp_c_exec") || command.includes("temp_cpp_exec")) {
      return command.includes("-o") ? { output: "" } : { output: command.includes("cpp") ? "C++ OK" : "C OK" };
    }
    return { output: "" };
  });
  const result = await runner.codeRunnerSelfTest(deps, { languages: "javascript,python,ruby" });
  const checks = result.checks as runner.LanguageCheck[];
  assert.equal(checks.length, 3);
  assert.equal(checks.find((c) => c.language === "javascript")?.ran, true);
  assert.equal(checks.find((c) => c.language === "python")?.ran, true);
  const ruby = checks.find((c) => c.language === "ruby");
  assert.equal(ruby?.available, false);
  assert.equal(result.success, true);
});
