import { test } from "node:test";
import assert from "node:assert/strict";

import { installMockRuntime, loadWorldBookModules } from "./support/mock_runtime.js";

// Characters is an optional dependency of World Book: standalone lorebooks
// must work even when character_cards is off, paused, or suspended
// (for example by Coding Suite). listWorldBookCharacterCards must return
// an empty list instead of throwing when the provider is unavailable,
// and must still return the cards when it is available.
test("character cards are optional: missing provider returns an empty list, not an error", async () => {
  installMockRuntime({ rootDirName: "worldbook_cards_optional_test" });
  const { service } = loadWorldBookModules();

  // The mock runtime has no ToolPkg.callDependency, which is what a
  // missing or paused character_cards provider looks like from here.
  const cards = await service.listWorldBookCharacterCards();
  assert.deepEqual(cards, []);
});

test("character cards are optional: available provider still returns its cards", async () => {
  installMockRuntime({ rootDirName: "worldbook_cards_available_test" });
  (globalThis as Record<string, unknown>).ToolPkg = {
    ...((globalThis as Record<string, unknown>).ToolPkg as Record<string, unknown>),
    async callDependency(packageName: string, methodName: string) {
      assert.equal(packageName, "com.operit.character_cards");
      assert.equal(methodName, "character.list");
      return [
        { id: "card_1", name: "Test Card", description: "A card", isDefault: true },
        { id: "", name: "Nameless", description: "", isDefault: false }
      ];
    }
  };
  const { service } = loadWorldBookModules();

  const cards = await service.listWorldBookCharacterCards();
  assert.deepEqual(cards, [
    { id: "card_1", name: "Test Card", description: "A card", isDefault: true }
  ]);
});
