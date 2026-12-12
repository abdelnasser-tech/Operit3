import { test } from "node:test";
import assert from "node:assert/strict";

import { installMockRuntime, loadWorldBookModules } from "./support/mock_runtime.js";

function finalize(main: any, rawInput: string, history: any[] = [], participantId = "card_1") {
  return main.finalizeHook({
    event: "before_finalize_prompt",
    eventName: "before_finalize_prompt",
    eventPayload: {
      chatId: "chat_1",
      rawInput,
      processedInput: rawInput,
      preparedHistory: [
        { kind: "SYSTEM", content: "BASE_SYSTEM" },
        ...history
      ],
      metadata: { executionContext: { chatId: "chat_1", participantId } }
    }
  });
}

function injectedText(result: any): string {
  if (!result) {
    return "";
  }
  const historyText = (result.preparedHistory || [])
    .map((turn: any) => String(turn.content || ""))
    .join("\n");
  return `${historyText}\n${String(result.processedInput || "")}`;
}

test("SillyTavern import preserves secondary keys, selective logic, probability, and recursion flags", async () => {
  installMockRuntime({ rootDirName: "worldbook_settings_import_st" });
  const { service, storage } = loadWorldBookModules();

  const result = await service.importWorldBookEntries({
    content: JSON.stringify({
      entries: {
        "0": {
          name: "Dragon lore",
          content: "DRAGON_CONTENT",
          key: ["dragon"],
          keysecondary: ["castle", "king"],
          selective: true,
          selectiveLogic: 3,
          probability: 25,
          useProbability: true,
          excludeRecursion: true,
          preventRecursion: true,
          delayUntilRecursion: 2,
          constant: false,
          disable: false,
          order: 80
        }
      }
    })
  });

  assert.equal(result.imported_count, 1);
  assert.equal(result.warning_count, 0);
  const entries = await storage.readWorldBookEntries();
  assert.deepEqual(entries[0].secondary_keywords, ["castle", "king"]);
  assert.equal(entries[0].selective, true);
  assert.equal(entries[0].selective_logic, "and_all");
  assert.equal(entries[0].probability, 25);
  assert.equal(entries[0].use_probability, true);
  assert.equal(entries[0].exclude_recursion, true);
  assert.equal(entries[0].prevent_recursion, true);
  assert.equal(entries[0].delay_until_recursion, 2);
});

test("character_book import preserves book settings as a group", async () => {
  installMockRuntime({ rootDirName: "worldbook_settings_import_book" });
  const { service } = loadWorldBookModules();

  const result = await service.importWorldBookEntries({
    content: JSON.stringify({
      name: "Imported Book",
      token_budget: 123,
      recursive_scanning: false,
      scan_depth: 2,
      entries: [
        {
          comment: "Entry",
          content: "BOOK_CONTENT",
          keys: ["alpha"],
          secondary_keys: ["beta"],
          selective: true,
          extensions: { probability: 40, exclude_recursion: true }
        }
      ]
    })
  });

  assert.equal(result.imported_count, 1);
  assert.ok(result.group_id);
  const groups = await service.listWorldBookGroups();
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, "Imported Book");
  assert.equal(groups[0].token_budget, 123);
  assert.equal(groups[0].recursive_scanning, false);
  assert.equal(groups[0].scan_depth, 2);
  assert.deepEqual(groups[0].entry_ids, [result.entries[0].id]);
  assert.deepEqual(result.entries[0].secondary_keywords, ["beta"]);
  assert.equal(result.entries[0].probability, 40);
  assert.equal(result.entries[0].use_probability, true);
  assert.equal(result.entries[0].exclude_recursion, true);
});

