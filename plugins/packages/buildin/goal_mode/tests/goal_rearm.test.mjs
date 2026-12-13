import { test } from "node:test";
import assert from "node:assert/strict";

// In-memory stand-in for the synchronized object database. The hook lets a
// test land a manual turn-off in the middle of a re-arm, which is the
// interleaving that used to turn the toggle back on after a manual off.
const collections = new Map();
let onInputSlotPut = null;
function collection(name) {
  if (!collections.has(name)) collections.set(name, new Map());
  const entries = collections.get(name);
  return {
    async get(key) {
      return entries.has(key) ? { value: entries.get(key) } : null;
    },
    async put(key, value) {
      entries.set(key, value);
      if (name === "inputSlots" && onInputSlotPut) onInputSlotPut(key);
    },
    async remove(key) {
      entries.delete(key);
    },
  };
}
globalThis.Tools = {
  Storage: { objects: { open: async () => ({ collection }) } },
};
globalThis.ToolPkg = { getSpaceDataDir: () => "/goal-test" };

const {
  isGoalInputSlotEnabled,
  setGoalManuallyOff,
  rearmGoalInputSlotIfAllowed,
} = await import("../dist/shared/goal_mode_persistence.js");

test("re-arm arms the slot when goal mode was not manually turned off", async () => {
  await rearmGoalInputSlotIfAllowed("chat-arm");
  assert.equal(await isGoalInputSlotEnabled("chat-arm"), true);
});

test("re-arm does nothing after a manual turn-off", async () => {
  await setGoalManuallyOff("chat-off", true);
  await rearmGoalInputSlotIfAllowed("chat-off");
  assert.equal(await isGoalInputSlotEnabled("chat-off"), false);
});

test("manual turn-off landing during re-arm still wins", async () => {
  // The user turns the toggle off after the re-arm read the flag but
  // before it finished arming: the flag write lands during the arm.
  onInputSlotPut = (chatId) => {
    if (chatId === "chat-race") {
      collections.get("manualOff").set(chatId, true);
    }
  };
  try {
    await rearmGoalInputSlotIfAllowed("chat-race");
  } finally {
    onInputSlotPut = null;
  }
  assert.equal(await isGoalInputSlotEnabled("chat-race"), false);
});
