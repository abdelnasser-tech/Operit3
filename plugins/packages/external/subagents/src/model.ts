import type { Chat } from "../../../../types/v200/chat.js";
import type { MessageSendOutcome } from "../../../../types/v200/results.js";

export const PACKAGE_ID = "com.operit.subagents";
export const CHANNEL = "subagents.control";
export const SCHEMA_VERSION = 1;
export const DEFAULT_WAIT_MS = 30_000;
export const MAX_ACTIVE_AGENTS = 32;
export const DEFAULT_CONCURRENCY = 4;

/** Describes the shared admission limit and the currently reserved execution slots. */
export interface Capacity { limit: number; active: number; available: number }

export interface AgentSettings { defaultWaitMs: number; allowNested: boolean; expandPanel: boolean; maxDepth: number; timeoutSeconds: number; notifyParent: boolean }
export const DEFAULT_SETTINGS: AgentSettings = { defaultWaitMs: DEFAULT_WAIT_MS, allowNested: true, expandPanel: false, maxDepth: 3, timeoutSeconds: 1800, notifyParent: true };

/** Validates all user-configurable execution and display preferences. */
export function parseSettings(value: unknown): AgentSettings {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid subagent settings");
  const input = value as Record<string, unknown>;
  if (!Number.isSafeInteger(input.defaultWaitMs) || (input.defaultWaitMs as number) < 1000 || (input.defaultWaitMs as number) > 30000 || typeof input.allowNested !== "boolean" || typeof input.expandPanel !== "boolean") throw new Error("Invalid subagent settings");
  const maxDepth = input.maxDepth === undefined ? DEFAULT_SETTINGS.maxDepth : input.maxDepth;
  const timeoutSeconds = input.timeoutSeconds === undefined ? DEFAULT_SETTINGS.timeoutSeconds : input.timeoutSeconds;
  const notifyParent = input.notifyParent === undefined ? DEFAULT_SETTINGS.notifyParent : input.notifyParent;
  if (!Number.isSafeInteger(maxDepth) || (maxDepth as number) < 1 || (maxDepth as number) > 32) throw new Error("maxDepth must be an integer from 1 to 32");
  if (!Number.isSafeInteger(timeoutSeconds) || ((timeoutSeconds as number) !== 0 && ((timeoutSeconds as number) < 10 || (timeoutSeconds as number) > 86400))) throw new Error("timeoutSeconds must be 0 (off) or 10 to 86400");
  if (typeof notifyParent !== "boolean") throw new Error("notifyParent must be boolean");
  return { defaultWaitMs: input.defaultWaitMs as number, allowNested: input.allowNested, expandPanel: input.expandPanel, maxDepth: maxDepth as number, timeoutSeconds: timeoutSeconds as number, notifyParent };
}

/** Rejects invalid concurrency settings before they reach storage or admission. */
export function concurrencyLimit(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > MAX_ACTIVE_AGENTS) throw new Error("Concurrency limit must be an integer from 1 to " + MAX_ACTIVE_AGENTS);
  return value as number;
}

/** Required commit check outcome recorded at subagent handoff. Blocked holds the handoff until an explicit user override. */
export interface HandoffCheck {
  status: "passed" | "blocked" | "not_configured" | "overridden" | "unavailable";
  detail: string;
  checkedAt: number;
  overrideReason?: string | null;
}

export type AgentStatus = "starting" | "running" | "completed" | "cancelled" | "failed" | "closing" | "closed" | "interrupted" | "timed_out";

/** Keeps the exact native outcome while excluding host result methods from durable records. */
export interface Receipt {
  response: string | null;
  outcome: MessageSendOutcome;
}

/** Stores one whole semantic message snapshot; revisions replace parts rather than append deltas. */
export interface MessageSnapshot {
  messageTimestamp: number;
  revision: number;
  parts: Chat.MessagePart[];
}

/** Describes one agent's latest turn without duplicating its potentially large streamed parts. */
export interface AgentSummary {
  schemaVersion: 1;
  id: string;
  parentChatId: string;
  chatId: string;
  name: string;
  task: string;
  participantId: string | null;
  status: AgentStatus;
  recoveryFence?: boolean;
  diagnostics?: Array<"terminal_capacity_exhausted">;
  runNumber: number;
  lastInput: string;
  createdAt: number;
  updatedAt: number;
  error: string | null;
  result: Receipt | null;
  depth?: number;
  model?: string | null;
  allowedTools?: string[] | null;
  deniedTools?: string[];
  permissionMode?: "inherit" | "read_only";
  startedAt?: number;
  finishedAt?: number | null;
  toolCount?: number;
  queuedSteering?: string[];
  handoffCheck?: HandoffCheck | null;
}

/** Persists current execution details independently of the parent composer's small status record. */
export interface Agent extends AgentSummary {
  messages: MessageSnapshot[];
}

