/**
 * Multi-language code execution, Operit 1 examples/code_runner.ts
 * ported to the Operit 2 host. Same 18 tools plus a self-test main:
 * JavaScript in-process and via Node, Python in a persistent venv,
 * Ruby, Go, Rust via Cargo, C, and C++, with Node and Python package
 * installers.
 *
 * Operit 1 bugs fixed, not ported:
 * - hasError() treated any output containing "failed" or "error:" as
 *   failure even on exit code 0. Exit code decides now, output is
 *   returned verbatim.
 * - Scripts were written with a heredoc ending in EOF, so a script
 *   containing a line with just EOF broke or truncated. Scripts are
 *   base64 written now.
 * - Fixed temp names (/tmp/temp_script.py) raced between calls.
 *   Names are unique per call.
 * - cargo_flags "" meant debug in the docs but `|| "--release"` made
 *   it release. Empty means debug now.
 * - pip package names and several file paths went into the shell
 *   unquoted. Everything user-supplied is shell-quoted, flags are the
 *   one deliberate raw exception, as in Operit 1.
 * - The USTC cargo mirror was forced. It is a setting now, off by
 *   default.
 *
 * All terminal and file access goes through injected deps so node
 * tests run the real command building against fakes.
 */

import type { CodeRunnerConfig } from "./config";

export interface ExecResult {
  output: string;
  exitCode: number;
  timedOut?: boolean;
}

export interface RunnerDeps {
  config: CodeRunnerConfig;
  exec(command: string, timeoutMs: number): Promise<ExecResult>;
  readFile(path: string): Promise<string>;
  now(): number;
  random(): number;
}

export interface RunOptions {
  flags?: string;
  scriptArgs?: string;
  stdin?: string;
  timeoutMs?: number;
  workingDirectory?: string;
  env?: Record<string, string>;
}

export interface RunResult {
  output: string;
  exitCode: number;
  timedOut: boolean;
  truncated: boolean;
  command: string;
}

/* ---------------- shell helpers ---------------- */