test("selective logic modes gate on secondary keywords", async () => {
  installMockRuntime({ rootDirName: "worldbook_settings_selective" });
  const { service, main } = loadWorldBookModules();

  for (const logic of ["and_any", "not_all", "not_any", "and_all"]) {
    await service.createWorldBookEntry({
      name: logic,
      content: `CONTENT_${logic.toUpperCase()}`,
      keywords: "primary",
      secondary_keywords: "one,two",
      selective: true,
      selective_logic: logic
    });
  }

  const oneSecondary = injectedText(await finalize(main, "primary one"));
  assert.match(oneSecondary, /CONTENT_AND_ANY/);
  assert.match(oneSecondary, /CONTENT_NOT_ALL/);
  assert.doesNotMatch(oneSecondary, /CONTENT_NOT_ANY/);
  assert.doesNotMatch(oneSecondary, /CONTENT_AND_ALL/);

  const bothSecondary = injectedText(await finalize(main, "primary one two"));
  assert.match(bothSecondary, /CONTENT_AND_ANY/);
  assert.doesNotMatch(bothSecondary, /CONTENT_NOT_ALL/);
  assert.doesNotMatch(bothSecondary, /CONTENT_NOT_ANY/);
  assert.match(bothSecondary, /CONTENT_AND_ALL/);

  const noSecondary = injectedText(await finalize(main, "primary"));
  assert.doesNotMatch(noSecondary, /CONTENT_AND_ANY/);
  assert.match(noSecondary, /CONTENT_NOT_ALL/);
  assert.match(noSecondary, /CONTENT_NOT_ANY/);
  assert.doesNotMatch(noSecondary, /CONTENT_AND_ALL/);
});

test("probability 0 never activates and 100 always activates", async () => {
  installMockRuntime({ rootDirName: "worldbook_settings_probability" });
  const { service, main } = loadWorldBookModules();

  await service.createWorldBookEntry({
    name: "never",
    content: "NEVER_CONTENT",
    keywords: "alpha",
    use_probability: true,
    probability: 0
  });
  await service.createWorldBookEntry({
    name: "always",
    content: "ALWAYS_CONTENT",
    keywords: "alpha",
    use_probability: true,
    probability: 100
  });
  await service.createWorldBookEntry({
    name: "ignored",
    content: "IGNORED_PROBABILITY_CONTENT",
    keywords: "alpha",
    use_probability: false,
    probability: 0
  });

  const text = injectedText(await finalize(main, "alpha"));
  assert.doesNotMatch(text, /NEVER_CONTENT/);
  assert.match(text, /ALWAYS_CONTENT/);
  assert.match(text, /IGNORED_PROBABILITY_CONTENT/);
});

test("recursive scanning chains, and exclude, prevent, and delay are honored", async () => {
  installMockRuntime({ rootDirName: "worldbook_settings_recursion" });
  const { service, main } = loadWorldBookModules();

  await service.createWorldBookEntry({
    name: "first",
    content: "mentions beta",
    keywords: "alpha"
  });
  await service.createWorldBookEntry({
    name: "second",
    content: "SECOND_CONTENT mentions gamma",
    keywords: "beta"
  });
  await service.createWorldBookEntry({
    name: "third",
    content: "THIRD_CONTENT",
    keywords: "gamma",
    delay_until_recursion: 2
  });
  await service.createWorldBookEntry({
    name: "excluded",
    content: "EXCLUDED_CONTENT",
    keywords: "beta",
    exclude_recursion: true
  });

  const chained = injectedText(await finalize(main, "alpha"));
  assert.match(chained, /SECOND_CONTENT/);
  assert.match(chained, /THIRD_CONTENT/);
  assert.doesNotMatch(chained, /EXCLUDED_CONTENT/);

  const direct = injectedText(await finalize(main, "beta gamma"));
  assert.match(direct, /SECOND_CONTENT/);
  assert.match(direct, /EXCLUDED_CONTENT/);
  // Delay 2 means direct chat matches do not activate it. It can still be
  // reached recursively from SECOND_CONTENT at level 1 only if delay allows,
  // and delay 2 does not allow level 1.
  assert.doesNotMatch(direct, /THIRD_CONTENT/);
});

