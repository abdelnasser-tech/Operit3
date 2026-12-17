import { openPlanDatabase } from "./plan_mode_plan_file.js";
import { isPlanModeToolNameWellFormed } from "./plan_mode_tool_filter.js";

/** Reads the planning flag from synchronized plugin state. */
export async function isPlanModeEnabledForChat(chatId: string): Promise<boolean> {
  const entry = await (await openPlanDatabase()).collection("modes").get(chatId);
  if (entry === null) return false;
  if (entry.value !== true) throw new Error("Persisted plan mode flag is invalid");
  return true;
}

/** Enables planning for a chat across the device space. */
export async function enablePlanModeForChat(chatId: string): Promise<void> {
  await (await openPlanDatabase()).collection("modes").put(chatId, true);
}

/** Removes the synchronized planning flag for the chat. */
export async function disablePlanMode(chatId: string): Promise<void> {
  await (await openPlanDatabase()).collection("modes").remove(chatId);
}

/** Reads the exact tool names the user allowed for one planning chat. */
export async function readPlanModeGuardExceptions(chatId: string): Promise<string[]> {
  const entry = await (await openPlanDatabase()).collection("guard_exceptions").get(chatId);
  if (entry === null) return [];
  const value = entry.value as { tools?: unknown } | null;
  if (
    value === null ||
    typeof value !== "object" ||
    !Array.isArray(value.tools) ||
    value.tools.some(
      (tool) => typeof tool !== "string" || !isPlanModeToolNameWellFormed(tool)
    )
  ) {
    throw new Error("Persisted plan mode guard exceptions are invalid");
  }
  return [...new Set(value.tools as string[])].sort();
}

/** Stores one user-approved exact tool name for a planning chat. */
export async function allowPlanModeGuardTool(chatId: string, toolName: string): Promise<string[]> {
  if (!isPlanModeToolNameWellFormed(toolName)) {
    throw new Error("Tool name must be an exact tool name, for example read_file or package:tool");
  }
  const tools = await readPlanModeGuardExceptions(chatId);
  if (!tools.includes(toolName)) {
    tools.push(toolName);
    tools.sort();
    await (await openPlanDatabase()).collection("guard_exceptions").put(chatId, { tools });
  }
  return tools;
}

/** Removes one user-approved exact tool name from a planning chat. */
export async function denyPlanModeGuardTool(chatId: string, toolName: string): Promise<string[]> {
  if (!isPlanModeToolNameWellFormed(toolName)) {
    throw new Error("Tool name must be an exact tool name, for example read_file or package:tool");
  }
  const tools = (await readPlanModeGuardExceptions(chatId)).filter((tool) => tool !== toolName);
  const collection = (await openPlanDatabase()).collection("guard_exceptions");
  if (tools.length === 0) {
    await collection.remove(chatId);
  } else {
    await collection.put(chatId, { tools });
  }
  return tools;
}
