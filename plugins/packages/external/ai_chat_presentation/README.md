# AI Segmented Conversation

The settings interface is default-exported by the independent `src/settings.ui.ts`, and `src/main.ts` registers that interface and the chat hook. The registration stage only records the interface reference. Opening settings loads the interface and calls the main runtime configuration service through `withContext("main", ...)`.

Open the current conversation's "AI Segmented Conversation" toggle in the chat input menu, or select a conversation and enable it in the toolbox "AI Segmented Conversation". The user keeps sending messages in the main conversation. The AI runs normally in its "Original conversation" sub-conversation and decides on its own what content to show, how to segment it, and how long to wait before each segment. The main conversation shows only user input and messages the AI explicitly publishes. The plugin does not need QQ Bot. This mode differs from Waifu auto-reply processing: only content the AI explicitly publishes is shown to the user. When Waifu is on for the current conversation, its version is incompatible, or its state cannot be verified, this plugin blocks sending and prompts to check the conflict. It does not automatically let an ordinary reply show.

## Association recovery

An independent internal execution record and explicit publishing tool are kept. When the AI does not call the publishing tool, no AI message appears in the display conversation. The internal final reply is not automatically sentence-split or published.

This connection fix writes a two-way association to the actual display conversation and the internal execution conversation, and verifies before creation that the parent record is in the current Core. When saving configuration, a deleted internal conversation can be rebuilt, and a lost local rule can be recovered from the persistent association. The settings page shows both IDs and provides "Reconnect internal conversation", keeping the old internal history. That operation re-establishes the internal record from the current display history and does not automatically copy content unique to the old internal record.

When the parent record belongs to another Core/identity or has been deleted, the plugin reports the actual ID and host error and does not create a replacement parent record. Select and enable it in the Core containing that display conversation.

This version continues the two-conversation approach's history boundary. First enabling copies only body text provided by the current public SDK. Structured history attachments cannot be cloned completely. New main conversation content while off, main conversation rollback, and old internal history do not sync two-way automatically. To stop internal execution, use "Stop reply" on the plugin settings page. Do not assume the main chat native stop button cascades to cancel the sub-conversation.

The adaptation direction for edge nodes is to have them consume explicitly published messages, with the complete internal record staying on the execution Core. This version only verified delivery to an existing display conversation and has not yet added interfaces to route, push, or subscribe directly to edge nodes.

## Use

1. Open "AI Segmented Conversation" in the chat input menu, or select an existing conversation in the toolbox and turn on "Enable segmented conversation".
2. Fill in the display prompt and set the default per-character delay. After saving, the original sub-conversation is created automatically and existing message records are copied.
3. Return to the main conversation and chat normally. The AI can show messages multiple times, or choose not to show.
4. Expand "Original conversation" under the main conversation, or click "View original sub-conversation" on the settings page, to view normal model replies, thinking, and tool execution records.

Each segment supports Markdown. By default the first segment shows immediately and later segments wait by per-character delay, at most 3 seconds. The AI can specify an independent wait time for each segment. The settings page provides stop reply, recent task status, and error information. Removing the configuration stops that conversation's current and queued replies and keeps both conversations.

## Execution and display

The plugin receives the selected main conversation's input through the existing input hook. It first saves the user message with `Tools.Chat.sendMessage` `record_only`, then executes formal chat in the original sub-conversation through `Tools.Chat.sendMessageStreaming`. Attachments and the native runtime area are forwarded with the original input. When the user quotes a shown message, the plugin maps the quote to the corresponding original message.

The original sub-conversation is created through `Tools.Chat.createNew({ sourceChatId, parentChatId, setAsCurrentChat: false })`, reusing the existing conversation creation and configuration flow. Its actual generation, tools, summarization, and usage records are managed by the host. Ordinary output stays in the sub-conversation. The plugin does not parse or truncate the model original text to guess message boundaries.

During original conversation execution started by the plugin, the system prompt provides the current display session ID and guides the AI to call the plugin tool `ai_chat_presentation:show_messages`:

```json
{
  "session_id": "current session ID given by the system prompt",
  "message_id": "unique identifier for this display call",
  "segments_json": "[{\"text\":\"I thought of a way\"},{\"text\":\"Want to try it?\",\"delayMs\":600}]"
}
```

The tool returns to the main runtime environment through existing plugin IPC and calls `Tools.Chat.deliverPrepared` segment by segment. No host or SDK interface is added. Calls with no active session are rejected. After the session ends or the user stops it, publishing cannot continue. The same `message_id` and content can be retried safely. The same identifier with different content is rejected. A single segment accepted but with a lost response is retried with the original timestamp, reusing host deduplication.

Each conversation's input executes in received order. One failure does not discard later accepted input. The AI can publish messages multiple times before and after calling other tools. Ordinary chat initiated directly in the original sub-conversation keeps normal behavior and does not automatically publish to the main conversation.

## Configuration and recovery

- The plugin is off by default, new configurations are also off by default, and at most 8 main conversations can be selected.
- Each main conversation queues at most 16 inputs. Each display tool call is at most 32 segments, and a whole reply is at most 128 segments.
- Each segment is at most 12000 characters, and each call's total body length is at most 48000 characters. A single call's total wait is at most 30 seconds. Longer batches can be split into multiple calls.
- Configuration, conversation associations, and recent tasks are stored in device-local DataStore. Changing configuration does not replace an already created sub-conversation.
- After app or plugin restart, conversation associations are kept and unfinished tasks are marked stopped. After viewing the original record you can resend. The plugin does not automatically repeat model execution.
- The former name was "AI Autonomous Reply". Package ID `com.operit.ai_chat_presentation` and the session toggle ID stay unchanged. Sessions enabled in the old version automatically create the original sub-conversation on the next input.
- The AI selects display content directly in formal chat and no longer calls a model again to excerpt fragments from the final reply.
- This plugin is independent of "AI Proactive Messages" (`com.operit.proactive_messages`), which handles scheduled messages. It does not read or modify its configuration or reservations.

## Build and verify

```sh
node plugins/packages/buildin/workflow/node_modules/typescript/bin/tsc --project plugins/packages/external/ai_chat_presentation/tsconfig.json --noEmit
node --test plugins/packages/external/ai_chat_presentation/tests/*.test.mjs
```

The plugin follows the `plugins/tools/sync_plugin_packages.py` TypeScript compilation and ToolPkg packaging flow, with no extra frontend dependencies.

Tests execute the current TypeScript source directly and simulate host chat and persistence boundaries, covering main-sub conversation routing, AI segmentation and silent choice, inter-segment delay, duplicates and lost responses, attachments and quotes, initial history copying, queueing and failure recovery, stopping and expired sessions, old session toggle migration, Waifu conflict handling, and storage errors. Settings page tests use production Compose rendering, action dispatch, and the `withContext` runtime to verify conversation selection, configuration saving, and the original sub-conversation entry.

Actual host verification (isolated identity, loopback model, no external model requests):

```powershell
.venv/Scripts/python.exe tools/tests/ai_chat_presentation_cli_smoke.py --binary apps/cli/target/debug/operit2.exe --package .ci-artifacts/ai-chat-presentation-0.3.1/ai_chat_presentation-0.3.1.toolpkg
```

This verifies real archive import, menu enabling, persistent parent-child relationship, internal silent replies not appearing in the display conversation, the real publishing tool delivering only the selected two segments, and the internal final reply being kept without leaking.
