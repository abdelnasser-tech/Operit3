import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkProject } from "./check.mjs";
const require = createRequire(import.meta.url);
const { build } = require("esbuild");
const { zipSync } = require("fflate");
const root = fileURLToPath(new URL("../", import.meta.url));

/** Includes every declared static resource in both build integrity checks and the archive. */
async function staticResourcePaths() {
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
  return [...manifest.resources, ...(manifest.wasm_modules ?? [])].map(
    /** Uses the manifest's exact resource path; missing files must fail the build. */
    resource => resource.path,
  );
}

/** Bundles the main provider; the engine owns async continuation compilation. */
export async function buildMainScript() {
  const result = await build({ absWorkingDir: root, entryPoints: [path.join(root, "src/main.ts")], bundle: true, format: "cjs", platform: "neutral", target: "es2020", external: ["./ui/*/index.ui.js"], write: false });
  if (result.outputFiles.length !== 1) throw new Error("The package must have exactly one main provider script");
  return result.outputFiles[0].contents;
}

/** Ships readable CommonJS screens for user editing and runtime-owned Compose compilation. */
export async function buildUiScreenScripts() {
  const entries = (await sourceFiles("src/ui")).filter(file => file.endsWith(".ui.ts"));
  if (entries.length !== 5) throw new Error("Character cards must build its five independently registered Compose screens");
  const scripts = {};
  for (const entry of entries) {
    const result = await build({ absWorkingDir: root, entryPoints: [path.join(root, entry)], bundle: true, format: "cjs", platform: "neutral", target: "es2020", charset: "utf8", write: false });
    if (result.outputFiles.length !== 1) throw new Error("A Compose screen must produce exactly one module: " + entry);
    const output = entry.replace(/^src\//, "dist/").replace(/\.ts$/, ".js");
    scripts[output] = result.outputFiles[0].contents;
  }
  return scripts;
}

/** Enumerates every regular source file so new modules cannot silently disappear from archives. */
export async function sourceFiles(directory) {
  const result = [];
  const entries = await readdir(path.join(root, directory), { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "__pycache__" || entry.name === ".cache") continue;
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) result.push(...await sourceFiles(relative));
    else if (entry.isFile()) result.push(relative);
    else throw new Error(`Unsupported package source entry: ${relative}`);
  }
  return result.sort();
}

/** Captures every package input so concurrent source changes cannot produce a mixed production archive. */
export async function captureBuildInputs() {
  const files = ["manifest.json", "README.md", "tsconfig.json", ...await sourceFiles("scripts"), ...await sourceFiles("src"), ...await staticResourcePaths()];
  const inputs = new Map();
  for (const file of files.sort()) inputs.set(file, createHash("sha256").update(await readFile(path.join(root, file))).digest("hex"));
  return inputs;
}

/** Rejects packaging when another worker has changed any captured source or added a module. */
export async function assertBuildInputsUnchanged(inputs) {
  const current = await captureBuildInputs();
  if (JSON.stringify([...current]) !== JSON.stringify([...inputs])) throw new Error("Package sources changed during bundling; coordinate a stable source snapshot before packaging");
}

/** Creates an archive from real current bundles and all host source modules. Memory tools and the memory graph live in the memory_base package and are not part of this archive. */
export async function createPackageArchive(mainScript, uiScripts = undefined) {
  if (!(mainScript instanceof Uint8Array) || mainScript.length === 0) throw new Error("The archive requires the actual main bundle bytes");
  const entries = { "dist/main.js": new Uint8Array(mainScript) };
  Object.assign(entries, uiScripts ?? await buildUiScreenScripts());
  const files = ["manifest.json", "README.md", "tsconfig.json", ...await sourceFiles("scripts"), ...await sourceFiles("src"), ...await staticResourcePaths()];
  for (const file of files) entries[file] = new Uint8Array(await readFile(path.join(root, file)));
  const manifest = JSON.parse(new TextDecoder().decode(entries["manifest.json"]));
  for (const resource of [...manifest.resources, ...(manifest.wasm_modules ?? [])]) {
    if (!(entries[resource.path] instanceof Uint8Array) || entries[resource.path].length === 0) throw new Error("Declared resource is missing from package: " + resource.path);
  }
  return zipSync(entries, { mtime: new Date(1980, 0, 1) });
}

/** Packages one typed character provider with the same document exercised by UI tests. */
export async function buildPackage() {
  const inputs = await captureBuildInputs();
  if (checkProject("tsconfig.json") !== 0) throw new Error("Main-runtime TypeScript diagnostics must be resolved before packaging");
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
  if (manifest.toolpkg_id !== "com.operit.character_cards") throw new Error("Unexpected plugin identity");
  if (manifest.public_api !== "src/api.ts") throw new Error("Character cards public_api must identify the real src/api.ts contract");
  if (Array.isArray(manifest.subpackages) && manifest.subpackages.length !== 0) throw new Error("Character cards must not declare a subpackage; memory tools live in memory_base");
  const mainScript = await buildMainScript();
  const uiScripts = await buildUiScreenScripts();
  const archive = await createPackageArchive(mainScript, uiScripts);
  await assertBuildInputsUnchanged(inputs);
  await mkdir(path.join(root, "dist"), { recursive: true });
  await writeFile(path.join(root, "dist/main.js"), mainScript);
  for (const [file, bytes] of Object.entries(uiScripts)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), bytes);
  }
  await writeFile(path.join(root, "dist/character_cards.toolpkg"), archive);
  console.log("PACKED: character_cards.toolpkg (typed main bundle, public_api, all source modules included)");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildPackage();
