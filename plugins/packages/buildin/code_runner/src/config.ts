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

export type CargoMirror = "none" | "ustc" | "custom";

export interface CodeRunnerConfig {
  /** Default run and compile timeout in milliseconds, 1000 to 3600000. */
  timeoutMs: number;
  /** Hidden executor key, commands share one login context. */
  executorKey: string;
  /** Directory for temporary script and build files. */
  tempDir: string;
  /** Persistent Node workspace, packages install here. */
  nodeWorkspaceDir: string;
  /** Persistent Python virtual environment directory. */
  pythonVenvDir: string;
  /** Keep temporary files after a run, for debugging. */
  keepTempFiles: boolean;
  /** Output cap in characters, 1000 to 1000000. Truncation is marked. */
  maxOutputChars: number;
  /** Node binary name or path. */
  nodeBinary: string;
  /** Default Node interpreter flags, empty for none. */
  nodeFlags: string;
  /** Package manager for install_node_packages: pnpm, npm, yarn, or bun. */
  nodePackageManager: string;
  /** Python binary used to create the venv. */
  pythonBinary: string;
  /** Default Python interpreter flags, empty for none. */
  pythonFlags: string;
  /** Ruby binary name or path. */
  rubyBinary: string;
  /** Default Ruby interpreter flags, empty for none. */
  rubyFlags: string;
  /** Go binary name or path. */
  goBinary: string;
  /** Default Go build flags, empty for none. */
  goBuildFlags: string;
  /** Cargo binary name or path. */
  cargoBinary: string;
  /** Default Cargo build flags. Empty string means debug build. */
  cargoFlags: string;
  /** Rust edition for generated Cargo.toml: 2015, 2018, 2021, or 2024. */
  rustEdition: string;
  /** Crates.io mirror: none, ustc (Operit 1 behavior), or custom. */
  cargoMirror: CargoMirror;
  /** Custom mirror registry index URL, used when cargoMirror is custom. */
  cargoMirrorIndex: string;
  /** Set a rustup default toolchain automatically when none is configured. */
  rustupAutoDefault: boolean;
  /** C compiler binary name or path. */
  cCompiler: string;
  /** Default C compile flags. */
  cCompileFlags: string;
  /** C++ compiler binary name or path. */
  cppCompiler: string;
  /** Default C++ compile flags. */
  cppCompileFlags: string;
}

export const CODE_RUNNER_CONFIG_FILE = "code_runner.json";

export function defaultCodeRunnerConfig(): CodeRunnerConfig {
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

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function text(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === "string" ? value.slice(0, maxLength) : fallback;
}

export function normalizeCodeRunnerConfig(input: unknown): CodeRunnerConfig {
  const base = defaultCodeRunnerConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const nonEmpty = (value: unknown, fallback: string, max: number): string =>
    text(value, fallback, max).trim() || fallback;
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
    nodePackageManager: oneOf(c.nodePackageManager, ["pnpm", "npm", "yarn", "bun"] as const, base.nodePackageManager),
    pythonBinary: nonEmpty(c.pythonBinary, base.pythonBinary, 512),
    pythonFlags: text(c.pythonFlags, base.pythonFlags, 4096),
    rubyBinary: nonEmpty(c.rubyBinary, base.rubyBinary, 512),
    rubyFlags: text(c.rubyFlags, base.rubyFlags, 4096),
    goBinary: nonEmpty(c.goBinary, base.goBinary, 512),
    goBuildFlags: text(c.goBuildFlags, base.goBuildFlags, 4096),
    cargoBinary: nonEmpty(c.cargoBinary, base.cargoBinary, 512),
    cargoFlags: text(c.cargoFlags, base.cargoFlags, 4096),
    rustEdition: oneOf(c.rustEdition, ["2015", "2018", "2021", "2024"] as const, base.rustEdition),
    cargoMirror: oneOf(c.cargoMirror, ["none", "ustc", "custom"] as const, base.cargoMirror),
    cargoMirrorIndex: text(c.cargoMirrorIndex, base.cargoMirrorIndex, 2048).trim(),
    rustupAutoDefault: c.rustupAutoDefault !== false,
    cCompiler: nonEmpty(c.cCompiler, base.cCompiler, 512),
    cCompileFlags: text(c.cCompileFlags, base.cCompileFlags, 4096),
    cppCompiler: nonEmpty(c.cppCompiler, base.cppCompiler, 512),
    cppCompileFlags: text(c.cppCompileFlags, base.cppCompileFlags, 4096),
  };
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

function configPath(deps: FileDeps): string {
  const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
  return `${dir}${CODE_RUNNER_CONFIG_FILE}`;
}

export async function loadCodeRunnerConfig(deps: FileDeps): Promise<CodeRunnerConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultCodeRunnerConfig();
  }
  if (!found.exists) return defaultCodeRunnerConfig();
  const raw = await deps.files.read(configPath(deps));
  const textValue = typeof raw === "string" ? raw : raw.content;
  if (textValue.trim() === "") return defaultCodeRunnerConfig();
  try {
    return normalizeCodeRunnerConfig(JSON.parse(textValue));
  } catch {
    throw new Error("Code Runner settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveCodeRunnerConfig(deps: FileDeps, config: CodeRunnerConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeCodeRunnerConfig(config), null, 2));
}
