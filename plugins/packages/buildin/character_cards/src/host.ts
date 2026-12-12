import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { Definition, Request, RequestOutput } from "./model";
import type { DomainOperation, DomainOutput } from "./api";
import { dispatch, dispatchDomain, initializeService, recoverService } from "./service-runtime";
import { inspectCharacterInitialization, type InitializationRecoveryRequest, type InitializationInspection } from "./storage/initialization";
import { record } from "./domain";
import type { DomainMessage } from "./ui-contributions";
import { parseDomainMessage } from "./ui-contributions";

/** Registers independent character management entries using the same generic route. Memory routes and entries live in the memory_base package. */
export function register(definition: Definition, screen: (ctx: ComposeDslContext) => ComposeNode, sidebarScreen: (ctx: ComposeDslContext) => ComposeNode, selectionScreen: (ctx: ComposeDslContext) => ComposeNode, groupExecutionScreen: (ctx: ComposeDslContext) => ComposeNode, inputMenuScreen: (ctx: ComposeDslContext) => ComposeNode): boolean {
  const route = `toolpkg:${definition.id}:ui:main`;
  ToolPkg.registerUiRoute({ id: "main", route, screen, runtime: "compose_dsl", keepAlive: true, title: { zh: definition.title, en: "Characters" } });
  const sidebarRoute = `toolpkg:${definition.id}:ui:chat-sidebar`;
  ToolPkg.registerUiRoute({ id: "chat-sidebar", route: sidebarRoute, screen: sidebarScreen, runtime: "compose_dsl", keepAlive: true, title: { zh: "Chat sidebar", en: "Chat sidebar" } });
  const inputMenuRoute = `toolpkg:${definition.id}:ui:chat-input-menu`;
  ToolPkg.registerUiRoute({ id: "chat-input-menu", route: inputMenuRoute, screen: inputMenuScreen, runtime: "compose_dsl", keepAlive: false, title: { zh: "Current character", en: "Current character" } });
  ToolPkg.registerNavigationEntry({ id: "current-character", route: inputMenuRoute, surface: "chat_input_menu", title: { zh: "Current character", en: "Current character" }, order: definition.order, params: {} });
  const selectionRoute = `toolpkg:${definition.id}:ui:selection`;
  ToolPkg.registerUiRoute({ id: "selection", route: selectionRoute, screen: selectionScreen, runtime: "compose_dsl", keepAlive: false, title: { zh: "Switch character or group", en: "Switch character or group" } });
  ToolPkg.registerUiRoute({ id: "group-execution", route: `toolpkg:${definition.id}:ui:group-execution`, screen: groupExecutionScreen, runtime: "compose_dsl", keepAlive: false, title: { zh: "Group execution", en: "Group execution" } });
  ToolPkg.registerNavigationEntry({ id: "sidebar-characters", route: sidebarRoute, surface: "chat_sidebar_tabs", title: { zh: "Characters", en: "Characters" }, icon: "Badge", order: definition.order, params: { view: "characters" } });
  ToolPkg.registerNavigationEntry({ id: "sidebar", route, surface: "main_sidebar_plugins", title: { zh: definition.title, en: "Characters" }, icon: definition.icon, order: definition.order });
  ToolPkg.registerNavigationEntry({ id: "toolbox", route, surface: "toolbox", title: { zh: definition.title, en: "Characters" }, icon: definition.icon, order: definition.order });
  return true;
}

/** Validates the finite UI envelope before delegating to the shared plugin service. */
export async function receiveUiRequest(value: unknown): Promise<RequestOutput> {
  const request = record(value, "character-memory.request");
  if (typeof request.action !== "string" || request.action.trim() === "") throw new Error("character-memory.request.action must be a nonblank string");
  return dispatch(request as Request);
}

/** Validates character-tool and UI domain IPC using the service's exact operation/input contract. */
export async function receiveDomainRequest(value: unknown): Promise<DomainOutput<DomainOperation>> {
  const message = parseDomainMessage(value);
  return dispatchDomain(message.operation, message.input);
}

/** Declares the UI operation channel without initializing the business store or migration. */
export function registerUiRequestChannel(): void {
  ToolPkg.ipc.on<Request, RequestOutput>("character-memory.request", receiveUiRequest);
  ToolPkg.ipc.on<DomainMessage, DomainOutput<DomainOperation>>("character-memory.domain", receiveDomainRequest);
  ToolPkg.ipc.on<InitializationRecoveryRequest, InitializationInspection>("character-memory.initialization", receiveInitializationRecovery);
}

/** Keeps recovery reachable without dispatching through the failed domain service. */
export async function receiveInitializationRecovery(value: unknown): Promise<InitializationInspection> {
  const request = record(value, "character-memory.initialization");
  if (request.action === "inspect") return inspectCharacterInitialization();
  if (request.action === "repair") {
    const source = record(request.source, "initialization recovery source");
    if (!("card" in source)) throw new Error("Missing inspected initialization source");
    await recoverService(source as unknown as Extract<InitializationInspection, { status: "repairable" }>["source"]);
  } else if (request.action === "resume") await recoverService(null);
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
