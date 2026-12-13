import type { ChatDisplayParticipant } from "../api";
import { requireId } from "../validation";

/** Preserves the formal multi-round functional planner prompt formerly provided by Core. */
export const GROUP_ROLE_RESPONSE_PLANNER_PROMPT = "You are a group chat role speaking planner. Return only valid JSON.\n" +
"Task: plan the speaking order for this round. You can plan multiple rounds of conversation.\n" +
"Output format:\n" +
'{"rounds":[[{"id":"<member ID>","speak":true}],[{"id":"<member ID 2>","speak":true}]]}\n' +
"Rules:\n" +
"- Each round is an array containing the members who should speak in that round.\n" +
"- You can plan multiple rounds so members discuss with each other.\n" +
"- For a simple response, use a single round containing one or more members.\n" +
"- For a discussion, use multiple rounds (for example: member A speaks, then member B replies, then member A replies again).\n" +
"- You can omit members to skip them, or set speak=false.\n" +
'- If nobody should respond, return {"rounds":[[]]}.\n' +
"- Only use the member IDs provided.\n" +
"- Plan as many rounds as the discussion needs; there is no round limit.";

/** Identifies a formal planner entry without inferring aliases from display names. */
export interface GroupPlanEntry { id: string; speak: boolean }
/** Preserves explicit rounds, including intentional empty rounds and skipped speakers. */
export interface GroupResponsePlan { rounds: GroupPlanEntry[][] }

/** Requires real unique ordered member identities before invoking the functional model. */
function memberIds(participants: ChatDisplayParticipant[]): Set<string> {
  if (participants.length === 0) throw new Error("Group planner requires actual participants");
  const ids = new Set<string>();
  for (const participant of participants) {
    requireId(participant.id, "planner participant id"); requireId(participant.name, "planner participant name");
    if (ids.has(participant.id)) throw new Error("Duplicate planner participant: " + participant.id);
    ids.add(participant.id);
  }
  return ids;
}

/** Builds the original member-list and user-text protocol without adding guessed or default members. */
export function buildGroupPlannerPrompt(participants: ChatDisplayParticipant[], userText: string): string {
  memberIds(participants);
  if (typeof userText !== "string") throw new Error("Planner user text must be a string");
  const lines = participants.map(
    /** Publishes exactly the real ID and display name supplied by the plugin's ordered domain read. */
    participant => "- id: " + participant.id + ", name: " + participant.name,
  );
  return GROUP_ROLE_RESPONSE_PLANNER_PROMPT + "\nMember list:\n" + lines.join("\n") + "\n\nUser message:\n" + userText;
}

/** Requires a JSON object with the exact fields of the declared formal planner protocol. */
function object(value: unknown, keys: string[], path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(path + " must be an object");
  const result = value as Record<string, unknown>, actual = Object.keys(result);
  if (actual.length !== keys.length || actual.some(
    /** Rejects alternate containers, names and extra speculative planner fields. */
    key => keys.indexOf(key) < 0,
  )) throw new Error(path + " has unexpected or missing fields");
  return result;
}

/** Parses the single formal plan and rejects malformed output rather than selecting an automatic response order. */
export function parseGroupResponsePlan(raw: string, participants: ChatDisplayParticipant[]): GroupResponsePlan {
  const ids = memberIds(participants), value: unknown = JSON.parse(raw), root = object(value, ["rounds"], "group plan");
  if (!Array.isArray(root.rounds) || root.rounds.length === 0) throw new Error("Group plan requires one or more explicit rounds");
  const rounds: GroupPlanEntry[][] = [];
  for (let roundIndex = 0; roundIndex < root.rounds.length; roundIndex++) {
    const source: unknown = root.rounds[roundIndex];
    if (!Array.isArray(source)) throw new Error("Group plan round must be an array");
    const round: GroupPlanEntry[] = [], seen = new Set<string>();
    for (const sourceEntry of source) {
      const entry = object(sourceEntry, ["id", "speak"], "group plan entry"), id = requireId(entry.id, "planned participant id");
      if (!ids.has(id)) throw new Error("Unknown planned group participant: " + id);
      if (seen.has(id)) throw new Error("Duplicate participant in one group round: " + id);
      if (typeof entry.speak !== "boolean") throw new Error("Group plan speak must be a boolean");
      seen.add(id); round.push({ id, speak: entry.speak });
    }
    rounds.push(round);
  }
  return { rounds };
}

/** Calls the existing functional AI SDK directly and preserves the original model or parse failure without retry. */
export async function planGroupResponse(participants: ChatDisplayParticipant[], userText: string): Promise<GroupResponsePlan> {
  const content = buildGroupPlannerPrompt(participants, userText);
  const result = await Tools.Chat.call({ functionType: "ROLE_RESPONSE_PLANNER", turns: [{ kind: "user", content }], recordTokenUsage: true, enableThinking: false });
  if (typeof result.text !== "string") throw new Error("Group planner AI result has no real assistant text");
  return parseGroupResponsePlan(result.text, participants);
}
