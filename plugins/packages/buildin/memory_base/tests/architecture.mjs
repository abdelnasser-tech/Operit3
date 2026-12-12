import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const repository = fileURLToPath(new URL("../../../../../", import.meta.url));
const packageRoot = "plugins/packages/buildin/memory_base";
const retiredFramework = /\b(?:HostProvider|PluginDataStore|SurfaceContribution)\b|\bToolPkg\.(?:data|sources)\b/;
/** Direct source imports of the character_cards package. Runtime calls go through ToolPkg.callDependency, never through a source import. */
const characterCardsSourceImport = /from\s*["'][^"']*character_cards\/src\/[^"']*["']/;

/** Enumerates actual source files deterministically without replacing absent scopes. */
function sourceFiles(directory) {
  const result = [];
  for (const entry of readdirSync(path.join(repository, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) result.push(...sourceFiles(relative));
    else if (entry.isFile() && /\.(?:ts|js|mjs)$/.test(entry.name)) result.push(relative);
  }
  return result.sort();
}

/** Reads the specified real source without treating missing files as successful evidence. */
function source(relative) { return readFileSync(path.join(repository, relative), "utf8"); }

/** Rejects direct character_cards source imports and withdrawn frameworks in memory_base production source. */
export function pluginArchitectureViolations() {
  const violations = [];
  for (const file of sourceFiles(`${packageRoot}/src`)) {
    const text = source(file);
    if (characterCardsSourceImport.test(text)) violations.push(`${file}: directly imports character_cards business source; use ToolPkg.callDependency("com.operit.character_cards", ...) instead`);
    if (retiredFramework.test(text)) violations.push(`${file}: uses a withdrawn provider/storage framework`);
    if (/import\s+(?:type\s+)?[^;]*?from\s*["'][^"']*(?:\/tests\/|\/fixtures(?:\.[a-z]+)?["'])/.test(text)) violations.push(`${file}: imports production test fixtures`);
    if (/\bTools\.Memory\b/.test(text)) violations.push(`${file}: provider depends on lossy tool-summary transport`);
    if (/\bCharacterCards\b/.test(text)) violations.push(`${file}: depends on a withdrawn plugin-specific host global`);
  }
  return violations;
}

/** Returns every real architecture violation without introducing a replacement production dependency. */
export function architectureViolations() {
  return [...pluginArchitectureViolations()];
}
