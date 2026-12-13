# AI Proactive Messages

An optional device-local plugin, off by default. In the toolbox "AI Proactive Messages", set a fixed interval, optional random extra interval, trigger probability per check, number of preparations ahead, and a prompt for a conversation.

- Each interval is a fixed number of minutes plus an independently drawn `0 to random extra minutes`.
- Each check independently draws the trigger probability. 0% does not call the AI, 100% prepares every time.
- Supports at most 8 conversations, one rule per conversation, 1 to 8 preparations ahead per rule, and at most 32 pending plans across all conversations.
- A new rule is off by default, with a 60 minute interval, 0 minutes random extra, 50% probability, and 4 preparations ahead.

## Division of work between plugin and host

The plugin computes time and draws probability in the foreground, then submits a generation instruction through `Tools.Chat.scheduleMessage`. The host reuses the formal chat input processing, character configuration, prompt, model request, and usage statistics flow to prepare the message, then persists the reservation. The plugin does not assemble history itself, does not call a function model directly, and has no platform branches or send timer.

Preparation uses the target conversation's actually bound character, model, memory input processing, and formal history after summarization, keeping the character avatar, speaker identity, model, tokens, and generation time. Preparation consumes normal model call quota. A probability miss does not call the model. Generation does not write a user message, does not switch the current conversation, and does not execute tools.

Current rules do not provide speaker selection for multi-person group chats. A conversation needing an explicit participant stops preparation and shows an error. Character configuration resolution failure also stops preparation, avoiding sending content under another identity.

App foreground start, resume, opening the settings page, and the minute clock replenish plans. The host checks conversation and character configuration periodically and before delivery. After a change, it revokes the old plan and returns `invalidated`. The plugin re-prepares in the foreground at the original reservation time, and expired plans are skipped. A conversation change during preparation rejects that result. On upgrade, old plain-text reservations are revoked first. When the model cannot be called in the background, returning to the foreground is needed to replenish.

## Unified formal interface

All platforms use the same SDK interface, parameters, and results. TypeScript declarations are generated from the Rust SDK definition and go through unified tool registration, parameter validation, and plugin identity authentication.

```ts
await Tools.Chat.scheduleMessage({
  id: "unique-message-id",
  chatId,
  title: "Operit",
  text: "",
  generation: { instruction: "Continue the topic naturally based on the recent conversation, output only the proactive message body." },
  timestamp: dueAt, // Unix milliseconds, 1 second to 30 days in the future
});

const { messages } = await Tools.Chat.listScheduledMessages();
await Tools.Chat.cancelScheduledMessage("unique-message-id");
```

Messages returned by `scheduleMessage` and `listScheduledMessages` contain `id, chatId, timestamp, status, error, text, notificationAttempted, notificationRegistered, notificationError`. `text` is the body actually prepared by the host. When passing `generation`, `text` must be empty. Existing plain-text calls still use non-empty `text`. `listScheduledMessages` lists only the calling plugin's own reservations and results. Terminal states include `delivered`, `cancelled`, `skipped`, `invalidated`, and `failed`, and `error` is a string or `null`. `cancelScheduledMessage` returns `{ id, cancelled: true }`, and repeated revocation is safe.

`scheduled` means body preparation and reservation persistence succeeded. `delivered` only means the chat message was stored. The submission entry simultaneously publishes the same database record to the already open main interface, floating window, and independent window message streams. Deduplication recovery also republishes without writing again. When the interface receives an update it records `ChatFlowTrace chat.messages_applied`. This means the message list state was applied, not that it entered the visible area. There is currently no UI visibility receipt.

Notification results are recorded independently. `notificationAttempted` means a notification request was initiated, `notificationRegistered` means the Host accepted the request and does not prove system display, and `notificationError` stores a notification failure while the message can still be `delivered`. Old Android records did not write these two boolean fields, so their `false` cannot serve as evidence that no notification was attempted. Requests without Host confirmation are not resent automatically. The plugin records page shows write results and notification results separately.

IDs are automatically isolated by authenticated plugin identity. The same ID with the same parameters can be retried safely, even if the call response was lost or the reservation already expired. The same ID with different content conflicts and is rejected. Use a new ID for a new plan. The host keeps at most 60 pending messages and the most recent 256 results.

The host also provides the cross-platform `Tools.Chat.deliverPrepared({ chatId, text, timestamp, notify })` for other plugins that need to submit already generated AI text immediately. This plugin's sending uses the reservation interface entirely. Immediate submission deduplicates by conversation ID and millisecond timestamp and returns the notification error and message write result.