test("prevent_recursion stops an entry from triggering others", async () => {
  installMockRuntime({ rootDirName: "worldbook_settings_prevent" });
  const { service, main } = loadWorldBookModules();

  await service.createWorldBookEntry({
    name: "first",
    content: "mentions beta",
    keywords: "alpha",
    prevent_recursion: true
  });
  await service.createWorldBookEntry({
    name: "second",
    content: "SECOND_CONTENT",
    keywords: "beta"
  });

  const text = injectedText(await finalize(main, "alpha"));
  assert.doesNotMatch(text, /SECOND_CONTENT/);
});

test("entry and book token budgets skip entries that do not fit", async () => {
  installMockRuntime({ rootDirName: "worldbook_settings_budget" });
  const { service, main } = loadWorldBookModules();

  const tenTokens = "x".repeat(40);
  const overCap = await service.createWorldBookEntry({
    name: "over cap",
    content: `OVERCAP_${tenTokens}`,
    keywords: "alpha",
    token_budget: 5,
    priority: 90
  });
  const high = await service.createWorldBookEntry({
    name: "high",
    content: `HIGH_${tenTokens}`,
    keywords: "alpha",
    priority: 80
  });
  const low = await service.createWorldBookEntry({
    name: "low",
    content: `LOW_${tenTokens}`,
    keywords: "alpha",
    priority: 10
  });
  await service.createWorldBookGroup({
    name: "Budget book",
    entry_ids: [high.id, low.id],
    character_card_ids: [],
    token_budget: 12
  });
  assert.ok(overCap.id);

  const text = injectedText(await finalize(main, "alpha"));
  assert.doesNotMatch(text, /OVERCAP_/);
  assert.match(text, /HIGH_/);
  assert.doesNotMatch(text, /LOW_/);
});

test("disabled book, card-bound book, group scan depth, and recursive off are enforced", async () => {
  installMockRuntime({ rootDirName: "worldbook_settings_group" });
  const { service, main } = loadWorldBookModules();

  const disabledEntry = await service.createWorldBookEntry({
    name: "disabled book entry",
    content: "DISABLED_BOOK_CONTENT",
    keywords: "alpha"
  });
  await service.createWorldBookGroup({
    name: "Disabled book",
    entry_ids: [disabledEntry.id],
    character_card_ids: [],
    enabled: false
  });

  const cardEntry = await service.createWorldBookEntry({
    name: "card book entry",
    content: "CARD_BOOK_CONTENT",
    keywords: "alpha"
  });
  await service.createWorldBookGroup({
    name: "Card book",
    entry_ids: [cardEntry.id],
    character_card_ids: ["other_card"]
  });

  const depthEntry = await service.createWorldBookEntry({
    name: "depth entry",
    content: "DEPTH_CONTENT",
    keywords: "historyword",
    scan_depth: 0
  });
  await service.createWorldBookGroup({
    name: "Depth book",
    entry_ids: [depthEntry.id],
    character_card_ids: [],
    scan_depth: 1
  });

  const first = await service.createWorldBookEntry({
    name: "recursive first",
    content: "mentions beta",
    keywords: "alpha"
  });
  const second = await service.createWorldBookEntry({
    name: "recursive second",
    content: "RECURSIVE_SECOND_CONTENT",
    keywords: "beta"
  });
  await service.createWorldBookGroup({
    name: "No recursion book",
    entry_ids: [first.id, second.id],
    character_card_ids: [],
    recursive_scanning: false
  });

  const text = injectedText(
    await finalize(main, "alpha", [{ kind: "USER", content: "historyword" }])
  );
  assert.doesNotMatch(text, /DISABLED_BOOK_CONTENT/);
  assert.doesNotMatch(text, /CARD_BOOK_CONTENT/);
  assert.match(text, /DEPTH_CONTENT/);
  assert.doesNotMatch(text, /RECURSIVE_SECOND_CONTENT/);

  const cardText = injectedText(await finalize(main, "alpha", [], "other_card"));
  assert.match(cardText, /CARD_BOOK_CONTENT/);
});
