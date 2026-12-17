/** Public goal interface for dependent packages; goals belong to actual chat identities. */
export interface GoalRecord {
  objective: string;
  criteria: string;
  status: "active" | "paused" | "completed";
  startedAt: number;
  updatedAt: number;
  rounds: number;
  inputTokens: number;
  outputTokens: number;
  verdicts: Array<{ decision: string; reason: string; missing: string; round: number; at: number }>;
  budgetPauseReason?: string;
}
export function read(chatId: string): Promise<GoalRecord | null> {
  return ToolPkg.callDependency("com.operit.goal_mode_bundle", "goal.read", { chatId });
}
export function create(chatId: string, objective: string, criteria?: string): Promise<GoalRecord> {
  return ToolPkg.callDependency("com.operit.goal_mode_bundle", "goal.create", { chatId, objective, criteria });
}
export function status(chatId: string, status: GoalRecord["status"]): Promise<GoalRecord | null> {
  return ToolPkg.callDependency("com.operit.goal_mode_bundle", "goal.status", { chatId, status });
}
