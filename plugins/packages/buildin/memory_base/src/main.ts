import memoryMenuScreen from "./ui/chat-input-memory/index.ui.js";
import memoryStatusScreen from "./ui/memory-status/index.ui.js";
import memoryScreen from "./ui/memory/index.ui.js";
import attachmentScreen from "./ui/memory-attachment/index.ui.js";
import { registerUiRequestChannel, registerServiceLifecycle, register } from "./host";
import { registerDomainCommands } from "./commands";
import { registerDomainApis } from "./public-api";
import { registerMemoryJobHooks } from "./memory-jobs/hooks";
import { registerMemoryRecallHook } from "./memory-recall";
import { connectParticipantSource, createCharacterCardsParticipantSource } from "./participant-source";
export * from "./commands";
export * from "./public-api";
export { onServiceInitialize } from "./host";
export { onMemoryMessagePersisted, onMemoryInterval } from "./memory-jobs/hooks";
export { onMemoryRecallPromptInput } from "./memory-recall";
import { definition } from "./definition";
/** Connects the character side for every evaluated runtime, not just the registration-only module. Characters off means a null source and model-only memory. */
connectParticipantSource(createCharacterCardsParticipantSource());
/** Declares IPC handlers when the main runtime is evaluated; no business service is opened. */
registerUiRequestChannel();
/** Registers plugin-owned domain commands, typed public APIs, and independent memory surfaces. */
export function registerToolPkg(): boolean {
  registerDomainCommands();
  registerDomainApis();
  registerServiceLifecycle();
  registerMemoryJobHooks();
  registerMemoryRecallHook();
  return register(definition, memoryScreen, attachmentScreen, memoryMenuScreen, memoryStatusScreen);
}