export function shellQuote(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

/** Pipe-separated args, Operit 1 format: arg1|arg with space|--name=alice. */
export function pipeArgs(raw?: string): string {
  if (!raw || raw.trim() === "") return "";
  return raw.split("|").map((part) => part.trim()).filter(Boolean).map(shellQuote).join(" ");
}

export function packageList(raw: string, tool: string): string[] {
  const packages = (raw ?? "").split("|").map((s) => s.trim()).filter(Boolean);
  if (packages.length === 0) throw new Error(`${tool} needs packages separated by |, e.g. axios|lodash`);
  return packages;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function base64EncodeText(text: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : "=";
    out += i + 2 < bytes.length ? B64[c & 63] : "=";
  }
  return out;
}

/** Write exact content to a path with no heredoc delimiter to collide with. */
export function writeFileCommand(path: string, content: string): string {
  return `printf %s ${shellQuote(base64EncodeText(content))} | base64 -d > ${shellQuote(path)}`;
}

let counter = 0;

export function uniqueName(deps: RunnerDeps, prefix: string, extension: string): string {
  counter += 1;
  return `${prefix}_${deps.now()}_${counter}_${Math.floor(deps.random() * 1e9)}${extension}`;
}

function envPrefix(env?: Record<string, string>): string {
  if (!env) return "";
  const parts: string[] = [];
  for (const [key, value] of Object.entries(env)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new Error(`Invalid environment variable name: ${key}`);
    parts.push(`${key}=${shellQuote(value)}`);
  }
  return parts.length > 0 ? parts.join(" ") + " " : "";
}

function stdinPrefix(stdin?: string): string {
  if (stdin === undefined) return "";
  return `printf %s ${shellQuote(stdin)} | `;
}

function finish(deps: RunnerDeps, command: string, result: ExecResult): RunResult {
  const cap = deps.config.maxOutputChars;
  const truncated = result.output.length > cap;
  const output = truncated
    ? result.output.slice(0, cap) + `\n[output truncated at ${cap} characters, raise max_output_chars in Code Runner settings]`
    : result.output;
  return { output, exitCode: result.exitCode, timedOut: result.timedOut === true, truncated, command };
}

function timeoutOf(deps: RunnerDeps, options: RunOptions): number {
  return typeof options.timeoutMs === "number" && options.timeoutMs >= 1000
    ? Math.min(3600000, Math.floor(options.timeoutMs))
    : deps.config.timeoutMs;
}

async function runCommand(deps: RunnerDeps, command: string, options: RunOptions): Promise<RunResult> {
  const cwd = options.workingDirectory ? `cd ${shellQuote(options.workingDirectory)} && ` : "";
  const full = cwd + stdinPrefix(options.stdin) + envPrefix(options.env) + command;
  const result = await deps.exec(full, timeoutOf(deps, options));
  return finish(deps, full, result);
}

function requireScript(script: unknown, language: string): string {
  if (typeof script !== "string" || script.trim() === "") {
    throw new Error(`Provide the ${language} code to run in script`);
  }
  return script;
}

function requirePath(path: unknown, language: string): string {
  if (typeof path !== "string" || path.trim() === "") {
    throw new Error(`Provide the ${language} file path in file_path`);
  }
  return path;
}

async function requireFile(deps: RunnerDeps, path: string, language: string): Promise<void> {
  const check = await deps.exec(`test -f ${shellQuote(path)}`, timeoutOf(deps, {}));
  if (check.exitCode !== 0) throw new Error(`${language} file does not exist or path is wrong: ${path}`);
}

async function cleanup(deps: RunnerDeps, paths: string[]): Promise<void> {
  if (deps.config.keepTempFiles || paths.length === 0) return;
  await deps.exec(`rm -rf ${paths.map(shellQuote).join(" ")}`, timeoutOf(deps, {})).catch(() => undefined);
}

async function writeTemp(deps: RunnerDeps, name: string, content: string): Promise<string> {
  const dir = deps.config.tempDir;
  const path = `${dir}/${name}`;
  const result = await deps.exec(
    `mkdir -p ${shellQuote(dir)} && ${writeFileCommand(path, content)}`,
    timeoutOf(deps, {}),
  );
  if (result.exitCode !== 0) throw new Error(`Could not write temporary file ${path}:\n${result.output}`);
  return path;
}

/* ---------------- JavaScript in-process, Operit 1 ES5 tool ---------------- */

function formatValue(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "string") return value;
  if (typeof value === "object" || typeof value === "function") {
    try { return JSON.stringify(value, null, 2); } catch { return String(value); }
  }
  return String(value);
}

export async function executeJavaScript(script: string): Promise<string> {
  const logs: string[] = [];
  const push = (prefix: string) => (...args: unknown[]) => {
    logs.push(prefix + args.map(formatValue).join(" "));
  };
  const consoleProxy = {
    log: push(""), info: push(""), debug: push("DEBUG: "),
    warn: push("WARN: "), error: push("ERROR: "),
  };
  try {
    const func = new Function("console", `
      return (function(){
        "use strict";
        ${script}
      })();
    `);
    let returnValue: unknown = func(consoleProxy);
    if (returnValue !== null && typeof returnValue === "object"
      && typeof (returnValue as { then?: unknown }).then === "function") {
      returnValue = await returnValue;
    }
    let output = logs.join("\n");
    if (returnValue !== undefined) {
      if (output) output += "\n";
      output += `Return value: ${formatValue(returnValue)}`;
    }
    return output || "(No output from console.log or return value)";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const before = logs.join("\n");
    throw new Error(before ? `Script execution failed: ${message}\n\nLogs before error:\n${before}` : `Script execution failed: ${message}`);
  }
}

export async function runJavascriptEs5(params: Record<string, unknown>): Promise<string> {
  return executeJavaScript(requireScript(params.script, "JavaScript"));
}

export async function runJavascriptFile(deps: RunnerDeps, params: Record<string, unknown>): Promise<string> {
  const path = requirePath(params.file_path, "JavaScript");
  const content = await deps.readFile(path);
  if (!content) throw new Error(`Could not read file: ${path}`);
  return executeJavaScript(content);
}

/* ---------------- persistent workspaces ---------------- */

