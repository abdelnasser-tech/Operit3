import assert from "node:assert/strict";
import test from "node:test";
import { selectorEnvironment } from "./selector-environment.mjs";
import { mountRegisteredComposeRoute, composeNodes, keyedNode } from "./selector-render.mjs";
import { buildUiScreenScripts } from "../scripts/build.mjs";
import { plain } from "./runtime.mjs";
const modules = await buildUiScreenScripts();

/** Opens real plugin storage and controls only independent host directories. */
async function environment(t, runtimeGlobals = {}) {
  const plugin = await selectorEnvironment(t, { Theme: { async listConfigs() { return { configs: [] }; } } }, runtimeGlobals, modules);
  plugin.tools.Chat.listAll = async () => ({ totalCount: plugin.records.size, chats: [...plugin.records.keys()].map(id => ({ id, title: id, messageCount: 0, createdAt: "2026-10-08T12:00:00Z", updatedAt: "2026-10-08T12:00:00Z", isCurrent: id === "selector-chat", inputTokens: 0, outputTokens: 0 })) });
  plugin.tools.Chat.findChat = async options => ({ matchedCount: plugin.records.has(options.query) ? 1 : 0, chat: plugin.records.has(options.query) ? { id: options.query, title: options.query, messageCount: 0, createdAt: "2026-10-08T12:00:00Z", updatedAt: "2026-10-08T12:00:00Z", isCurrent: options.query === "selector-chat", inputTokens: 0, outputTokens: 0 } : null });
  return plugin;
}
/** Dispatches the SDK's actual callback on a keyed native control. */
async function action(ui, key, prop = "onClick", payload) {
  if (key === "import-card" || key === "create-card") return ui.dispatch(keyedNode(ui.render().tree, "add-card").props.onSelect, key === "create-card" ? 0 : 1);
  if (key === "import-group" || key === "create-group") return ui.dispatch(keyedNode(ui.render().tree, "add-group").props.onSelect, key === "create-group" ? 0 : 1);
  return ui.dispatch(keyedNode(ui.render().tree, key).props[prop], payload);
}
/** Checks that forms and management routes have no platform view underneath. */
function nativeOnly(ui) { assert.equal(composeNodes(ui.render().tree, node => node.type === "WebView").length, 0); }
test("management native lists expose card/group editing, activation, imports and batch binding", async t => {
  const plugin = await environment(t), card = await plugin.api("character.create", { values: { name: "原生角色", description: "可搜索的说明" } });
  const group = await plugin.api("group.create", { values: { name: "原生群组", members: [{ characterCardId: card.id, orderIndex: 0 }] } });
  const ui = mountRegisteredComposeRoute(plugin, null, "main"); await ui.load(); nativeOnly(ui);
  for (const key of ["create-card", "import-card", "bind-chats", "create-group", "import-group", "card:" + card.id + "-open", "group:" + group.id + "-open"]) keyedNode(ui.render().tree, key);
  await action(ui, "card-activate:" + card.id); assert.equal((await plugin.web({ action: "snapshot" })).active.CharacterCard.id, card.id);
  await action(ui, "group-activate:" + group.id); assert.equal((await plugin.web({ action: "snapshot" })).active.CharacterGroup.id, group.id);
  assert.equal(composeNodes(ui.render().tree, node => node.props.key === "management-query").length, 0);

});

test("native batch binding preserves hidden selections, writes only on submit and leaves global role unchanged", async t => {
  const plugin = await environment(t), card = await plugin.api("character.create", { values: { name: "批量角色" } });
  plugin.records.set("other-chat", { extension: null });
  const ui = mountRegisteredComposeRoute(plugin, null, "main"); await ui.load(); const active = plain((await plugin.web({ action: "snapshot" })).active);
  await action(ui, "card-bind:" + card.id); nativeOnly(ui);
  await action(ui, "binding-check:selector-chat", "onCheckedChange", true);
  await action(ui, "binding-query", "onValueChange", "other-chat"); await action(ui, "binding-check:other-chat", "onCheckedChange", true);
  assert.equal(await plugin.binding(), null); assert.equal(await plugin.binding("other-chat"), null);
  await action(ui, "binding-submit");
  assert.equal((await plugin.binding()).selection, "card:" + card.id); assert.equal((await plugin.binding("other-chat")).selection, "card:" + card.id);
  assert.deepEqual(plain((await plugin.web({ action: "snapshot" })).active), active);
});

/** Exercises the same batch transaction for group and card targets through the real management controls. */
test("native group batch binding supports existing assignments and switching to a card", async t => {
  const plugin = await environment(t), card = await plugin.api("character.create", { values: { name: "绑定角色" } });
  const group = await plugin.api("group.create", { values: { name: "绑定群组", members: [{ characterCardId: card.id, orderIndex: 0 }] } });
  plugin.records.set("other-chat", { extension: null });
  await plugin.api("chat.configuration.binding.write", { chatId: "other-chat", selection: "group:" + group.id });
  const active = plain(await plugin.api("activePrompt.get", {}));
  const ui = mountRegisteredComposeRoute(plugin, null, "main"); await ui.load();
  await action(ui, "group-bind:" + group.id);
  assert.equal(keyedNode(ui.render().tree, "binding-check:other-chat").props.enabled, false);
  await action(ui, "binding-check:selector-chat", "onCheckedChange", true);
  await action(ui, "binding-submit");
  assert.equal((await plugin.binding()).selection, "group:" + group.id);
  assert.equal((await plugin.binding("other-chat")).selection, "group:" + group.id);
  await action(ui, "group-bind:" + group.id);
  const picker = keyedNode(ui.render().tree, "binding-selection");
  const choices = [...(await plugin.api("character.list", {})).map(card => "card:" + card.id), ...(await plugin.api("group.list", {})).map(group => "group:" + group.id)];
  await ui.dispatch(picker.props.onClick, choices.indexOf("card:" + card.id));
  assert.equal(keyedNode(ui.render().tree, "binding-check:selector-chat").props.enabled, true);
  await action(ui, "binding-select-visible"); await action(ui, "binding-submit");
  assert.equal((await plugin.binding()).selection, "card:" + card.id);
  assert.equal((await plugin.binding("other-chat")).selection, "card:" + card.id);
  assert.deepEqual(plain(await plugin.api("activePrompt.get", {})), active);
});

/** Memory libraries, the memory workspace, graph, settings and attachment UI now live in the memory_base package. */
test("original action catalog retains management dialog forms and batch binding controls", async t => {
  const plugin = await environment(t);
  await plugin.api("character.update", { id: "default", changes: { name: "Operit", description: "默认角色卡" } });
  const card = await plugin.api("character.create", { values: { name: "旅行助理", description: "一起规划行程，记录沿途的故事。" } });
  await plugin.api("group.create", { values: { name: "日常讨论", members: [{ characterCardId: "default", orderIndex: 0 }, { characterCardId: card.id, orderIndex: 1 }] } });
  const role = mountRegisteredComposeRoute(plugin, null, "main"); await role.load();
  await action(role, "bind-chats");
  keyedNode(role.render().tree, "character-section"); keyedNode(role.render().tree, "management-dialog");
  for (const key of ["binding-selection", "binding-query", "binding-filter:all", "binding-filter:unbound", "binding-select-visible", "binding-submit"]) keyedNode(role.render().tree, key);
  await action(role, "management-back");
  await action(role, "import-card"); assert.equal(keyedNode(role.render().tree, "import-format").type, "DropdownMenu");
  await action(role, "management-back");
});
