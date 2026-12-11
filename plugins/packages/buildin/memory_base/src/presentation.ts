import type { JsonValue, MemorySnapshot, Theme } from "./model";

/** Identifies the management route, which has no presentation result channel. */
export interface ManageScreen { readonly mode: "manage"; readonly view?: "memory" }
/** Supplies the exact attachment scope or an explicitly unselected scope. */
export interface AttachmentScreen { readonly mode: "memory-attachment"; readonly ownerKey: string | null; readonly folderPath: string | null }
/** Defines every screen understood by the plugin-owned WebView. */
export type ScreenInput = ManageScreen | AttachmentScreen;
/** Defines screens that require a real host presentation request. */
export type PresentedScreen = Exclude<ScreenInput, ManageScreen>;
/** Carries a known plugin screen input inside the generic host presentation envelope. */
export interface ScreenPresentation<I extends PresentedScreen = PresentedScreen> { readonly requestId: string; readonly input: I }
/** Supplies one authoritative initial screen response through the registered WebView bridge. */
export interface ScreenBootstrap { readonly theme: Theme; readonly screen: CurrentScreen; readonly snapshot: MemorySnapshot }
/** Defines results interpreted by the plugin's consumer, not by the generic host. */
export type ScreenResult =
  | { mode: "memory-attachment"; ownerKey: string; folderPath: string; content: string };
/** Connects package-owned views to an explicitly supplied presentation receiver. */
export interface ScreenReceiver {
  /** Delivers the package result through the active presentation action. */
  complete(result: ScreenResult): Promise<void>;
  /** Cancels only the current presentation without mutating a domain selection. */
  cancel(): Promise<void>;
}
/** Carries the readonly input and the exact host request currently owned by this screen. */
export interface CurrentScreen { readonly requestId: string | null; readonly input: ScreenInput }
/** Matches the generic PresentationV1 completion event exactly. */
export interface PresentationComplete { type: "toolpkg.presentation.complete"; requestId: string; value: JsonValue }
/** Matches the generic PresentationV1 cancellation event exactly. */
export type PresentationCancel = { type: "toolpkg.presentation.cancel"; requestId: string };
/** Owns result validation and at-most-once completion for one screen instance. */
export interface ScreenSession {
  /** Returns copied readonly parameters rather than the session's mutable internals. */
  currentScreen(): CurrentScreen;
  /** Validates the result for this exact input and closes this presentation once. */
  completeScreen(result: unknown): PresentationComplete;
  /** Closes this exact presentation with an explicit cancellation event. */
  cancelScreen(): PresentationCancel;
}

/** Requires an object with exactly the declared fields and rejects unknown protocol spellings. */
function fields(value: unknown, keys: readonly string[], path: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} must be an object`);
  const object = value as Record<string, unknown>, actual = Object.keys(object);
  if (actual.length !== keys.length || actual.some(
    /** Compares exact field identities rather than interpreting string fragments. */
    key => keys.indexOf(key) < 0,
  )) throw new Error(`${path} must have exactly ${keys.join(", ")}`);
  return object;
}

/** Requires text without normalizing user-authored content or identity spelling. */
function text(value: unknown, path: string): string {
  if (typeof value !== "string") throw new Error(`${path} must be a string`);
  return value;
}

/** Requires a nonblank identity without changing its persisted spelling. */
function identity(value: unknown, path: string): string {
  const result = text(value, path);
  if (result.trim() === "") throw new Error(`${path} must not be blank`);
  return result;
}

/** Parses only the plugin-owned input nested inside a generic presentation request. */
export function parseScreenInput(value: unknown): ScreenInput {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("screen.input must be an object");
  const object = value as Record<string, unknown>;
  switch (object.mode) {
    case "manage": {
      if (object.view === undefined) { fields(object, ["mode"], "screen.input"); return { mode: "manage" }; }
      fields(object, ["mode", "view"], "screen.input");
      if (object.view !== "memory") throw new Error("screen.view must be memory");
      return { mode: "manage", view: object.view };
    }
    case "memory-attachment": {
      fields(object, ["mode", "ownerKey", "folderPath"], "screen.input");
      const ownerKey = object.ownerKey === null ? null : identity(object.ownerKey, "screen.ownerKey");
      const folderPath = object.folderPath === null ? null : text(object.folderPath, "screen.folderPath");
      if (ownerKey === null && folderPath !== null) throw new Error("screen.folderPath requires an explicitly selected ownerKey");
      return { mode: "memory-attachment", ownerKey, folderPath };
    }
    default: throw new Error("screen.input has an unknown mode");
  }
}

/** Validates a result against the immutable mode, category, and target of its own request. */
export function parseScreenResult(value: unknown, input: PresentedScreen): ScreenResult {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("screen.result must be an object");
  const object = value as Record<string, unknown>;
  if (object.mode !== input.mode) throw new Error("screen.result.mode does not match the active presentation");
  switch (input.mode) {
    case "memory-attachment": {
      fields(object, ["mode", "ownerKey", "folderPath", "content"], "screen.result");
      const ownerKey = identity(object.ownerKey, "screen.result.ownerKey"), folderPath = text(object.folderPath, "screen.result.folderPath");
      if ((input.ownerKey !== null && ownerKey !== input.ownerKey) || (input.folderPath !== null && folderPath !== input.folderPath)) throw new Error("screen.result does not match the presented attachment scope");
      return { mode: "memory-attachment", ownerKey, folderPath, content: text(object.content, "screen.result.content") };
    }
  }
}

/** Creates an explicit management session or validates a real generic PresentationV1 request. */
export function createScreenSession(presentation: ScreenPresentation | null): ScreenSession {
  let input: ScreenInput, requestId: string | null;
  if (presentation === null) { input = { mode: "manage" }; requestId = null; }
  else {
    const envelope = fields(presentation, ["requestId", "input"], "presentation");
    requestId = identity(envelope.requestId, "presentation.requestId");
    input = parseScreenInput(envelope.input);
    if (input.mode === "manage") throw new Error("The management route must not have a presentation request");
  }
  let finished = false;
  /** Requires the real active request before acknowledging a completion or cancellation. */
  function activeRequest(): { requestId: string; input: PresentedScreen } {
    if (requestId === null || input.mode === "manage") throw new Error("The management route has no presentation result channel");
    if (finished) throw new Error(`Presentation ${requestId} has already finished`);
    return { requestId, input };
  }
  return {
    /** Copies screen parameters so WebView consumers cannot mutate this session's contract. */
    currentScreen(): CurrentScreen { return { requestId, input: parseScreenInput(input) }; },
    /** Returns the explicit generic completion discriminator only after validating this result. */
    completeScreen(value: ScreenResult): PresentationComplete {
      const active = activeRequest(), result = parseScreenResult(value, active.input);
      finished = true;
      return { type: "toolpkg.presentation.complete", requestId: active.requestId, value: result };
    },
    /** Returns the explicit cancellation discriminator without a synthetic domain result. */
    cancelScreen(): PresentationCancel {
      const active = activeRequest();
      finished = true;
      return { type: "toolpkg.presentation.cancel", requestId: active.requestId };
    },
  };
}