export async function ensureNodeWorkspace(deps: RunnerDeps): Promise<string> {
  const cfg = deps.config;
  const check = await deps.exec(`${shellQuote(cfg.nodeBinary)} --version`, timeoutOf(deps, {}));
  if (check.exitCode !== 0) {
    throw new Error(`Node.js is not available (${cfg.nodeBinary} --version failed). Install Node in the terminal environment or set node_binary in Code Runner settings.\n${check.output}`);
  }
  const dir = cfg.nodeWorkspaceDir;
  const setup = await deps.exec(
    `mkdir -p ${dir} && if [ ! -f ${dir}/package.json ]; then ${writeFileCommand(dir + "/package.json", '{\n  "name": "code-runner-node-workspace",\n  "private": true\n}\n')}; fi`,
    timeoutOf(deps, {}),
  );
  if (setup.exitCode !== 0) throw new Error(`Could not create Node workspace ${dir}:\n${setup.output}`);
  return dir;
}

export async function ensurePythonVenv(deps: RunnerDeps): Promise<{ pythonBin: string; pipBin: string }> {
  const cfg = deps.config;
  const dir = cfg.pythonVenvDir;
  const pythonBin = `${dir}/bin/python`;
  const pipBin = `${dir}/bin/pip`;
  const exists = await deps.exec(`[ -x ${pythonBin} ] && echo OK || echo NO`, timeoutOf(deps, {}));
  if (exists.output.includes("OK")) return { pythonBin, pipBin };
  const setup = await deps.exec(`${shellQuote(cfg.pythonBinary)} -m venv ${dir}`, timeoutOf(deps, {}));
  if (setup.exitCode !== 0) {
    throw new Error(`Could not create Python venv at ${dir} with ${cfg.pythonBinary}. Install Python with venv support or set python_binary in Code Runner settings.\n${setup.output}`);
  }
  return { pythonBin, pipBin };
}

/* ---------------- installers ---------------- */

export function nodeInstallCommand(manager: string, packages: string[], saveDev: boolean): string {
  const args = packages.map(shellQuote).join(" ");
  switch (manager) {
    case "npm": return `npm install ${saveDev ? "--save-dev" : "--save"} ${args}`;
    case "yarn": return `yarn add ${saveDev ? "--dev" : ""} ${args}`.replace(/\s+/g, " ").trim();
    case "bun": return `bun add ${saveDev ? "--dev" : ""} ${args}`.replace(/\s+/g, " ").trim();
    default: return `pnpm add ${saveDev ? "-D" : "--save"} ${args}`;
  }
}

export async function installNodePackages(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const packages = packageList(typeof params.packages === "string" ? params.packages : "", "install_node_packages");
  const manager = typeof params.package_manager === "string" && params.package_manager
    ? params.package_manager
    : deps.config.nodePackageManager;
  if (!["pnpm", "npm", "yarn", "bun"].includes(manager)) {
    throw new Error(`package_manager must be pnpm, npm, yarn, or bun, got ${JSON.stringify(manager)}`);
  }
  const dir = await ensureNodeWorkspace(deps);
  const command = `cd ${dir} && ${nodeInstallCommand(manager, packages, params.save_dev === true)}`;
  const result = await deps.exec(command, timeoutOf(deps, { timeoutMs: params.timeout_ms as number }));
  const finished = finish(deps, command, result);
  if (result.exitCode !== 0) throw new Error(`Installing Node packages with ${manager} failed:\n${finished.output}`);
  return { ...finished, output: `Installed with ${manager} in ${dir}:\n${finished.output}`.trim() };
}

export async function installPythonPackages(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const packages = packageList(typeof params.packages === "string" ? params.packages : "", "install_python_packages");
  const { pythonBin } = await ensurePythonVenv(deps);
  const upgrade = params.upgrade === true ? "-U " : "";
  const extra = typeof params.pip_flags === "string" && params.pip_flags.trim() ? params.pip_flags.trim() + " " : "";
  const command = `${pythonBin} -m pip install ${upgrade}${extra}${packages.map(shellQuote).join(" ")}`;
  const result = await deps.exec(command, timeoutOf(deps, { timeoutMs: params.timeout_ms as number }));
  const finished = finish(deps, command, result);
  if (result.exitCode !== 0) throw new Error(`Installing Python packages failed:\n${finished.output}`);
  return { ...finished, output: `Installed with pip:\n${finished.output}`.trim() };
}

