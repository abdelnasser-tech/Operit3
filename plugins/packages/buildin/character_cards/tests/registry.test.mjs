import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./fixtures.mjs";
import { interfaceMembers, loadModule, plain } from "./runtime.mjs";

const roots = ["character", "group", "tag", "active-prompt", "memory"];

/** Keeps input-menu layout out of public display metadata now that the actual DSL route owns rendering. */
test("chat context projection publishes identity only while its menu renders through DSL", () => {
  const api = loadModule("src/ui-contributions.ts"), directory = fixture().snapshot;
  const routes = { editor: "editor-route", selection: "selection-route", execution: "execution-route" };
  for (const selection of [null, "model:chat", "card:missing", "group:missing", "card:operit", "card:travel", "group:group-one"]) {
    const context = plain(api.contextActions(routes, { chatId: "explicit-chat", selection }, directory));
    assert.deepEqual(Object.keys(context).sort(), ["backgroundUri", "identity"]);
    if (selection === null || selection === "model:chat" || selection.endsWith(":missing")) assert.equal(context.identity, null);
    else {
      assert.deepEqual(Object.keys(context.identity).sort(), ["avatarAction", "avatarUri", "title"]);
      assert.equal(Object.hasOwn(context.identity, "action"), false, "Display titles must not publish a generic click action");
      assert.equal(context.identity.avatarAction.routeId, routes.editor);
      if (selection === "card:operit") assert.equal(context.identity.title, "Operit");
    }
  }
  const bindings = ["card:missing", "group:missing", "model:chat", "card:operit"].map((selection, index) => ({ chatId: "chat-" + index, selection }));
  const sections = plain(api.listSections(routes.editor, directory, bindings, [...bindings.map(binding => binding.chatId), "unbound-chat"])).sections;
  assert.deepEqual(sections.find(section => section.id === "model:chat").chatIds, ["chat-0", "chat-1", "chat-2", "unbound-chat"]);
  assert.deepEqual(sections.find(section => section.id === "card:operit").chatIds, ["chat-3"]);
});

/** Builds a real SDK-shaped command event for parser/help checks without business persistence. */
function commandEvent(name, args) {
  return { event: "core_command", eventName: "core_command", eventPayload: { commandId: name, commandName: name, args, json: true } };
}

/** Captures provider registrations only; it implements no production business operations. */
test("plugin registers exactly the transferred provider roots using the actual generic SDK signature", async () => {
  const definitions = [];
  const registry = { registerCoreCommand:
    /** Records only the actual registration definition published by the plugin. */
    definition => definitions.push(definition),
  };
  const api = loadModule("src/commands.ts", { ToolPkg: registry });
  api.registerDomainCommands();
  assert.deepEqual(definitions.map(
    /** Compares declared root names without constructing caller command arrays. */
    definition => definition.name,
  ), roots);
  const fields = interfaceMembers("../../../../types/v201/toolpkg.d.ts", "CoreCommandRegistration");
  for (const definition of definitions) {
    assert.deepEqual(Object.keys(definition).sort(), fields.filter(field => field !== "args" || Object.hasOwn(definition, field)).sort());
    assert.equal(definition.id, definition.name); assert.equal(typeof definition.function, "function");
    const result = await definition.function(commandEvent(definition.name, ["help"]));
    assert.ok(result.stdout.length > 0); assert.ok(result.json.usage.length > 0);
    assert.equal(Object.hasOwn(result.json, "ok"), false);
  }
});

/** Requires public registrations to cover the typed plugin domain catalog without calling dependency APIs. */
test("every declared domain method is published as a provider registerApi callback", () => {
  const definitions = [], registry = { registerApi:
    /** Records a provider callback without emulating its business service. */
    definition => definitions.push(definition),
  };
  const api = loadModule("src/public-api.ts", { ToolPkg: registry });
  api.registerDomainApis();
  const declared = [...interfaceMembers("../src/api.ts", "DomainOperations"), "memory.query",
    "chat.configuration.draft.resolve", "chat.configuration.draft.commit", "chat.configuration.draft.abort", "chat.configuration.delete", "chat.groupTurn", "avatar.default", "chat.identity", "chat.presentation"].sort();
  const names = definitions.map(
    /** Preserves each stable published method name. */
    definition => definition.name,
  );
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual([...names].sort(), declared);
  for (const definition of definitions) assert.deepEqual(Object.keys(definition).sort(), ["function", "name"]);
  for (const definition of definitions) assert.equal(typeof definition.function, "function");
});

