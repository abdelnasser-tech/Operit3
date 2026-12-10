import { loadTriggerState, saveTriggerState, type FileDeps } from "./config";
import { pollNotifications } from "./poll";
import { realRuntimeForTools } from "./packages/runtime";

function fileDeps(): FileDeps {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

/** Runs one poll cycle. A failure here must never break the host clock hook. */
export async function onClock(): Promise<void> {
  try {
    await pollNotifications({ ...fileDeps(), runtime: realRuntimeForTools() });
  } catch {
    // Poll failures are recorded on the next successful poll's fresh set; never throw from a hook.
  }
}

/** Registers the 60-second poll plus start/resume checks, the daily_life reminder pattern. */
export function registerToolPkg(): boolean {
  ToolPkg.registerHostEventHook({
    id: "notification_triggers_clock", source: "interval",
    trigger: { kind: "interval", intervalMs: 60000 }, function: onClock,
  });
  ToolPkg.registerAppLifecycleHook({
    id: "notification_triggers_start", event: "application_on_create", function: onClock,
  });
  ToolPkg.registerHostEventHook({
    id: "notification_triggers_resume", source: "broadcast",
    trigger: { kind: "broadcast", topic: "app.lifecycle.resumed" }, function: onClock,
  });
  return true;
}

export { loadTriggerState, saveTriggerState };
