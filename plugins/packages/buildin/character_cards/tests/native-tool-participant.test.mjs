import assert from "node:assert/strict";
import test from "node:test";
import { createNativeToolRuntime, nativeToolParameters } from "./native-tool-call-runtime.mjs";

test("embedded JS transport: entry-time identity capture retains concurrent participants without a card getter", async () => {
  const native = createNativeToolRuntime({});
  const script = `
    /** Observes the authenticated per-call runtime without parsing package or card identities. */
    module.exports.inspect = async function(input) {
      var before = getCallerParticipantId();
      await Promise.resolve();
      return { captured: before, input, chatId: getChatId(), cardGetter: typeof getCallerCardId };
    };
  `;
  const [left, right] = await Promise.all([
    native.invoke(script, "inspect", nativeToolParameters("opaque.left")),
    native.invoke(script, "inspect", nativeToolParameters("opaque.right")),
  ]);
  assert.deepEqual(structuredClone(left), { captured: "opaque.left", input: {}, chatId: "fixture.chat", cardGetter: "undefined" });
  assert.deepEqual(structuredClone(right), { captured: "opaque.right", input: {}, chatId: "fixture.chat", cardGetter: "undefined" });
  assert.equal(native.terminal.length, 2);
});
