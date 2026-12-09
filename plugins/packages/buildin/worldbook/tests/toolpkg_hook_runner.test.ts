import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { installMockRuntime, loadWorldBookModules } from "./support/mock_runtime.js";

// The fixture moved with the package: Operit 1 kept it under
// examples/worldbook/tests/fixtures/, Operit 2 keeps it next to the tests
// at plugins/packages/buildin/worldbook/tests/fixtures/. Resolve it
// relative to this test file (tests-dist/ when compiled, tests/ when run
// from source) instead of process.cwd(), so the test works from any cwd.
const fixtureCandidates = [
  path.resolve(__dirname, "..", "tests", "fixtures", "w_system_import_fixture.json"),
  path.resolve(__dirname, "fixtures", "w_system_import_fixture.json")
];
const importFixturePath =
  fixtureCandidates.find((p) => fs.existsSync(p)) ?? fixtureCandidates[0];

// The hook runner and the package source are resolved relative to this
// test file, not process.cwd(): the CI step runs node --test from the
// worldbook package directory, while a local run may use the repo root,
// and a bare relative path would resolve under the wrong directory.
// Compiled tests run from tests-dist/ (5 levels below the repo root);
// source-layout runs from tests/ (4 levels).
const runnerCandidates = [
  path.resolve(__dirname, "..", "..", "..", "..", "..", "tools", "toolpkg", "toolpkg_hook_runner.js"),
  path.resolve(__dirname, "..", "..", "..", "..", "tools", "toolpkg", "toolpkg_hook_runner.js")
];
const runnerPath = runnerCandidates.find((p) => fs.existsSync(p)) ?? runnerCandidates[0];
const worldBookSourcePath = path.resolve(__dirname, "..");

test("toolpkg_hook_runner invokes worldbook system prompt hook with prepared storage", async () => {
  const runtime = installMockRuntime({ rootDirName: "worldbook_hook_runner_test" });
  const { storage, service, variables } = loadWorldBookModules();

  await service.importWorldBookEntries({
    content: fs.readFileSync(importFixturePath, "utf8"),
    character_card_id: "card_1"
  });
  const entries = await storage.readWorldBookEntries();

  runtime.setMessages("chat_1", [
    {
      sender: "assistant",
      timestamp: 1710000000000,
      content:
        "<UpdateVariable><Analysis>ok</Analysis><JSONPatch>" +
        "[{\"op\":\"delta\",\"path\":\"/心理/羁绊值\",\"value\":9}]" +
        "</JSONPatch></UpdateVariable>"
    }
  ]);
  await variables.syncWorldBookVariableContext("chat_1", entries, "card_1");

  const runnerTempDir = path.join(process.cwd(), "temp", "worldbook_hook_runner_cli");
  fs.rmSync(runnerTempDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(runnerTempDir, "com.operit.worldbook"), { recursive: true });
  fs.copyFileSync(
    path.join(runtime.packageConfigDir, "entries.json"),
    path.join(runnerTempDir, "com.operit.worldbook", "entries.json")
  );
  fs.copyFileSync(
    path.join(runtime.packageConfigDir, "variables.json"),
    path.join(runnerTempDir, "com.operit.worldbook", "variables.json")
  );

  const fixturesPath = path.join(runnerTempDir, "fixtures.json");
  const payloadPath = path.join(runnerTempDir, "payload.json");
  fs.writeFileSync(
    fixturesPath,
    JSON.stringify(
      {
        callerCardId: "card_1",
        lang: "zh-CN",
        characterCards: [
          {
            id: "card_1",
            name: "Test Card",
            description: "",
            isDefault: false
          }
        ],
        chatsById: {
          chat_1: {
            id: "chat_1",
            characterCardName: "Test Card"
          }
        },
        messagesByChatId: {
          chat_1: [
            {
              sender: "assistant",
              timestamp: 1710000000000,
              content: "<UpdateVariable><JSONPatch>[{\"op\":\"delta\",\"path\":\"/心理/羁绊值\",\"value\":9}]</JSONPatch></UpdateVariable>"
            }
          ]
        }
      },
      null,
      2
    ),
    "utf8"
  );
  fs.writeFileSync(
    payloadPath,
    JSON.stringify(
      {
        chatId: "chat_1",
        systemPrompt: "BASE_SYSTEM_PROMPT",
        metadata: {}
      },
      null,
      2
    ),
    "utf8"
  );

  const outputText = execFileSync(
    process.execPath,
    [
      runnerPath,
      "--source",
      worldBookSourcePath,
      "--kind",
      "system_prompt",
      "--event",
      "after_compose_system_prompt",
      "--payload",
      `@${payloadPath}`,
      "--fixtures",
      `@${fixturesPath}`,
      "--config-dir",
      runnerTempDir,
      "--pretty"
    ],
    {
      cwd: process.cwd(),
      encoding: "utf8"
    }
  );
  const parsed = JSON.parse(outputText);

  assert.equal(parsed.packageId, "com.operit.worldbook");
  assert.equal(parsed.kind, "system_prompt");
  assert.equal(parsed.hookCount, 1);
  assert.equal(parsed.results[0].id, "worldbook_always_active");
  assert.match(String(parsed.results[0].result.systemPrompt || ""), /BASE_SYSTEM_PROMPT/);
  assert.match(String(parsed.results[0].result.systemPrompt || ""), /羁绊值: 9/);
});