/** Publishes only the children belonging to one exact originating conversation. */
export interface ParentSnapshot {
  schemaVersion: 1;
  agents: AgentSummary[];
}

/** Reports the observed turns; timeout belongs to this wait, never to the agents themselves. */
export interface WaitResult {
  timed_out: boolean;
  agents: AgentSummary[];
}

export interface TerminalCleanupResult { closed: string[]; retained: string[] }

export type Request =
  | { action: "spawn"; parentChatId: string; task: string; name: string; participantId: string | null; model?: string | null; allowedTools?: string[] | null; deniedTools?: string[]; permissionMode?: "inherit" | "read_only" }
  | { action: "list"; parentChatId: string }
  | { action: "wait"; parentChatId: string; agentIds: string[]; timeoutMs: number }
  | { action: "send"; parentChatId: string; agentId: string; message: string; interrupt: boolean; steer?: boolean }
  | { action: "close" | "close_if_completed" | "release_idle_terminals"; parentChatId: string; agentId: string }
  | { action: "override_handoff"; parentChatId: string; agentId: string; reason: string };

export type Response = AgentSummary | ParentSnapshot | WaitResult | TerminalCleanupResult;

/** Requires authored nonblank text without silently converting or replacing invalid input. */
export function requireText(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new Error(label + " must be nonblank text");
  return value;
}

/** Formats an actual thrown value for the task record and diagnostics. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Projects a durable agent into its small composer and tool representation. */
export function summary(agent: Agent): AgentSummary {
  const { messages, diagnostics: _diagnostics, ...value } = agent;
  // Derive this from the latest semantic snapshots rather than trusting the
  // agent's prose or retaining evidence removed by a later message revision.
  const exhausted = messages.some(message => message.parts.some(part =>
    part.kind === "tool_result" && part.attributes.status === "error" &&
    (part.toolName === "super_admin:bash" || part.toolName === "super_admin:zsh" ||
      part.toolName === "super_admin:shell" || part.toolName === "super_admin:powershell" ||
      part.toolName === "create_terminal_session") &&
    /^<error>Host service capacity exhausted: [^<]+<\/error>$/.test(part.content.trim())
  ));
  const toolCount = messages.reduce((n, m) => n + m.parts.filter(part => part.kind === "tool_call").length, 0);
  const base = { ...value, toolCount };
  return exhausted ? { ...base, diagnostics: ["terminal_capacity_exhausted" as const] } : base;
}

/** Separates terminal task states from execution and cancellation still in progress. */
export function isActive(status: AgentStatus): boolean {
  return status === "starting" || status === "running" || status === "closing";
}

/** Validates durable records before they can drive controls or be displayed as execution state. */
export function parseAgent(value: unknown): Agent {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid subagent record");
  const agent = value as Agent;
  if (agent.schemaVersion !== SCHEMA_VERSION) throw new Error("Unsupported subagent schema version");
  if (agent.recoveryFence !== undefined && typeof agent.recoveryFence !== "boolean") throw new Error("Invalid recovery fence");
  for (const field of ["id", "parentChatId", "chatId", "name", "task", "lastInput"] as const) requireText(agent[field], field);
  const statuses: AgentStatus[] = ["starting", "running", "completed", "cancelled", "failed", "closing", "closed", "interrupted", "timed_out"];
  if (statuses.indexOf(agent.status) === -1) throw new Error("Invalid subagent status");
  if (!Number.isSafeInteger(agent.runNumber) || agent.runNumber < 1) throw new Error("Invalid subagent turn number");
  if (!Number.isFinite(agent.createdAt) || !Number.isFinite(agent.updatedAt)) throw new Error("Invalid subagent timestamps");
  if (agent.participantId !== null) requireText(agent.participantId, "participantId");
  if (agent.error !== null && typeof agent.error !== "string") throw new Error("Invalid subagent error");
  if (!Array.isArray(agent.messages)) throw new Error("Invalid subagent message snapshots");
  for (const message of agent.messages) {
    if (!Number.isSafeInteger(message.messageTimestamp) || !Number.isSafeInteger(message.revision) || !Array.isArray(message.parts)) throw new Error("Invalid subagent message snapshot");
  }
  if (agent.result !== null) {
    if (typeof agent.result !== "object" || agent.result.outcome === null || typeof agent.result.outcome !== "object") throw new Error("Invalid subagent receipt");
    if (agent.result.response !== null && typeof agent.result.response !== "string") throw new Error("Invalid subagent response");
    const outcome = agent.result.outcome;
    if (outcome.type !== "committed" && outcome.type !== "not_persisted" && outcome.type !== "blocked" && outcome.type !== "consumed") throw new Error("Invalid subagent outcome");
    if ((outcome.type === "committed" || outcome.type === "not_persisted") && outcome.status !== "completed" && outcome.status !== "cancelled") throw new Error("Invalid native turn status");
  }
  return agent;
}
