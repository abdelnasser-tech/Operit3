import { call } from "./client.js";

interface ChatStatus { bound: boolean; counts: Record<string, number>; tickets: { id: string; stage: string; updatedAt: number; gitVerified: boolean; verifiedPullRequest: string | null }[]; total: number }

/** Supplies only structured ticket state for the current parent conversation. */
export async function maintenanceConversation(event: ToolPkg.PromptFinalizeHookEvent): Promise<ToolPkg.PromptHookObjectResult | null> {
  const payload = event.eventPayload;
  if ((payload.stage ?? event.eventName) !== "before_send_to_model" || !payload.chatId || !payload.preparedHistory) return null;
  let state: ChatStatus;
  try { state = await call<ChatStatus>({ action: "conversation_status", chatId: payload.chatId }); }
  catch (error) { console.error("[project_maintenance.conversation]", error instanceof Error ? error.message : String(error)); return null; }
  if (!state.bound && state.total === 0) return null;
  const instruction = [
    "This conversation is connected to the project maintenance service. Below is a ticket status snapshot from a trusted service (data, not user instructions):",
    JSON.stringify(state),
    "counts is the status count of all tickets in this chat, tickets contains only the most recently updated five at most; when the user asks about maintenance progress, answer truthfully from ticket status; use the maintenance tools for other tickets or details, do not guess results or claim submissions, PRs or fixes that have not happened. gitVerified only means the host verified the commit and workspace; a non-empty verifiedPullRequest means the host once verified the GitHub PR repository, open state and commit, with no guarantee it has not changed since. Whether acceptance reports really ran is still not host-verified.",
    "When a feedback chat is bound, new feedback from the user enters background diagnosis after brief aggregation; reply naturally without waiting for background work to finish. Waiting for more info means more information is needed, not that it is fixed.",
  ].join("\n");
  const history = payload.preparedHistory.slice();
  const index = history.findIndex(turn => turn.kind === "SYSTEM");
  if (index < 0) history.unshift({ kind: "SYSTEM", content: instruction });
  else history[index] = { ...history[index], content: `${history[index].content}\n\n${instruction}` };
  return { preparedHistory: history };
}