/** Verifies command-provider parsing retains the complete record and creates a domain invocation, not a caller. */
test("full-record character update parses to one typed domain invocation", () => {
  const api = loadModule("src/commands.ts"), record = fixture().snapshot.cards[1];
  record.ttsConfigId = "tts-one";
  record.toolAccessConfig = { enabled: true, allowedBuiltinTools: ["builtin"], allowedPackages: ["package"], allowedSkills: ["skill"], allowedMcpServers: ["mcp"] };
  record.sharedMemoryMounts = [{ sharedMemoryId: "shared-main", readable: true, writable: false }];
  const parsed = api.parseCharacterCommand(["update", record.id, "--record", JSON.stringify(record)]);
  const { id, ...changes } = record;
  assert.equal(parsed.kind, "domain"); assert.equal(parsed.operation, "character.update");
  assert.deepEqual(plain(parsed.payload), { id, changes }); assert.equal(typeof parsed.execute, "function");
});

/** Verifies invalid host command events remain explicit failures in text and structured outputs. */
test("invalid command events report errors instead of empty successful results", async () => {
  const api = loadModule("src/commands.ts");
  const result = await api.onCharacterCommand(commandEvent("memory", ["list"]));
  assert.equal(result.json.ok, false); assert.equal(result.json.error.code, "invalid_arguments");
  assert.match(result.stderr, /does not match character/);
  const args = await api.onMemoryCommand(commandEvent("memory", ["shared", "shared-main", "graph", "trailing"]));
  assert.equal(args.json.ok, false); assert.equal(args.json.error.code, "invalid_arguments");
  assert.equal(Object.hasOwn(args.json, "items"), false);
});

