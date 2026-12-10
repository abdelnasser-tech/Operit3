/**
 * Notification trigger persistence for Operit 3 (com.operit.notification_triggers).
 *
 * State lives in one JSON file in the plugin config dir
 * (ToolPkg.getConfigDir()), never in the Core generic preference store:
 * that store only opens files declared in the Rust preference schema, and
 * an undeclared file crashes the model picker with
 * "Undeclared preference owner" (Dec 9, 2026 model filter crash, fixed in
 * commit 0a3e051c4). Files in the plugin config dir have no such trap.
 */

import { defaultTriggerState, validateState, type TriggerState } from "./rules";

export const TRIGGER_STATE_FILE = "notification_triggers.json";

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

function statePath(deps: FileDeps): string {
  const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
  return `${dir}${TRIGGER_STATE_FILE}`;
}

function readContent(value: { content: string } | string): string {
  return typeof value === "string" ? value : value.content;
}

export async function loadTriggerState(deps: FileDeps): Promise<TriggerState> {
  const path = statePath(deps);
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(path);
  } catch {
    return defaultTriggerState();
  }
  if (!found.exists) return defaultTriggerState();
  const raw = readContent(await deps.files.read(path));
  if (raw.trim() === "") return defaultTriggerState();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Notification trigger state file is not valid JSON; rules were not loaded, and nothing was overwritten.");
  }
  return validateState(parsed);
}

export async function saveTriggerState(deps: FileDeps, state: TriggerState): Promise<void> {
  const path = statePath(deps);
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(path, JSON.stringify(validateState(state), null, 2));
}