/* ---------------- language runners ---------------- */

function optionsFrom(params: Record<string, unknown>, flagParam: string, configFlags: string): RunOptions {
  return {
    flags: typeof params[flagParam] === "string" ? params[flagParam] as string : configFlags,
    scriptArgs: typeof params.script_args === "string" ? params.script_args : undefined,
    stdin: typeof params.stdin === "string" ? params.stdin : undefined,
    timeoutMs: typeof params.timeout_ms === "number" ? params.timeout_ms : undefined,
    workingDirectory: typeof params.working_directory === "string" && params.working_directory
      ? params.working_directory : undefined,
    env: params.env !== null && typeof params.env === "object" && !Array.isArray(params.env)
      ? params.env as Record<string, string> : undefined,
  };
}

export async function runJavascriptNode(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const script = requireScript(params.script, "JavaScript");
  const options = optionsFrom(params, "node_flags", deps.config.nodeFlags);
  const dir = await ensureNodeWorkspace(deps);
  const name = uniqueName(deps, "temp_script_node", ".js");
  const path = `${dir}/${name}`;
  const write = await deps.exec(writeFileCommand(path, script), timeoutOf(deps, {}));
  if (write.exitCode !== 0) throw new Error(`Could not write temporary script:\n${write.output}`);
  try {
    const command = `cd ${dir} && NODE_PATH=${dir}/node_modules ${shellQuote(deps.config.nodeBinary)} ${options.flags ?? ""} ${shellQuote(name)} ${pipeArgs(options.scriptArgs)}`.trim();
    return await runCommand(deps, command, options);
  } finally {
    await cleanup(deps, [path]);
  }
}

export async function runJavascriptNodeFile(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const path = requirePath(params.file_path, "JavaScript");
  const options = optionsFrom(params, "node_flags", deps.config.nodeFlags);
  const dir = await ensureNodeWorkspace(deps);
  await requireFile(deps, path, "JavaScript");
  const command = `cd ${dir} && NODE_PATH=${dir}/node_modules ${shellQuote(deps.config.nodeBinary)} ${options.flags ?? ""} ${shellQuote(path)} ${pipeArgs(options.scriptArgs)}`.trim();
  return runCommand(deps, command, options);
}

export async function runPython(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const script = requireScript(params.script, "Python");
  const options = optionsFrom(params, "python_flags", deps.config.pythonFlags);
  const { pythonBin } = await ensurePythonVenv(deps);
  const path = await writeTemp(deps, uniqueName(deps, "temp_script", ".py"), script);
  try {
    return await runCommand(deps, `${pythonBin} ${options.flags ?? ""} ${shellQuote(path)} ${pipeArgs(options.scriptArgs)}`.trim(), options);
  } finally {
    await cleanup(deps, [path]);
  }
}

export async function runPythonFile(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const path = requirePath(params.file_path, "Python");
  const options = optionsFrom(params, "python_flags", deps.config.pythonFlags);
  await requireFile(deps, path, "Python");
  const { pythonBin } = await ensurePythonVenv(deps);
  return runCommand(deps, `${pythonBin} ${options.flags ?? ""} ${shellQuote(path)} ${pipeArgs(options.scriptArgs)}`.trim(), options);
}

export async function runRuby(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const script = requireScript(params.script, "Ruby");
  const options = optionsFrom(params, "ruby_flags", deps.config.rubyFlags);
  const path = await writeTemp(deps, uniqueName(deps, "temp_script", ".rb"), script);
  try {
    return await runCommand(deps, `${shellQuote(deps.config.rubyBinary)} ${options.flags ?? ""} ${shellQuote(path)} ${pipeArgs(options.scriptArgs)}`.trim(), options);
  } finally {
    await cleanup(deps, [path]);
  }
}

export async function runRubyFile(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const path = requirePath(params.file_path, "Ruby");
  const options = optionsFrom(params, "ruby_flags", deps.config.rubyFlags);
  await requireFile(deps, path, "Ruby");
  return runCommand(deps, `${shellQuote(deps.config.rubyBinary)} ${options.flags ?? ""} ${shellQuote(path)} ${pipeArgs(options.scriptArgs)}`.trim(), options);
}

