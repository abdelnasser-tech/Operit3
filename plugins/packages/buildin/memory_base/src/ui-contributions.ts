import type { JsonValue } from "./model";
import type { DomainInput, DomainOperation, DomainOutput } from "./api";
import { parseDomainPayload, record } from "./domain";
import { type PresentationCancel, type PresentationComplete, type ScreenSession, type ScreenPresentation, type PresentedScreen, type ScreenResult, createScreenSession, parseScreenResult } from "./presentation";
import { traceMemoryLoad } from "./diagnostics";

/** Separates the memory editor from the attachment, status, and menu routes. */
export interface ChatUiRoutes { readonly editor: string; readonly attachment: string; readonly status: string; readonly menu: string }
/** Uses the existing owner-qualified route identifier, never a package-specific host entry point. */
export interface UiAction { routeId: string; input: JsonValue }
/** Carries the locked generic text-attachment completion value, without domain owner information. */
export interface TextAttachment { type: "text"; name: string; content: string; mediaType: "text/plain" }

/** Carries the existing typed main-runtime domain IPC envelope used by UI and memory tools. */
export type DomainMessage<K extends DomainOperation = DomainOperation> = { [P in K]: { operation: P; input: DomainInput<P> } }[K];

/** Validates operation membership and all declared input fields using the service's actual domain parser. */
export function parseDomainMessage(value: unknown): DomainMessage {
  const envelope = record(value, "memory.domain"), keys = Object.keys(envelope);
  if (keys.length !== 2 || !keys.every(
    /** Rejects protocol spellings other than the established operation/input fields. */
    key => key === "operation" || key === "input",
  )) throw new Error("memory.domain requires exactly operation and input");
  if (typeof envelope.operation !== "string" || envelope.operation.trim() === "") throw new Error("memory.domain.operation must be nonblank");
  const operation = envelope.operation as DomainOperation;
  return { operation, input: parseDomainPayload(operation, envelope.input) } as DomainMessage;
}

/** Calls the same main-runtime owner rather than constructing a Compose-runtime repository. */
export function callMainDomain<K extends DomainOperation>(operation: K, input: DomainInput<K>): Promise<DomainOutput<K>> {
  const checked = parseDomainPayload(operation, input);
  return traceMemoryLoad(3, "ipc.domain." + operation,
    () => ToolPkg.ipc.call<DomainMessage<K>, DomainOutput<K>>("memory.domain", { operation, input: checked }, { targetRuntime: "main" }));
}

/** Requires a nonblank generic identity without normalizing or inferring another chat. */
export function chatIdentity(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new Error(label + " must be a nonblank string");
  return value;
}

/** Extends the existing plugin screen session with durable chat binding and generic completion values. */
/** Preserves the package input throughout the Compose presentation chain. */
export type UiPresentedScreen = PresentedScreen;
/** Preserves the package input throughout the Compose presentation chain. */
export type UiPresentation = ScreenPresentation<UiPresentedScreen>;

export interface UiScreenSession extends Omit<ScreenSession, "completeScreen"> {
  /** Converts a completed attachment to generic text. */
  completeScreen(value: ScreenResult): Promise<PresentationComplete>;
}

/** Adapts opaque caller input locally while keeping currentScreen's existing Web contract unchanged. */
export function createUiScreenSession(presentation: UiPresentation | null): UiScreenSession {
  const session = createScreenSession(presentation);
  let completing = false, finished = false;
  return {
    /** Reads only the package screen parameters needed by the reused typed Web view. */
    currentScreen: () => session.currentScreen(),
    /** Converts a completed attachment to generic text before acknowledging its caller-owned request. */
    async completeScreen(value: ScreenResult): Promise<PresentationComplete> {
      if (finished) throw new Error("This presentation has already finished");
      if (completing) throw new Error("A presentation completion is already running");
      const current = session.currentScreen();
      if (current.input.mode === "manage") throw new Error("Management has no presentation completion channel");
      const result = parseScreenResult(value, current.input);
      completing = true;
      try {
        let completion: PresentationComplete;
        switch (result.mode) {
          case "memory-attachment": {
            const complete = session.completeScreen(result);
            completion = { ...complete, value: { type: "text", name: "Memory attachment", content: result.content, mediaType: "text/plain" } };
            break;
          }
        }
        finished = true;
        return completion;
      } finally { completing = false; }
    },
    /** Cancels the same caller request without invoking any binding write or returning domain data. */
    cancelScreen(): PresentationCancel {
      if (finished) throw new Error("This presentation has already finished");
      if (completing) throw new Error("Cannot cancel during a presentation commit");
      const cancellation = session.cancelScreen();
      finished = true;
      return cancellation;
    },
  };
}
