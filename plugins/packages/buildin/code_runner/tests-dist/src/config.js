"use strict";
/**
 * Code Runner settings (com.operit.code_runner).
 *
 * Operit 1 parity: examples/code_runner.ts ran JavaScript (in-process
 * and Node), Python, Ruby, Go, Rust, C, and C++, with persistent Node
 * and Python workspaces and package installers. Its defaults were
 * buried in code: cargo --release, gcc -O3 -march=native -fopenmp, a
 * USTC cargo mirror forced on everyone, fixed /tmp paths. Here every
 * option has a stored default in the Code Runner settings screen,
 * none is hidden, and the mirror is opt-in.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.CODE_RUNNER_CONFIG_FILE = void 0;
exports.defaultCodeRunnerConfig = defaultCodeRunnerConfig;
exports.normalizeCodeRunnerConfig = normalizeCodeRunnerConfig;
exports.loadCodeRunnerConfig = loadCodeRunnerConfig;
exports.saveCodeRunnerConfig = saveCodeRunnerConfig;
exports.CODE_RUNNER_CONFIG_FILE = "code_runner.json";
function defaultCodeRunnerConfig() {
    return {
        timeoutMs: 120000,
        executorKey: "code_runner_hidden_executor",
        tempDir: "/tmp/code_runner",
        nodeWorkspaceDir: "$HOME/.code_runner/node",
        pythonVenvDir: "$HOME/.code_runner/py",
        keepTempFiles: false,
        maxOutputChars: 100000,
        nodeBinary: "node",
        nodeFlags: "",
        nodePackageManager: "pnpm",
        pythonBinary: "python3",
        pythonFlags: "",
        rubyBinary: "ruby",
        rubyFlags: "",
        goBinary: "go",
        goBuildFlags: "",
        cargoBinary: "cargo",
        cargoFlags: "--release",
        rustEdition: "2021",
        cargoMirror: "none",
        cargoMirrorIndex: "",
        rustupAutoDefault: true,
        cCompiler: "gcc",
        cCompileFlags: "-O3 -march=native -fopenmp",
        cppCompiler: "g++",
        cppCompileFlags: "-O3 -march=native -fopenmp",
    };
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
function oneOf(value, allowed, fallback) {
    return typeof value === "string" && allowed.includes(value)
        ? value
        : fallback;
}
function text(value, fallback, maxLength) {
    return typeof value === "string" ? value.slice(0, maxLength) : fallback;
}
function normalizeCodeRunnerConfig(input) {
    const base = defaultCodeRunnerConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    const nonEmpty = (value, fallback, max) => text(value, fallback, max).trim() || fallback;
    return {
        timeoutMs: clampInt(c.timeoutMs, 1000, 3600000, base.timeoutMs),
        executorKey: nonEmpty(c.executorKey, base.executorKey, 256),
        tempDir: nonEmpty(c.tempDir, base.tempDir, 1024).replace(/\/+$/, ""),
        nodeWorkspaceDir: nonEmpty(c.nodeWorkspaceDir, base.nodeWorkspaceDir, 1024).replace(/\/+$/, ""),
        pythonVenvDir: nonEmpty(c.pythonVenvDir, base.pythonVenvDir, 1024).replace(/\/+$/, ""),
        keepTempFiles: c.keepTempFiles === true,
        maxOutputChars: clampInt(c.maxOutputChars, 1000, 1000000, base.maxOutputChars),
        nodeBinary: nonEmpty(c.nodeBinary, base.nodeBinary, 512),
        nodeFlags: text(c.nodeFlags, base.nodeFlags, 4096),
        nodePackageManager: oneOf(c.nodePackageManager, ["pnpm", "npm", "yarn", "bun"], base.nodePackageManager),
        pythonBinary: nonEmpty(c.pythonBinary, base.pythonBinary, 512),
        pythonFlags: text(c.pythonFlags, base.pythonFlags, 4096),
        rubyBinary: nonEmpty(c.rubyBinary, base.rubyBinary, 512),
        rubyFlags: text(c.rubyFlags, base.rubyFlags, 4096),
        goBinary: nonEmpty(c.goBinary, base.goBinary, 512),
        goBuildFlags: text(c.goBuildFlags, base.goBuildFlags, 4096),
        cargoBinary: nonEmpty(c.cargoBinary, base.cargoBinary, 512),
        cargoFlags: text(c.cargoFlags, base.cargoFlags, 4096),
        rustEdition: oneOf(c.rustEdition, ["2015", "2018", "2021", "2024"], base.rustEdition),
        cargoMirror: oneOf(c.cargoMirror, ["none", "ustc", "custom"], base.cargoMirror),
        cargoMirrorIndex: text(c.cargoMirrorIndex, base.cargoMirrorIndex, 2048).trim(),
        rustupAutoDefault: c.rustupAutoDefault !== false,
        cCompiler: nonEmpty(c.cCompiler, base.cCompiler, 512),
        cCompileFlags: text(c.cCompileFlags, base.cCompileFlags, 4096),
        cppCompiler: nonEmpty(c.cppCompiler, base.cppCompiler, 512),
        cppCompileFlags: text(c.cppCompileFlags, base.cppCompileFlags, 4096),
    };
}
function configPath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.CODE_RUNNER_CONFIG_FILE}`;
}
async function loadCodeRunnerConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configPath(deps));
    }
    catch {
        return defaultCodeRunnerConfig();
    }
    if (!found.exists)
        return defaultCodeRunnerConfig();
    const raw = await deps.files.read(configPath(deps));
    const textValue = typeof raw === "string" ? raw : raw.content;
    if (textValue.trim() === "")
        return defaultCodeRunnerConfig();
    try {
        return normalizeCodeRunnerConfig(JSON.parse(textValue));
    }
    catch {
        throw new Error("Code Runner settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveCodeRunnerConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeCodeRunnerConfig(config), null, 2));
}