## Platform adaptation inside the host

Android, HarmonyOS, Windows, macOS, Linux, and Web use the host scheduler to write content into the specified conversation when executable and show a notification through the existing platform notification implementation. When a conversation is busy, the host delays automatically. After recovery, of multiple expired messages for the same conversation only the most recent is delivered, and old messages over a day old are skipped.

iOS submits the already generated content to a system local notification at reservation time, and the system shows it when due. After the app returns to the foreground, the host checks context and syncs valid messages without notifying again. While the app is suspended, an already shown system notification cannot be updated or withdrawn. After recovery, a body whose context is detected to have changed is no longer written into the conversation. iOS notification permission interaction and actual display are still constrained by system settings.

Reservations on all platforms are stored in host device-local storage and recover automatically after host restart. App exit, device sleep, browser background throttling, and similar factors affect actual delivery time on non-iOS. iOS system notifications do not wake the plugin to call the AI. The interface does not promise to bypass operating system execution limits.

Recovery tasks are started uniformly by app initialization. The plugin catalog load is scheduled first, then it waits for the catalog to be ready, then checks conversation and character configuration. Preparation interruption, busy conversation, and context or participant changes keep their respective reasons. They do not equal database delivery failure. When a conversation is busy, no new body is prepared, and already accepted reservations continue verification after the busy state ends.

Turning off or deleting a rule revokes pending messages through the unified interface. Before disabling or uninstalling the plugin, first turn off rules on the settings page. Reservations are held by the host, and the plugin stopping running does not by itself revoke already submitted plans. Changing a rule revokes the old plan first, then redraws and re-prepares.

## Persistence and error handling

Plugin rules and preparation records are stored through `Tools.Storage.dataStore`. Host accepted reservations are stored separately in device-local `runtime/scheduled_chat_messages.json` and do not require the plugin runtime to stay alive. The plugin does not sync send state across devices.

`DataStore.data().get("state")` returns a deep read-only snapshot. After validation, the plugin copies it into its own mutable runtime state, then saves explicitly through `DataStore.edit`. 0.1.3 fixed restart, reopening settings, old data upgrade, and plan recovery errors caused by the old version directly modifying the read-only snapshot. Original rules and reservation IDs are kept, with no need to clear plugin data.

The plugin submits a reservation only after writing succeeds. The host atomically saves the reservation identity first, then calls the system. When an iOS reservation result is unknown, the identity is kept and the host retries in the foreground with the same ID. Revocation intent is persisted first, and failure is recoverable. Chat text submission uses a real database completion message, and retry does not write again. Notification failure is recorded separately in the result.

## Build and test

This plugin needs an app version containing these formal SDK and host implementations and cannot be installed alone into an old app. It is compiled and packaged by the repository's existing `plugins/tools/sync_plugin_packages.py`, with no extra frontend dependencies.

```sh
node plugins/packages/buildin/workflow/node_modules/typescript/bin/tsc --project plugins/packages/external/proactive_messages/tsconfig.json --noEmit
node --test plugins/packages/external/proactive_messages/tests/*.test.mjs
node --test core/crates/plugin/javascript-bridge/tests/storage-preferences.test.mjs
node --test core/crates/plugin/javascript-bridge/tests/chat-prepared-delivery.test.mjs
cargo test --manifest-path core/Cargo.toml -p operit-plugin-sdk prepared_delivery_tests
cargo test --manifest-path core/Cargo.toml -p operit-runtime --test prepared_chat_delivery --features operit-host-native-scheduler/javascript
cargo check --manifest-path core/Cargo.toml -p operit-runtime --target aarch64-apple-ios
cargo check --manifest-path core/Cargo.toml -p operit-runtime --target wasm32-unknown-unknown
```

Plugin tests read the current TypeScript source directly and transpile and execute it in memory, with no need to generate `dist` first. Storage uses the production SDK DataStore facade, keeping deep read-only snapshot and explicit edit semantics. Only host persistence and chat reservation are simulated. Settings page tests run actual Compose rendering, action dispatch, and `withContext`, covering page load after restart, edit saving, deletion, and reservation revocation. Other cases verify probability and interval, storage failure, lost reservation response, foreground/background switching, revocation, upgrade, restart, and plan limits.

SDK tests verify actual generated bindings and error propagation. Native integration tests verify the real database, deduplication, reservation persistence, isolation, recovery delivery, and revocation. Actual iOS notification display, permission interaction, and tap navigation need real-device verification.
