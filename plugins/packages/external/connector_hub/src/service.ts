import { CHANNELS, PACKAGE, type Channel, type Connector, type ChannelStatus, type Dashboard, type History,
  type HistoryMessage, type Media, type Message, type Request, type Responses, type RouteRequest, type SendFields } from "./api.js";
import type { Storage } from "../../../../types/v200/storage.js";

export const IPC = "connector-hub.console";
const providers: Record<Channel, string> = { qq: "com.operit.qqbot_bundle", wechat: "com.operit.wechat_bot", feishu: "com.operit.feishu_bot" };
const labels = { qq: "QQ Bot", wechat: "WeChat Bot", feishu: "Feishu Bot" };
const maintenance = "com.operit.project_maintenance";
const routeActions = new Set(["status", "conversations", "open_chat", "history", "active_context", "subscribe", "peek", "ack", "configure", "reply", "send"]);
export type Manage = { action: "manage"; channel: Channel } & (
  | { command: "start" | "stop" | "test"; autoReply?: boolean }
  | { command: "group_auto_reply"; enabled: boolean }
  | { command: "connect"; appId: string; appSecret: string }
  | { command: "login_start" | "login_cancel" | "login_status" | "logout" }
  | { command: "login_verify"; code: string }
);
export type ManagementStatus = ChannelStatus & {
  replyActivity?: {
    received: number;
    replied: number;
    failed: number;
    running: boolean;
    directEnabled: boolean;
    groupMode: "off" | "mentioned" | "all" | "ai";
  };
  login?: { state: string; qrContent: string; expiresAt: number; error: string };
};
export type ConsoleDashboard = Omit<Dashboard, "connectors"> & {
  connectors: (Connector & { status?: ManagementStatus })[];
};
export type ConsoleAttachment = { fileName: string; mimeType: string; contentBase64: string };
export type ConsoleRequest = Request | Manage | ({ action: "console_reply"; channel: Channel; conversationKey: string; key: string } & SendFields)
  | { action: "attachment"; channel: Channel; conversationKey: string; messageId: string; index: number };

