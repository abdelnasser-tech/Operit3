import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { Definition, Request, RequestOutput } from "./model";
import type { DomainOperation, DomainOutput } from "./api";
import { dispatch, dispatchDomain, initializeService, recoverService } from "./service-runtime";
import { inspectMemoryInitialization, type MemoryInitializationRepairRequest, type MemoryInitializationInspection } from "./storage/initialization";
import { record } from "./domain";
import type { DomainMessage } from "./ui-contributions";
import { parseDomainMessage } from "./ui-contributions";

/** Registers the independent memory management entry using the same generic route. */
export function register(definition: Definition, memoryScreen: (ctx: ComposeDslContext) => ComposeNode, attachmentScreen: (ctx: ComposeDslContext) => ComposeNode, inputMenuScreen: (ctx: ComposeDslContext) => ComposeNode, memoryStatusScreen: (ctx: ComposeDslContext) => ComposeNode): boolean {
  const memoryRoute = `toolpkg:${definition.id}:ui:memory`;
  const attachmentRoute = `toolpkg:${definition.id}:ui:memory-attachment`;
  ToolPkg.registerUiRoute({ id: "memory", route: memoryRoute, screen: memoryScreen, runtime: "compose_dsl", keepAlive: true, title: { zh: "Memory", en: "Memory" } });
  ToolPkg.registerUiRoute({ id: "memory-attachment", route: attachmentRoute, screen: attachmentScreen, runtime: "compose_dsl", keepAlive: false, title: { zh: "Memory attachment", en: "Memory attachment" } });
  ToolPkg.registerNavigationEntry({ id: "memory-settings", route: memoryRoute, surface: "main_sidebar_plugins", title: { zh: "Memory", en: "Memory" }, icon: "Memory", order: definition.order });
  ToolPkg.registerNavigationEntry({ id: "memory-attachment", route: attachmentRoute, surface: "chat_attachments", title: { zh: "Memory attachment", en: "Memory attachment" }, icon: "Memory", order: definition.order, params: { mode: "memory-attachment", ownerKey: null, folderPath: null } });
  const memoryMenuRoute = `toolpkg:${definition.id}:ui:chat-input-memory`;
  ToolPkg.registerUiRoute({ id: "chat-input-memory", route: memoryMenuRoute, screen: inputMenuScreen, runtime: "compose_dsl", keepAlive: false, title: { zh: "Memory", en: "Memory" } });
  ToolPkg.registerNavigationEntry({ id: "memory-menu", route: memoryMenuRoute, surface: "chat_input_menu_sections", title: { zh: "Memory", en: "Memory" }, order: definition.order, params: {} });
  ToolPkg.registerUiRoute({ id: "memory-status", route: `toolpkg:${definition.id}:ui:memory-status`, screen: memoryStatusScreen, runtime: "compose_dsl", keepAlive: false, title: { zh: "Memory status", en: "Memory status" } });
  return true;
}

/** Validates the finite UI envelope before delegating to the shared plugin service. */
export async function receiveUiRequest(value: unknown): Promise<RequestOutput> {
  const request = record(value, "memory.request");
  if (typeof request.action !== "string" || request.action.trim() === "") throw new Error("memory.request.action must be a nonblank string");
  return dispatch(request as Request);
}

/** Validates memory-tool and UI domain IPC using the service's exact operation/input contract. */
export async function receiveDomainRequest(value: unknown): Promise<DomainOutput<DomainOperation>> {
  const message = parseDomainMessage(value);
  return dispatchDomain(message.operation, message.input);
}

/** Declares the UI operation channel without initializing the business store or migration. */
export function registerUiRequestChannel(): void {
  ToolPkg.ipc.on<Request, RequestOutput>("memory.request", receiveUiRequest);
  ToolPkg.ipc.on<DomainMessage, DomainOutput<DomainOperation>>("memory.domain", receiveDomainRequest);
  ToolPkg.ipc.on<MemoryInitializationRepairRequest, MemoryInitializationInspection>("memory.initialization", receiveInitializationRecovery);
}

/** Keeps recovery reachable without dispatching through the failed domain service. */
export async function receiveInitializationRecovery(value: unknown): Promise<MemoryInitializationInspection> {
  const request = record(value, "memory.initialization");
  if (request.action === "inspect") return inspectMemoryInitialization();
  if (request.action === "repair") await recoverService();
  else throw new Error("Unknown initialization recovery action");
  return { status: "ready" };
}

/** Declares a lifecycle callback that initializes only when the host dispatches the event. */
export function registerServiceLifecycle(): void {
  ToolPkg.registerAppLifecycleHook({ id: "service-initialize", event: "application_on_create", function: onServiceInitialize });
}

/** Shares the retained first-call initializer with the actual application lifecycle. */
export async function onServiceInitialize(_event: ToolPkg.AppLifecycleHookEvent): Promise<void> {
  await initializeService();
}