export async function runGo(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const script = requireScript(params.script, "Go");
  const options = optionsFrom(params, "build_flags", deps.config.goBuildFlags);
  const dir = `${deps.config.tempDir}/${uniqueName(deps, "temp_go", "")}`;
  const setup = await deps.exec(
    `mkdir -p ${shellQuote(dir)} && ${writeFileCommand(dir + "/main.go", script)}`,
    timeoutOf(deps, {}),
  );
  if (setup.exitCode !== 0) throw new Error(`Could not write temporary Go project:\n${setup.output}`);
  try {
    const compile = await deps.exec(
      `cd ${shellQuote(dir)} && ${shellQuote(deps.config.goBinary)} build ${options.flags ?? ""} -o main main.go`.trim(),
      timeoutOf(deps, options),
    );
    if (compile.exitCode !== 0) throw new Error(`Go compilation failed:\n${finish(deps, "go build", compile).output}`);
    return await runCommand(deps, `${shellQuote(dir + "/main")} ${pipeArgs(options.scriptArgs)}`.trim(), options);
  } finally {
    await cleanup(deps, [dir]);
  }
}

export async function runGoFile(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const path = requirePath(params.file_path, "Go");
  const options = optionsFrom(params, "build_flags", deps.config.goBuildFlags);
  await requireFile(deps, path, "Go");
  const execPath = `${deps.config.tempDir}/${uniqueName(deps, "temp_go_exec", "")}`;
  try {
    const compile = await deps.exec(
      `mkdir -p ${shellQuote(deps.config.tempDir)} && ${shellQuote(deps.config.goBinary)} build ${options.flags ?? ""} -o ${shellQuote(execPath)} ${shellQuote(path)}`.trim(),
      timeoutOf(deps, options),
    );
    if (compile.exitCode !== 0) throw new Error(`Go compilation failed:\n${finish(deps, "go build", compile).output}`);
    return await runCommand(deps, `${shellQuote(execPath)} ${pipeArgs(options.scriptArgs)}`.trim(), options);
  } finally {
    await cleanup(deps, [execPath]);
  }
}

export function cargoMirrorEnv(config: CodeRunnerConfig): string {
  if (config.cargoMirror === "ustc") {
    return 'export CARGO_REGISTRIES_CRATES_IO_REPLACE_WITH="ustc" && export CARGO_REGISTRIES_USTC_INDEX="https://mirrors.ustc.edu.cn/crates.io-index" && ';
  }
  if (config.cargoMirror === "custom") {
    if (!config.cargoMirrorIndex) throw new Error("cargo_mirror is custom but cargo_mirror_index is empty in Code Runner settings.");
    return `export CARGO_REGISTRIES_CRATES_IO_REPLACE_WITH="custom" && export CARGO_REGISTRIES_CUSTOM_INDEX=${shellQuote(config.cargoMirrorIndex)} && `;
  }
  return "";
}

export async function ensureRustConfigured(deps: RunnerDeps): Promise<void> {
  const check = await deps.exec(`cd ${shellQuote(deps.config.tempDir)} 2>/dev/null || cd /tmp; rustc --version`, timeoutOf(deps, {}));
  if (check.exitCode === 0) return;
  if (check.output.includes("no default is configured") && deps.config.rustupAutoDefault) {
    const mirror = deps.config.cargoMirror === "ustc"
      ? 'export RUSTUP_DIST_SERVER="https://mirrors.ustc.edu.cn/rust-static" && export RUSTUP_UPDATE_ROOT="https://mirrors.ustc.edu.cn/rust-static/rustup" && '
      : "";
    const setup = await deps.exec(`${mirror}rustup default stable`, timeoutOf(deps, {}));
    if (setup.exitCode !== 0) throw new Error(`rustup default stable failed:\n${setup.output}`);
    const recheck = await deps.exec("cd /tmp && rustc --version", timeoutOf(deps, {}));
    if (recheck.exitCode === 0) return;
    throw new Error(`Rust environment check failed after rustup setup:\n${recheck.output}`);
  }
  throw new Error(`Rust is not available. Install rustc and cargo in the terminal environment.\n${check.output}`);
}

