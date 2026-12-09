"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const mock_runtime_js_1 = require("./support/mock_runtime.js");
// Characters is an optional dependency of World Book: standalone lorebooks
// must work even when character_cards is off, paused, or suspended
// (for example by Coding Suite). listWorldBookCharacterCards must return
// an empty list instead of throwing when the provider is unavailable,
// and must still return the cards when it is available.
(0, node_test_1.test)("character cards are optional: missing provider returns an empty list, not an error", async () => {
    (0, mock_runtime_js_1.installMockRuntime)({ rootDirName: "worldbook_cards_optional_test" });
    const { service } = (0, mock_runtime_js_1.loadWorldBookModules)();
    // The mock runtime has no ToolPkg.callDependency, which is what a
    // missing or paused character_cards provider looks like from here.
    const cards = await service.listWorldBookCharacterCards();
    strict_1.default.deepEqual(cards, []);
});
(0, node_test_1.test)("character cards are optional: available provider still returns its cards", async () => {
    (0, mock_runtime_js_1.installMockRuntime)({ rootDirName: "worldbook_cards_available_test" });
    globalThis.ToolPkg = {
        ...globalThis.ToolPkg,
        async callDependency(packageName, methodName) {
            strict_1.default.equal(packageName, "com.operit.character_cards");
            strict_1.default.equal(methodName, "character.list");
            return [
                { id: "card_1", name: "Test Card", description: "A card", isDefault: true },
                { id: "", name: "Nameless", description: "", isDefault: false }
            ];
        }
    };
    const { service } = (0, mock_runtime_js_1.loadWorldBookModules)();
    const cards = await service.listWorldBookCharacterCards();
    strict_1.default.deepEqual(cards, [
        { id: "card_1", name: "Test Card", description: "A card", isDefault: true }
    ]);
});
