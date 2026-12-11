import { parseChatSelection as parseSelection } from "./chat-selection";
import type { ChatSelection } from "./chat-selection";

/** Re-exports the shared chat selection parser for memory callers. */
export { parseSelection as parseChatSelection };
export type { ChatSelection };
