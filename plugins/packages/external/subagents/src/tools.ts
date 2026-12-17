/* METADATA
{
    "api_version": "2.0.0",
  "name": "subagents",
  "enabled_by_default": true,
  "display_name": { "zh": "子代理", "en": "Subagents" },
  "description": {
    "zh": "子代理支持并发：独立任务可连续创建多个代理，不必每创建一个就等待。先用 get_capacity 查询空间共享上限与空位，按空位分批创建，再用 wait_agent 等待任一完成；任务应自包含，子代理不继承聊天历史。",
    "en": "Subagents run concurrently: spawn independent tasks before waiting. Use get_capacity to check shared slots, dispatch within the limit, then wait for any completion. Children inherit configuration, not chat history; give each a self-contained task. Nested delegation can be disabled in settings."
  },
  "tools": [
    {
      "name": "spawn_agent",
      "description": "Create and start an independent subagent, returning the agent ID immediately without waiting for completion. Independent tasks can run at the same time; check the current space concurrency limit and available slots with get_capacity first. At the limit, wait for existing agents to finish before creating more. The task should be self-contained.",
      "parameters": [
        { "name": "name", "type": "string", "required": true, "description": "Short task name shown above the input box" },
        { "name": "task", "type": "string", "required": true, "description": "Self-contained task instructions and necessary background" },
        { "name": "model", "type": "string", "required": false, "description": "Requested model label; omit to inherit the parent chat model. Recorded and shown on the card" },
        { "name": "allowed_tools", "type": "array", "required": false, "description": "Optional tool allowlist; child scope is the intersection with the parent scope, never wider" },
        { "name": "denied_tools", "type": "array", "required": false, "description": "Tools blocked for this subagent, enforced by intercept hook" },
        { "name": "permission_mode", "type": "string", "required": false, "description": "inherit (default) or read_only; read_only blocks mutating tools" }
      ]
    },
    {
      "name": "get_capacity",
      "description": "Query the shared subagent concurrency limit for the whole space, the number running or starting, and available slots. Available slots are only a snapshot at query time; other conversations may start tasks at the same time.",
      "parameters": []
    },
    {
      "name": "wait_agent",
      "description": "Wait for the current round of the specified subagents, returning as soon as any finishes. Without a timeout, the user default wait time is used; a timeout only ends this wait while tasks keep running.",
      "parameters": [
        { "name": "agent_ids", "type": "array", "required": true, "description": "1..16 unique subagent IDs from this chat" },
        { "name": "timeout_ms", "type": "integer", "required": false, "description": "Wait milliseconds, 1..30000; omit to use the settings page default" }
      ]
    },
    {
      "name": "send_input",
      "description": "Send a new instruction to a subagent. interrupt=true requests cancellation of the current round and sends after it really ends; false errors clearly while still running. Closed subagents cannot receive more.",
      "parameters": [
        { "name": "agent_id", "type": "string", "required": true, "description": "Subagent ID created in this chat" },
        { "name": "message", "type": "string", "required": true, "description": "New instruction" },
        { "name": "interrupt", "type": "boolean", "required": false, "description": "Whether to interrupt the current round, default false" },
        { "name": "steer", "type": "boolean", "required": false, "description": "Queue guidance delivered as the next round when the current round finishes, without interrupting" }
      ]
    },
    {
      "name": "close_agent",
      "description": "Cancel and close a subagent and its descendants, waiting for execution to actually stop. Conversation and execution records are kept; finished subagents should also be closed explicitly.",
      "parameters": [ { "name": "agent_id", "type": "string", "required": true, "description": "Subagent ID created in this chat" } ]
    },
    {
      "name": "override_handoff_check",
      "description": "Override a subagent handoff blocked by failing required commit checks. Only call this when the user explicitly said to override, with their reason. The failure record stays on the agent, the parent is notified, and held steering is released.",
      "parameters": [
        { "name": "agent_id", "type": "string", "required": true, "description": "Subagent ID created in this chat" },
        { "name": "reason", "type": "string", "required": true, "description": "The user reason for overriding, recorded with the handoff" }
      ]
    },
    {
      "name": "list_agents",
      "description": "List this chat subagents, rounds, running status and final results.",
      "parameters": []
    }
  ]
}
*/
import { Agents } from "./client.js";
import { requireText, type AgentSummary, type Capacity, type ParentSnapshot, type WaitResult } from "./model.js";

/** Captures the real tool origin before any IPC await; caller-authored parent IDs are never accepted. */
function parentChat(): string {
  return requireText(getChatId(), "authenticated chatId");
}

/** Starts a self-contained task with the actual host-selected participant identity. */
export async function spawn_agent(params: { name: string; task: string; model?: string; allowed_tools?: string[]; denied_tools?: string[]; permission_mode?: string }): Promise<AgentSummary> {
  const parentChatId = parentChat();
  const participant = getCallerParticipantId();
  return Agents.spawn(parentChatId, params.name, params.task, participant === undefined ? null : requireText(participant, "authenticated participantId"), {
    model: params.model ?? null, allowedTools: params.allowed_tools ?? null,
    deniedTools: params.denied_tools ?? [], permissionMode: params.permission_mode === "read_only" ? "read_only" : "inherit",
  });
}

/** Exposes the same shared admission counters used by the manager. */
export async function get_capacity(): Promise<Capacity> { return Agents.capacity(); }

/** Observes a bounded wait without replacing, resubmitting or cancelling the selected tasks. */
export async function wait_agent(params: { agent_ids: string[]; timeout_ms?: number }): Promise<WaitResult> {
  const parentChatId = parentChat();
  const timeout_ms = params.timeout_ms === undefined ? (await Agents.settings()).defaultWaitMs : params.timeout_ms;
  return Agents.wait(parentChatId, params.agent_ids, timeout_ms);
}

/** Sends one follow-up with an explicit interruption policy. */
export async function send_input(params: { agent_id: string; message: string; interrupt?: boolean; steer?: boolean }): Promise<AgentSummary> {
  const { interrupt = false, steer = false } = params;
  return Agents.send(parentChat(), params.agent_id, params.message, interrupt, steer);
}

/** Closes only an agent owned by the actual calling conversation. */
export async function close_agent(params: { agent_id: string }): Promise<AgentSummary> {
  return Agents.close(parentChat(), params.agent_id);
}

/** Overrides a blocked handoff only with the explicit user reason. */
export async function override_handoff_check(params: { agent_id: string; reason: string }): Promise<AgentSummary> {
  return Agents.overrideHandoff(parentChat(), params.agent_id, params.reason);
}

/** Discovers children and terminal receipts without waiting for an active task. */
export async function list_agents(): Promise<ParentSnapshot> {
  return Agents.list(parentChat());
}