async function runRustSource(deps: RunnerDeps, source: string, options: RunOptions): Promise<RunResult> {
  await ensureRustConfigured(deps);
  const flags = options.flags ?? deps.config.cargoFlags;
  const buildMode = flags.includes("--release") ? "release" : "debug";
  const dir = `${deps.config.tempDir}/${uniqueName(deps, "temp_rust_project", "")}`;
  const cargoToml = `[package]\nname = "temp_rust_script"\nversion = "0.1.0"\nedition = "${deps.config.rustEdition}"\n\n[dependencies]\n`;
  const setup = await deps.exec(
    `mkdir -p ${shellQuote(dir + "/src")} && ${writeFileCommand(dir + "/Cargo.toml", cargoToml)} && ${writeFileCommand(dir + "/src/main.rs", source)}`,
    timeoutOf(deps, {}),
  );
  if (setup.exitCode !== 0) throw new Error(`Could not write temporary Rust project:\n${setup.output}`);
  try {
    const compileCommand = `cd ${shellQuote(dir)} && ${cargoMirrorEnv(deps.config)}${shellQuote(deps.config.cargoBinary)} build ${flags}`.trim();
    const compile = await deps.exec(compileCommand, timeoutOf(deps, options));
    if (compile.exitCode !== 0) throw new Error(`Rust compilation failed:\n${finish(deps, compileCommand, compile).output}`);
    return await runCommand(deps, `${shellQuote(`${dir}/target/${buildMode}/temp_rust_script`)} ${pipeArgs(options.scriptArgs)}`.trim(), options);
  } finally {
    await cleanup(deps, [dir]);
  }
}

export async function runRust(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const script = requireScript(params.script, "Rust");
  return runRustSource(deps, script, optionsFrom(params, "cargo_flags", deps.config.cargoFlags));
}

export async function runRustFile(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const path = requirePath(params.file_path, "Rust");
  await requireFile(deps, path, "Rust");
  const source = await deps.readFile(path);
  if (!source) throw new Error(`Could not read file: ${path}`);
  return runRustSource(deps, source, optionsFrom(params, "cargo_flags", deps.config.cargoFlags));
}

async function runCompiled(
  deps: RunnerDeps,
  language: "C" | "C++",
  compiler: string,
  sourcePath: string,
  options: RunOptions,
  cleanupPaths: string[],
): Promise<RunResult> {
  const execPath = `${deps.config.tempDir}/${uniqueName(deps, language === "C" ? "temp_c_exec" : "temp_cpp_exec", "")}`;
  try {
    const compileCommand = `mkdir -p ${shellQuote(deps.config.tempDir)} && ${shellQuote(compiler)} ${options.flags ?? ""} ${shellQuote(sourcePath)} -o ${shellQuote(execPath)}`.trim();
    const compile = await deps.exec(compileCommand, timeoutOf(deps, options));
    if (compile.exitCode !== 0) throw new Error(`${language} compilation failed:\n${finish(deps, compileCommand, compile).output}`);
    return await runCommand(deps, `${shellQuote(execPath)} ${pipeArgs(options.scriptArgs)}`.trim(), options);
  } finally {
    await cleanup(deps, cleanupPaths.concat([execPath]));
  }
}

export async function runC(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const script = requireScript(params.script, "C");
  const options = optionsFrom(params, "compile_flags", deps.config.cCompileFlags);
  const path = await writeTemp(deps, uniqueName(deps, "temp_script", ".c"), script);
  return runCompiled(deps, "C", deps.config.cCompiler, path, options, [path]);
}

export async function runCFile(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const path = requirePath(params.file_path, "C");
  const options = optionsFrom(params, "compile_flags", deps.config.cCompileFlags);
  await requireFile(deps, path, "C");
  return runCompiled(deps, "C", deps.config.cCompiler, path, options, []);
}

export async function runCpp(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const script = requireScript(params.script, "C++");
  const options = optionsFrom(params, "compile_flags", deps.config.cppCompileFlags);
  const path = await writeTemp(deps, uniqueName(deps, "temp_script", ".cpp"), script);
  return runCompiled(deps, "C++", deps.config.cppCompiler, path, options, [path]);
}