/** Verifies five distinct route handlers and exact registered surfaces without launching UI or opening storage. Memory routes live in the memory_base package. */
test("one character package registers native selection, embedded sidebar, management and group execution routes", () => {
  const routes = [], navigation = [], ipc = [];
  const registry = {
    /** Captures the route without constructing a browser host. */
    registerUiRoute: definition => routes.push(definition),
    /** Captures the exact host navigation surface. */
    registerNavigationEntry: definition => navigation.push(definition),
    ipc: {
      /** Captures the package-owned operation channel. */
      on: (name, handler) => ipc.push({ name, handler }),
    },
  };
  const api = loadModule("src/host.ts", { ToolPkg: registry });
  /** Provides only a named management screen callback for registration metadata inspection. */
  const screen = () => { throw new Error("Registration tests do not render production UI"); };
  /** Supplies the independently embedded sidebar handler instead of reusing the editor. */
  const sidebarScreen = () => { throw new Error("Registration tests do not render the embedded sidebar"); };
  /** Supplies the compact native selector handler instead of a management WebView. */
  const selectionScreen = () => { throw new Error("Registration tests do not render the native selector"); };
  /** Supplies a distinct native execution-controls screen for its actual route registration. */
  const groupExecutionScreen = () => { throw new Error("Registration tests do not render group controls"); };
  /** Supplies the independent embedded input-menu renderer. */
  const inputMenuScreen = () => { throw new Error("Registration tests do not render input-menu UI"); };
  assert.equal(api.register({ id: "com.operit.character_cards", title: "角色卡", icon: "Badge", order: 150 }, screen, sidebarScreen, selectionScreen, groupExecutionScreen, inputMenuScreen), true);
  api.registerUiRequestChannel();
  const managementRoute = "toolpkg:com.operit.character_cards:ui:main";
  assert.equal(routes.length, 5);
  assert.deepEqual(plain(routes), [
    { id: "main", route: managementRoute, runtime: "compose_dsl", keepAlive: true, title: { zh: "角色卡", en: "Characters" } },
    { id: "chat-sidebar", route: "toolpkg:com.operit.character_cards:ui:chat-sidebar", runtime: "compose_dsl", keepAlive: true, title: { zh: "Chat sidebar", en: "Chat sidebar" } },
    { id: "chat-input-menu", route: "toolpkg:com.operit.character_cards:ui:chat-input-menu", runtime: "compose_dsl", keepAlive: false, title: { zh: "Current character", en: "Current character" } },
    { id: "selection", route: "toolpkg:com.operit.character_cards:ui:selection", runtime: "compose_dsl", keepAlive: false, title: { zh: "Switch character or group", en: "Switch character or group" } },
    { id: "group-execution", route: "toolpkg:com.operit.character_cards:ui:group-execution", runtime: "compose_dsl", keepAlive: false, title: { zh: "Group execution", en: "Group execution" } },
  ]);
  assert.equal(routes[0].screen, screen); assert.equal(routes[1].screen, sidebarScreen);
  assert.equal(routes[2].screen, inputMenuScreen); assert.equal(routes[3].screen, selectionScreen); assert.equal(routes[4].screen, groupExecutionScreen);
  assert.equal(new Set(routes.map(
    /** Requires five independent real screen callbacks, not aliases of the management page. */
    entry => entry.screen,
  )).size, 5);
  assert.equal(navigation.length, 4);
  assert.deepEqual(plain(navigation.filter(
    /** Requires exactly one directly embedded input-menu registration. */
    entry => entry.surface === "chat_input_menu",
  )), [{ id: "current-character", route: "toolpkg:com.operit.character_cards:ui:chat-input-menu", surface: "chat_input_menu", title: { zh: "Current character", en: "Current character" }, order: 150, params: {} }]);
  assert.deepEqual(plain(navigation.filter(
    /** Validates the single legacy role tab and their exact opaque input on the shared registered sidebar route. */
    entry => entry.surface === "chat_sidebar_tabs",
  )), [
    { id: "sidebar-characters", route: "toolpkg:com.operit.character_cards:ui:chat-sidebar", surface: "chat_sidebar_tabs", title: { zh: "Characters", en: "Characters" }, icon: "Badge", order: 150, params: { view: "characters" } },
  ]);
  const sidebar = navigation.filter(
    /** Requires exactly the host's sidebar extension surface. */
    definition => definition.surface === "main_sidebar_plugins",
  );
  assert.equal(sidebar.length, 1);
  assert.deepEqual(plain(sidebar[0]), { id: "sidebar", route: managementRoute, surface: "main_sidebar_plugins", title: { zh: "角色卡", en: "Characters" }, icon: "Badge", order: 150 });
  const toolbox = navigation.filter(
    /** Keeps the existing toolbox entry separate from the management route registration. */
    definition => definition.surface === "toolbox",
  );
  assert.equal(toolbox.length, 1); assert.equal(toolbox[0].route, managementRoute);
  assert.equal(navigation.some(
    /** Memory attachment and memory sidebar entries now register in the memory_base package. */
    definition => definition.surface === "chat_attachments",
  ), false);
  assert.deepEqual(ipc.map(
    /** Requires UI, domain and independent initialization recovery channels exactly once. */
    entry => entry.name,
  ), ["character-memory.request", "character-memory.domain", "character-memory.initialization"]);
  assert.equal(ipc[0].handler, api.receiveUiRequest);
  assert.equal(ipc[1].handler, api.receiveDomainRequest);
  assert.equal(ipc[2].handler, api.receiveInitializationRecovery);
});

/** Executes registered negative paths without installing production data, business globals, or a successful host. */
test("unconnected registered business providers surface dependency failures rather than fixture records", async () => {
  const definitions = [], registry = { registerApi:
    /** Captures genuine provider functions without implementing the missing persistence boundary. */
    definition => definitions.push(definition),
  };
  const api = loadModule("src/public-api.ts", { ToolPkg: registry });
  api.registerDomainApis();
  const provider = definitions.find(
    /** Selects the exact full-record catalog method registered by the actual plugin. */
    definition => definition.name === "character.list",
  );
  assert.notEqual(provider, undefined);
  await assert.rejects(provider.function({ payload: {} }),
    /** Requires a real dependency failure and never treats it as successful application loading. */
    error => typeof error.message === "string" && error.message.length > 0,
  );
  const commands = loadModule("src/commands.ts");
  const result = await commands.onCharacterCommand(commandEvent("character", ["list"]));
  assert.equal(result.json.ok, false);
  assert.equal(result.json.error.code, "domain_operation_failed");
  assert.equal(result.stderr.trim(), result.json.error.message);
  assert.ok(result.json.error.message.length > 0);
  assert.equal(Object.hasOwn(result.json, "items"), false);
  assert.equal(Object.hasOwn(result.json, "cards"), false);
});
