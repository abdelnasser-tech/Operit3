import type { Definition } from "./model";
import type { ChatUiRoutes } from "./ui-contributions";

/** Single package-owned definition used by route registration and freshly loaded API modules. */
export const definition: Definition = { id: "com.operit.memory_base", title: "Memory", icon: "Memory", order: 151 };

/** Stable registered route IDs, independent of any registration runtime's module state. */
export const memoryUiRoutes: ChatUiRoutes = {
  editor: `toolpkg:${definition.id}:ui:memory`,
  attachment: `toolpkg:${definition.id}:ui:memory-attachment`,
  status: `toolpkg:${definition.id}:ui:memory-status`,
  menu: `toolpkg:${definition.id}:ui:chat-input-memory`,
};
