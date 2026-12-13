/* METADATA
{
    "api_version": "2.0.0",
 "name":"maintenance", "enabled_by_default":true,
 "display_name":{"zh":"项目维护","en":"Project maintenance"},
 "description":{"zh":"将用户反馈登记为后台维护工单，并查询实际进度。","en":"Record feedback and inspect background maintenance."},
 "tools":[
  {"name":"submit_feedback","description":"Save the original user feedback and start background diagnosis, returning a ticket immediately without blocking this conversation. Automatically uses the workspace bound to the current chat in the app.","parameters":[{"name":"feedback","type":"string","required":true,"description":"Original feedback, preserving the user wording"}]},
  {"name":"bind_feedback_chat","description":"Collect feedback using the workspace bound to the chat; later user messages are automatically aggregated into tickets. Set enabled=false to disable.","parameters":[{"name":"enabled","type":"boolean","required":true,"description":"Whether to enable collection"},{"name":"chat_id","type":"string","required":false,"description":"Target chat ID; omit to use the current chat"}]},
  {"name":"list_tickets","description":"Query maintenance tickets and their current status.","parameters":[]},
  {"name":"inspect_ticket","description":"Read-only check of a ticket project occupancy, subagent records and host conversation status; unknown does not mean the task has stopped.","parameters":[{"name":"id","type":"string","required":true,"description":"Ticket ID"}]},
  {"name":"get_ticket","description":"Get a ticket diagnosis, acceptance and real errors.","parameters":[{"name":"id","type":"string","required":true,"description":"Ticket ID"}]},
  {"name":"add_ticket_note","description":"Append user follow-up information to a ticket.","parameters":[{"name":"id","type":"string","required":true,"description":"Ticket ID"},{"name":"text","type":"string","required":true,"description":"Follow-up information"}]},
  {"name":"restart_ticket","description":"After checking unfinished work, restart a failed ticket or one waiting for more info.","parameters":[{"name":"id","type":"string","required":true,"description":"Ticket ID"}]}
 ]
}
*/
import { call, tickets } from "./client.js";
import type { Ticket } from "./model.js";
export async function submit_feedback(params: { feedback: string }): Promise<Ticket> {
  const parentChatId = getChatId();
  if (typeof parentChatId !== "string" || !parentChatId.trim()) throw new Error("Maintenance requires an actual parent chat");
  const ticket = await call<Ticket>({ action: "create", parentChatId, projectPath: "", source: "chat", feedback: params.feedback });
  return tickets.start(ticket.id);
}
export async function bind_feedback_chat(params: { enabled: boolean; chat_id?: string }): Promise<unknown> {
  const chatId = params.chat_id ?? getChatId();
  if (typeof chatId !== "string" || !chatId.trim()) throw new Error("Maintenance requires an actual chat");
  if (typeof params.enabled !== "boolean") throw new Error("enabled must be boolean");
  return call({ action: "bind_chat", chatId, enabled: params.enabled });
}
export async function list_tickets(): Promise<Ticket[]> { return tickets.list(); }
export async function inspect_ticket(params: { id: string }): Promise<unknown> { return tickets.inspect(params.id); }
export async function get_ticket(params: { id: string }): Promise<Ticket> { return tickets.get(params.id); }
export async function add_ticket_note(params: { id: string; text: string }): Promise<Ticket> { return tickets.note(params.id, params.text); }
export async function restart_ticket(params: { id: string }): Promise<Ticket> { return tickets.start(params.id); }
