/** Describes the plugin-owned meaning of an opaque chat selection token. */
export type ChatSelection = { kind: "card" | "group" | "model"; id: string };

/** Parses the exact plugin selection format without guessing or selecting a default. */
export function parseChatSelection(selection: string): ChatSelection {
  if (typeof selection !== "string" || selection.trim() === "" || selection !== selection.trim()) throw new Error("chat selection is invalid");
  const parsed = /^(card|group|model):([^\s]+)$/u.exec(selection);
  if (parsed === null) throw new Error("Invalid plugin chat selection: " + selection);
  const kind = parsed[1];
  if (kind === "model" && parsed[2] !== "chat") throw new Error("Invalid model selection: " + selection);
  if (kind !== "card" && kind !== "group" && kind !== "model") throw new Error("Invalid chat selection kind: " + kind);
  return { kind, id: parsed[2] };
}