async function bot<T>(channel: Channel, payload: object): Promise<T> {
  if (!CHANNELS.includes(channel)) throw Error("Unknown external channel");
  try { return await ToolPkg.callDependency<object, T>(providers[channel], "channel.v1", payload); }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/ToolPkg container not found|(?:package|extension owner|public API owner) is disabled|Dependency version mismatch|Public API not found/i.test(message)) {
      throw Error(`${labels[channel]} is not installed, not enabled, or too old`);
    }
    throw Error(message.replace(/(?:https?|wss):\/\/[^\s"<>]+/g, "[connection address]").slice(0, 400));
  }
}

async function dashboard(): Promise<Dashboard> {
  const rows = await Promise.all(CHANNELS.map(async channel => {
    try {
      const status = await bot<ChannelStatus>(channel, { action: "status" });
      const connector: Connector = { channel, available: true, status };
      try { return { connector, conversations: (await bot<Responses["conversations"]>(channel, { action: "conversations" })).conversations }; }
      catch (error) { connector.issue = String(error instanceof Error ? error.message : error); return { connector, conversations: [] }; }
    } catch (error) {
      return { connector: { channel, available: false, issue: String(error instanceof Error ? error.message : error) }, conversations: [] };
    }
  }));
  return { connectors: rows.map(row => row.connector), conversations: rows.flatMap(row => row.conversations).sort((a, b) => b.lastMessageAt - a.lastMessageAt) };
}

function sanitizedMessage(message: Message): Message {
  const context = message.context ?? {};
  const scene = message.channel === "wechat" ? "c2c" : context.scene;
  let plainText = false;
  const media: { kind: string; name?: string }[] = [];
  if (message.channel === "wechat" && Array.isArray(context.items)) {
    const kinds: Record<number, string> = { 2: "image", 3: "audio", 4: "file", 5: "video" };
    plainText = context.items.every(item => item?.type === 1 && !item.ref_msg);
    for (const item of context.items.slice(0, 20)) {
      const kind = kinds[item?.type]; if (kind) media.push({ kind });
      const quoted = kinds[item?.ref_msg?.message_item?.type]; if (quoted) media.push({ kind: quoted });
    }
  } else if (message.channel === "qq") {
    const raw = context.raw as { attachments?: unknown } | undefined;
    const attachments = (message as Message & { attachments?: { kind?: string; filename?: string }[] }).attachments;
    const keys = new Set(["id", "content", "timestamp", "author", "group_openid", "channel_id", "guild_id", "attachments"]);
    plainText = !!raw && Object.keys(raw).every(key => keys.has(key)) && (!raw.attachments || Array.isArray(raw.attachments) && !raw.attachments.length);
    for (const item of attachments?.slice(0, 20) ?? []) media.push({ kind: item.kind || "file" });
  } else if (message.channel === "feishu" && Array.isArray(context.resources)) {
    for (const item of context.resources.slice(0, 20)) if (typeof item?.kind === "string") media.push({ kind: item.kind, name: typeof item.name === "string" ? item.name.slice(0, 150) : undefined });
    plainText = context.messageType === "text" && !media.length && !context.parentId;
  }
  const { key, channel, accountId, messageId, conversationId, authorId, text, timestamp, autoReplyEnabled } = message;
  return { key, channel, accountId, messageId, conversationId, authorId, text, timestamp, autoReplyEnabled, context: { scene, media, plainText } };
}

function validateSend(channel: Channel, fields: SendFields): void {
  const parts = [fields.text, fields.media, fields.markdown, fields.post, fields.card].filter(part => part !== undefined);
  if (parts.length !== 1) throw Error("Send one content type at a time");
  if (fields.markdown && channel !== "qq" || fields.post && channel !== "feishu" || fields.card && channel === "wechat") throw Error("This channel does not support this message type");
}

async function deliver(channel: Channel,
  route: { action: "reply"; key: string; quote?: true } | { action: "send"; conversationKey: string },
  fields: SendFields): Promise<{ response: null }> {
  validateSend(channel, fields);
  if (route.action === "send" && channel === "wechat") throw Error("This channel needs a reply to a received message");
  const { text, media, markdown, post, card } = fields;
  await bot(channel, { ...route, text, media, markdown, post, card });
  return { response: null };
}

function replyKey(history: History, messageId: string): string {
  const { channel, accountId, scene, conversationId } = history.conversation;
  const base = [channel, accountId, conversationId, messageId];
  if (channel === "feishu") return JSON.stringify(base);
  if (channel === "qq") base.splice(2, 0, scene);
  return base.map(encodeURIComponent).join(":");
}

let legacyDb: Promise<Storage.ObjectDatabase> | undefined;
async function legacyOutgoing(conversationKey: string): Promise<HistoryMessage[]> {
  try {
    const db = await (legacyDb ??= Tools.Storage.objects.open({ path: ToolPkg.getLocalDataDir() + "/outgoing.sqlite" }).catch(error => { legacyDb = undefined; throw error; }));
    return (await db.collection<HistoryMessage[]>("history").get(conversationKey))?.value ?? [];
  } catch { return []; }
}

async function history(channel: Channel, payload: Extract<RouteRequest, { action: "history" }>): Promise<History> {
  const value = await bot<History & { latestInboundId?: string }>(channel, payload);
  if (value.conversation.channel !== channel || value.conversation.key !== payload.conversationKey) throw Error("Conversation source mismatch");
  const out = await legacyOutgoing(payload.conversationKey);
  const rows = [...value.messages.map(({ messageId, authorName, text, timestamp, receivedAt, media, direction, delivery }) => (
    { messageId, authorName, text, timestamp, receivedAt, media, ...(direction === "outgoing" ? { direction, delivery } : { replyKey: replyKey(value, messageId) }) }
  )), ...out.filter(item => payload.before === undefined || item.receivedAt < payload.before)].sort((a, b) => a.receivedAt - b.receivedAt);
  const limit = payload.limit ?? 20;
  return { conversation: value.conversation, messages: rows.slice(-limit), truncated: value.truncated || rows.length > limit,
    ...(value.latestInboundId ? { latestReplyKey: replyKey(value, value.latestInboundId) } : {}) };
}

export async function dispatch(payload: Request, caller: string): Promise<unknown> {
  if (!payload || typeof payload !== "object" || !caller) throw Error("Invalid connector request");
  if (payload.action === "dashboard") return dashboard();
  if (!routeActions.has(payload.action)) throw Error("Unknown connector operation");
  const { channel, ...body } = payload;
  switch (payload.action) {
    case "configure":
      if (caller !== maintenance) throw Error("No permission to migrate old collection settings");
      return bot(channel, { action: "configure", capture: payload.capture, conversationIds: payload.conversationIds, channelOnlyWhenNoAuto: payload.channelOnlyWhenNoAuto });
    case "history": return history(channel, payload);
    case "subscribe": return bot(channel, { action: "subscribe", routes: payload.routes, consumerId: caller });
    case "peek": {
      if (typeof payload.conversationKey !== "string" || !payload.conversationKey) throw Error("Missing conversation key");
      const result = await bot<Responses["peek"]>(channel, { action: "peek", conversationKey: payload.conversationKey, limit: payload.limit, consumerId: caller });
      return { messages: result.messages.map(sanitizedMessage) };
    }
    case "ack": return bot(channel, { action: "ack", key: payload.key, consumerId: caller });
    case "reply": return deliver(channel, { action: "reply", key: payload.key }, payload);
    case "send": return deliver(channel, { action: "send", conversationKey: payload.conversationKey }, payload);
    default: return bot(channel, body);
  }
}

export async function consoleRequest(payload: ConsoleRequest): Promise<unknown> {
  if (payload.action === "attachment") {
    const { channel, ...request } = payload;
    const result = await bot<ConsoleAttachment>(channel, request).catch(() => { throw Error("Cannot read attachment; it may have expired, lack permission, or exceed 8 MiB"); });
    const { fileName, mimeType, contentBase64 } = result;
    if (typeof contentBase64 !== "string" || !contentBase64 || contentBase64.length > Math.ceil((8 * 1024 * 1024) / 3) * 4) throw Error("Attachment content is invalid or exceeds 8 MiB");
    return {fileName: typeof fileName === "string" ? fileName.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f:]/g, "_").slice(0,150) : "Attachment",
      mimeType: typeof mimeType === "string" && /^[\w.+-]+\/[\w.+-]+$/.test(mimeType) ? mimeType : "application/octet-stream", contentBase64};
  }
  if (payload.action === "manage") {
    const { channel, ...command } = payload;
    if (command.command === "group_auto_reply" && channel !== "feishu") throw Error("This setting only applies to Feishu");
    return bot<ManagementStatus>(channel, command);
  }
  if (payload.action === "console_reply") {
    const { conversationKey, key, channel } = payload;
    const existing = await history(channel, { action: "history", channel, conversationKey, limit: 50 });
    if (!key || existing.latestReplyKey !== key && !existing.messages.some(item => item.replyKey === key)) throw Error("This message is not in recent conversation records; refresh and retry");
    return deliver(channel, { action: "reply", key, ...(channel === "qq" ? { quote: true } : {}) }, payload);
  }
  return dispatch(payload, PACKAGE);
}
