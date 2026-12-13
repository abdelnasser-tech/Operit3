import type { Chat } from "../../../../types/v200/chat";

export interface Rule {
  chatId: string; title: string; enabled: boolean; originalChatId: string | null;
  prompt: string; charDelayMs: number; importCursor: number; historyCopied: boolean;
  links: { display: number; original: number }[];
}
export interface Task {
  id: string; chatId: string; originalChatId: string; runtime: Chat.Runtime;
  input: Chat.TurnInput; notifyReply: boolean;
  status: "queued" | "running" | "completed" | "failed" | "interrupted";
  createdAt: number; error: string; displayed: number;
}
export interface State { version: 2; rules: Rule[]; tasks: Task[] }
export interface Segment { text: string; delayMs?: number }
export interface PublishRequest { sessionId: string; messageId: string; segments: Segment[] }
export const DEFAULT_PROMPT = "Based on the current exchange, decide for yourself what to show the user and which messages to split it into. Each segment expresses one natural idea and keeps the answers, explanations and results the user needs. You may respond first, then use tools, then add results. Not every step needs to be shown to the user.";
export function defaultRule(chatId: string, title: string): Rule {
  return { chatId, title, enabled: false, originalChatId: null, prompt: DEFAULT_PROMPT, charDelayMs: 35, importCursor: 0, historyCopied: false, links: [] };
}
export function validateRule(value: Rule): Rule {
  if (!value || typeof value.chatId !== "string" || !value.chatId.trim() || typeof value.title !== "string" ||
      typeof value.enabled !== "boolean" || typeof value.prompt !== "string" || !value.prompt.trim() || value.prompt.length > 8000 ||
      !Number.isInteger(value.charDelayMs) || value.charDelayMs < 0 || value.charDelayMs > 150)
    throw new Error("Select a conversation, fill in the presentation prompt, and set per-character delay to 0-150 milliseconds");
  return value;
}
export function validateSegments(value: unknown): Segment[] {
  if (!Array.isArray(value) || !value.length || value.length > 32) throw new Error("Provide 1-32 message segments each time");
  let length = 0;
  for (const segment of value) {
    if (!segment || typeof segment.text !== "string" || !segment.text.trim() || segment.text.length > 12000 ||
        (segment.delayMs !== undefined && (!Number.isInteger(segment.delayMs) || segment.delayMs < 0 || segment.delayMs > 3000)))
      throw new Error("Message text must be 1-12000 characters and segment delay 0-3000 milliseconds");
    length += segment.text.length;
  }
  if (length > 48000) throw new Error("Total text length per presentation must not exceed 48000 characters");
  return value.map(item => ({ text: item.text, ...(item.delayMs === undefined ? {} : { delayMs: item.delayMs }) }));
}
export function validateState(value: unknown): State {
  const state = value as State;
  if (!state || state.version !== 2 || !Array.isArray(state.rules) || !Array.isArray(state.tasks)) throw new Error("Segmented Chat storage format error");
  const ids = new Set<string>();
  for (const rule of state.rules) {
    validateRule(rule);
    if (ids.has(rule.chatId) || (rule.originalChatId !== null && (typeof rule.originalChatId !== "string" || !rule.originalChatId || rule.originalChatId === rule.chatId)) ||
        !Number.isSafeInteger(rule.importCursor) || rule.importCursor < 0 || typeof rule.historyCopied !== "boolean" ||
        !Array.isArray(rule.links) || rule.links.some(link => !Number.isSafeInteger(link.display) || !Number.isSafeInteger(link.original)))
      throw new Error("Segmented Chat configuration is corrupted");
    ids.add(rule.chatId);
  }
  if (state.rules.some(rule => rule.originalChatId !== null && ids.has(rule.originalChatId))) throw new Error("The original child conversation cannot also be the presentation conversation");
  const taskIds = new Set<string>();
  for (const task of state.tasks) {
    if (!task || typeof task.id !== "string" || taskIds.has(task.id) || typeof task.chatId !== "string" || typeof task.originalChatId !== "string" ||
        !["queued", "running", "completed", "failed", "interrupted"].includes(task.status) || !task.input || typeof task.input.text !== "string" ||
        !Array.isArray(task.input.attachments) || (task.runtime !== "main" && task.runtime !== "floating") ||
        !Number.isSafeInteger(task.createdAt) || !Number.isInteger(task.displayed) || task.displayed < 0 || typeof task.error !== "string")
      throw new Error("Segmented Chat task record is corrupted");
    taskIds.add(task.id);
  }
  return state;
}