export async function runCppFile(deps: RunnerDeps, params: Record<string, unknown>): Promise<RunResult> {
  const path = requirePath(params.file_path, "C++");
  const options = optionsFrom(params, "compile_flags", deps.config.cppCompileFlags);
  await requireFile(deps, path, "C++");
  return runCompiled(deps, "C++", deps.config.cppCompiler, path, options, []);
}

/* ---------------- self-test, Operit 1 main ---------------- */

export interface LanguageCheck {
  language: string;
  available: boolean;
  version: string;
  ran: boolean;
  message: string;
}

export async function codeRunnerSelfTest(deps: RunnerDeps, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  const only = typeof params.languages === "string" && params.languages.trim()
    ? params.languages.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
    : undefined;
  const wanted = (name: string): boolean => !only || only.includes(name);
  const checks: LanguageCheck[] = [];
  const version = async (command: string): Promise<{ ok: boolean; text: string }> => {
    try {
      const result = await deps.exec(command, timeoutOf(deps, {}));
      return { ok: result.exitCode === 0, text: result.output.trim().split("\n")[0] ?? "" };
    } catch (error) {
      return { ok: false, text: error instanceof Error ? error.message : String(error) };
    }
  };
  const attempt = async (
    language: string,
    versionCommand: string,
    run: () => Promise<{ output: string; exitCode: number }>,
    marker: string,
  ): Promise<void> => {
    if (!wanted(language)) return;
    const v = await version(versionCommand);
    if (!v.ok) {
      checks.push({ language, available: false, version: v.text, ran: false, message: `${language} is not available in the terminal environment.` });
      return;
    }
    try {
      const result = await run();
      const ran = result.exitCode === 0 && result.output.includes(marker);
      checks.push({
        language, available: true, version: v.text, ran,
        message: ran ? `${language} ran correctly.` : `${language} check output did not match: ${result.output.trim()}`,
      });
    } catch (error) {
      checks.push({
        language, available: true, version: v.text, ran: false,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  if (wanted("javascript")) {
    try {
      const output = await executeJavaScript("console.log('JavaScript OK'); return 42;");
      const ran = output.includes("JavaScript OK") && output.includes("Return value: 42");
      checks.push({ language: "javascript", available: true, version: "in-process", ran, message: ran ? "JavaScript ran correctly." : `Unexpected output: ${output}` });
    } catch (error) {
      checks.push({ language: "javascript", available: true, version: "in-process", ran: false, message: error instanceof Error ? error.message : String(error) });
    }
  }
  await attempt("node", `${shellQuote(deps.config.nodeBinary)} --version`,
    () => runJavascriptNode(deps, { script: "console.log('Node OK')" }), "Node OK");
  await attempt("python", `${shellQuote(deps.config.pythonBinary)} --version`,
    () => runPython(deps, { script: "print('Python OK')" }), "Python OK");
  await attempt("ruby", `${shellQuote(deps.config.rubyBinary)} --version`,
    () => runRuby(deps, { script: "puts 'Ruby OK'" }), "Ruby OK");
  await attempt("go", `${shellQuote(deps.config.goBinary)} version`,
    () => runGo(deps, { script: 'package main\nimport "fmt"\nfunc main() { fmt.Println("Go OK") }' }), "Go OK");
  await attempt("rust", "rustc --version",
    () => runRust(deps, { script: 'fn main() { println!("Rust OK"); }' }), "Rust OK");
  await attempt("c", `${shellQuote(deps.config.cCompiler)} --version`,
    () => runC(deps, { script: '#include <stdio.h>\nint main() { printf("C OK\\n"); return 0; }' }), "C OK");
  await attempt("cpp", `${shellQuote(deps.config.cppCompiler)} --version`,
    () => runCpp(deps, { script: '#include <iostream>\nint main() { std::cout << "C++ OK" << std::endl; return 0; }' }), "C++ OK");

  const summary = checks.map((c) => `${c.language}: ${c.ran ? "OK" : c.available ? "FAILED" : "not installed"} - ${c.message}`).join("\n");
  return {
    success: checks.every((c) => c.ran || !c.available),
    all_available_languages_ran: checks.filter((c) => c.available).every((c) => c.ran),
    checks,
    summary: `Code Runner self-test:\n${summary}`,
  };
}
