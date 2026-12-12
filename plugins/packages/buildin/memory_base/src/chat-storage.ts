import { markerObject } from "./chat-markers";
import { assertInteger, requireId } from "./validation";

/** Reads only the actual author ID attached by Core; execution settings are never stored here. */
export async function readMessageAuthor(chatId: string, messageTimestamp: number, variantIndex: number): Promise<string | null> {
  requireId(chatId, "chat id");
  assertInteger(messageTimestamp, "message timestamp", 0);
  assertInteger(variantIndex, "message variant index", 0);
  const { extension } = await Tools.Chat.readExtension({ kind: "message", chatId, messageTimestamp, variantIndex });
  if (extension === null) return null;
  const identity = markerObject(extension, "message author identity");
  if (Object.keys(identity).length !== 1) throw new Error("Invalid message author identity");
  return requireId(identity.participantId, "message author participant id");
}
