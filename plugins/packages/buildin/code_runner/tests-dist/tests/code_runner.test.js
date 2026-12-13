"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const config_js_1 = require("../src/config.js");
const runner = __importStar(require("../src/runner.js"));
function fakeDeps(handler = () => ({}), configOverrides = {}) {
    const commands = [];
    let tick = 1000;
    const deps = {
        config: { ...(0, config_js_1.defaultCodeRunnerConfig)(), ...configOverrides },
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
(0, node_test_1.test)("config defaults keep Operit 1 flags, mirror off, clamps apply", () => {
    const cfg = (0, config_js_1.defaultCodeRunnerConfig)();
    strict_1.default.equal(cfg.cargoFlags, "--release");
    strict_1.default.equal(cfg.cCompileFlags, "-O3 -march=native -fopenmp");
    strict_1.default.equal(cfg.cargoMirror, "none");
    strict_1.default.equal(cfg.nodeWorkspaceDir, "$HOME/.code_runner/node");
    const normalized = (0, config_js_1.normalizeCodeRunnerConfig)({
        timeoutMs: 1, maxOutputChars: 99999999, cargoMirror: "bogus",
        nodePackageManager: "npm", cargoFlags: "",
    });
    strict_1.default.equal(normalized.timeoutMs, 1000);
    strict_1.default.equal(normalized.maxOutputChars, 1000000);
    strict_1.default.equal(normalized.cargoMirror, "none");
    strict_1.default.equal(normalized.nodePackageManager, "npm");
    strict_1.default.equal(normalized.cargoFlags, "");
});
(0, node_test_1.test)("shell quoting, pipe args, and base64 file writes are collision-proof", () => {
    strict_1.default.equal(runner.shellQuote("a'b"), "'a'\\''b'");
    strict_1.default.equal(runner.pipeArgs("arg1|arg with space|--name=alice"), "'arg1' 'arg with space' '--name=alice'");
    strict_1.default.equal(runner.pipeArgs(""), "");
    const script = "echo start\nEOF\necho 'quoted' $HOME `whoami`";
    const command = runner.writeFileCommand("/tmp/x.sh", script);
    strict_1.default.ok(!command.includes("EOF\n"));
    const encoded = command.match(/printf %s '([^']+)'/)?.[1] ?? "";
    const decoded = Buffer.from(encoded, "base64").toString("utf8");
    strict_1.default.equal(decoded, script);
    strict_1.default.deepEqual(runner.packageList("axios| lodash |@types/node", "t"), ["axios", "lodash", "@types/node"]);
    strict_1.default.throws(() => runner.packageList("", "install_node_packages"), /separated by \|/);
});
(0, node_test_1.test)("in-process JavaScript captures console, return value, and promises", async () => {
    strict_1.default.equal(await runner.executeJavaScript("console.log('hi', 42); return 'done';"), "hi 42\nReturn value: done");
    strict_1.default.equal(await runner.executeJavaScript("console.warn('careful')"), "WARN: careful");
    strict_1.default.equal(await runner.executeJavaScript("return Promise.resolve(7);"), "Return value: 7");
    strict_1.default.equal(await runner.executeJavaScript("const x = 1;"), "(No output from console.log or return value)");
    await strict_1.default.rejects(runner.executeJavaScript("console.log('before'); throw new Error('boom');"), /Script execution failed: boom\n\nLogs before error:\nbefore/);
});
(0, node_test_1.test)("exit code decides success, error-looking output is not failure", async () => {
    const { deps, commands } = fakeDeps((command) => {
        if (command.includes("--version"))
            return { output: "v20.0.0" };
        if (command.includes("mkdir"))
            return {};
        return { output: "0 failed, no error: all good", exitCode: 0 };
    });
    const result = await runner.runJavascriptNode(deps, { script: "console.log('x')" });
    strict_1.default.equal(result.exitCode, 0);
    strict_1.default.ok(result.output.includes("0 failed"));
    strict_1.default.ok(commands.some((c) => c.includes("NODE_PATH=$HOME/.code_runner/node/node_modules")));
});
(0, node_test_1.test)("python run uses the venv, quotes args, feeds stdin, cleans up", async () => {
    const { deps, commands } = fakeDeps((command) => {
        if (command.includes("[ -x"))
            return { output: "OK" };
        return { output: "hello" };
    });
    const result = await runner.runPython(deps, {
        script: "import sys; print(sys.argv)",
        script_args: "a b|--name=alice",
        stdin: "input text",
        python_flags: "-u",
    });
    strict_1.default.equal(result.output, "hello");
    const run = commands.find((c) => c.includes("/bin/python -u"));
    strict_1.default.ok(run, commands.join("\n"));
    strict_1.default.ok(run?.startsWith("printf %s 'input text' | "));
    strict_1.default.ok(run?.includes("'a b' '--name=alice'"));
    strict_1.default.ok(commands.some((c) => c.startsWith("rm -rf")));
    const scriptPaths = commands.filter((c) => c.includes("temp_script_"));
    strict_1.default.ok(scriptPaths.length >= 1);
});
(0, node_test_1.test)("temp names are unique across calls", async () => {
    const { deps, commands } = fakeDeps((command) => command.includes("[ -x") ? { output: "OK" } : { output: "" });
    await runner.runPython(deps, { script: "print(1)" });
    await runner.runPython(deps, { script: "print(2)" });
    const writes = commands.filter((c) => c.includes("base64 -d"));
    strict_1.default.equal(writes.length, 2);
    strict_1.default.notEqual(writes[0], writes[1]);
});
(0, node_test_1.test)("installers quote package names and honor manager and upgrade", async () => {
    const node = fakeDeps((command) => command.includes("--version") ? { output: "v20" } : { output: "added" });
    await runner.installNodePackages(node.deps, { packages: "axios|lodash@^4", save_dev: true });
    strict_1.default.ok(node.commands.some((c) => c.includes("pnpm add -D 'axios' 'lodash@^4'")));
    const npm = fakeDeps((command) => command.includes("--version") ? { output: "v20" } : { output: "added" });
    await runner.installNodePackages(npm.deps, { packages: "axios", package_manager: "npm" });
    strict_1.default.ok(npm.commands.some((c) => c.includes("npm install --save 'axios'")));
    await strict_1.default.rejects(runner.installNodePackages(npm.deps, { packages: "x", package_manager: "bogus" }), /package_manager must be/);
    const py = fakeDeps((command) => command.includes("[ -x") ? { output: "OK" } : { output: "installed" });
    await runner.installPythonPackages(py.deps, { packages: "numpy|pydantic==2.*", upgrade: true });
    strict_1.default.ok(py.commands.some((c) => c.includes("-m pip install -U 'numpy' 'pydantic==2.*'")));
});
(0, node_test_1.test)("missing interpreters produce install instructions, not raw shell noise", async () => {
    const { deps } = fakeDeps(() => ({ output: "node: command not found", exitCode: 127 }));
    await strict_1.default.rejects(runner.runJavascriptNode(deps, { script: "1" }), /Node\.js is not available/);
    const py = fakeDeps((command) => command.includes("[ -x")
        ? { output: "NO" }
        : { output: "python3: command not found", exitCode: 127 });
    await strict_1.default.rejects(runner.runPython(py.deps, { script: "print(1)" }), /Could not create Python venv/);
});
(0, node_test_1.test)("rust honors empty cargo_flags as debug and mirror settings", async () => {
    const make = (overrides) => fakeDeps((command) => {
        if (command.includes("rustc --version"))
            return { output: "rustc 1.80" };
        return { output: "Rust OK" };
    }, overrides);
    const release = make({});
    await runner.runRust(release.deps, { script: "fn main() {}" });
    strict_1.default.ok(release.commands.some((c) => c.includes("cargo' build --release") || c.includes("cargo build --release")));
    strict_1.default.ok(release.commands.some((c) => c.includes("/target/release/temp_rust_script")));
    strict_1.default.ok(!release.commands.some((c) => c.includes("mirrors.ustc")));
    const debug = make({});
    await runner.runRust(debug.deps, { script: "fn main() {}", cargo_flags: "" });
    strict_1.default.ok(debug.commands.some((c) => c.includes("/target/debug/temp_rust_script")));
    const mirror = make({ cargoMirror: "ustc" });
    await runner.runRust(mirror.deps, { script: "fn main() {}" });
    strict_1.default.ok(mirror.commands.some((c) => c.includes("mirrors.ustc.edu.cn/crates.io-index")));
    strict_1.default.throws(() => runner.cargoMirrorEnv({ ...(0, config_js_1.defaultCodeRunnerConfig)(), cargoMirror: "custom" }), /cargo_mirror_index is empty/);
});
(0, node_test_1.test)("go, c, and cpp compile then run, compile failure stops", async () => {
    const ok = fakeDeps(() => ({ output: "ran" }));
    const go = await runner.runGo(ok.deps, { script: "package main", script_args: "x" });
    strict_1.default.equal(go.output, "ran");
    strict_1.default.ok(ok.commands.some((c) => c.includes("'go' build") && c.includes("-o main main.go")));
    const c = await runner.runC(ok.deps, { script: "int main(){}" });
    strict_1.default.equal(c.exitCode, 0);
    strict_1.default.ok(ok.commands.some((cmd) => cmd.includes("'gcc' -O3 -march=native -fopenmp")));
    await runner.runCpp(ok.deps, { script: "int main(){}", compile_flags: "-O0 -g" });
    strict_1.default.ok(ok.commands.some((cmd) => cmd.includes("'g++' -O0 -g")));
    const bad = fakeDeps((command) => command.includes("build")
        ? { output: "syntax error", exitCode: 1 }
        : { output: "" });
    await strict_1.default.rejects(runner.runGo(bad.deps, { script: "broken" }), /Go compilation failed:\nsyntax error/);
});
(0, node_test_1.test)("file variants check existence and quote paths with spaces", async () => {
    const missing = fakeDeps((command) => command.startsWith("test -f")
        ? { exitCode: 1 }
        : { output: "OK" });
    await strict_1.default.rejects(runner.runPythonFile(missing.deps, { file_path: "/tmp/no such.py" }), /Python file does not exist/);
    strict_1.default.ok(missing.commands[0].includes("'/tmp/no such.py'"));
    const { deps, commands } = fakeDeps((command) => {
        if (command.includes("[ -x"))
            return { output: "OK" };
        return { output: "done" };
    });
    await runner.runRubyFile(deps, { file_path: "/tmp/my script.rb" });
    strict_1.default.ok(commands.some((c) => c.includes("'ruby'") && c.includes("'/tmp/my script.rb'")));
});
(0, node_test_1.test)("output cap truncates with a marker, env and cwd are applied", async () => {
    const { deps, commands } = fakeDeps((command) => {
        if (command.includes("[ -x"))
            return { output: "OK" };
        return { output: "x".repeat(5000) };
    }, { maxOutputChars: 1000 });
    const result = await runner.runPython(deps, {
        script: "print('x')",
        working_directory: "/tmp/work dir",
        env: { FOO: "bar baz" },
    });
    strict_1.default.equal(result.truncated, true);
    strict_1.default.ok(result.output.includes("[output truncated at 1000 characters"));
    const run = commands.find((c) => c.includes("/bin/python") && c.includes("temp_script"));
    strict_1.default.ok(run?.startsWith("cd '/tmp/work dir' && FOO='bar baz' "));
    await strict_1.default.rejects(runner.runPython(deps, { script: "print(1)", env: { "BAD-NAME": "x" } }), /Invalid environment variable name/);
});
(0, node_test_1.test)("self-test reports installed, failed, and missing languages separately", async () => {
    const { deps } = fakeDeps((command) => {
        if (command.includes("ruby") && command.includes("--version"))
            return { output: "not found", exitCode: 127 };
        if (command.includes("--version") || command.includes("go' version") || command.includes("rustc"))
            return { output: "version 1" };
        if (command.includes("[ -x"))
            return { output: "OK" };
        if (command.includes("base64 -d")) {
            if (command.includes("temp_script_node"))
                return {};
            return {};
        }
        if (command.includes("node_modules"))
            return { output: "Node OK" };
        if (command.includes("/bin/python"))
            return { output: "Python OK" };
        if (command.includes("main.go") || command.includes("go' build"))
            return { output: "" };
        if (command.includes("/main"))
            return { output: "Go OK" };
        if (command.includes("cargo"))
            return { output: "" };
        if (command.includes("temp_rust_script"))
            return { output: "Rust OK" };
        if (command.includes("temp_c_exec") || command.includes("temp_cpp_exec")) {
            return command.includes("-o") ? { output: "" } : { output: command.includes("cpp") ? "C++ OK" : "C OK" };
        }
        return { output: "" };
    });
    const result = await runner.codeRunnerSelfTest(deps, { languages: "javascript,python,ruby" });
    const checks = result.checks;
    strict_1.default.equal(checks.length, 3);
    strict_1.default.equal(checks.find((c) => c.language === "javascript")?.ran, true);
    strict_1.default.equal(checks.find((c) => c.language === "python")?.ran, true);
    const ruby = checks.find((c) => c.language === "ruby");
    strict_1.default.equal(ruby?.available, false);
    strict_1.default.equal(result.success, true);
});
