# QQ Bot

Migrates `assistance/examples/qqbot` into Operit2 using ToolPkg API `2.0.0`. The package ID stays `com.operit.qqbot_bundle`, placed as an optional official plugin at `plugins/packages/external/qqbot`.

The Gateway uses `Tools.Net.webSocket` directly. HTTP and attachment downloads use `Tools.Net.http` and `Tools.Files` respectively. The configuration page uses the Compose DSL. The Python Gateway, terminal sessions, local control server, ports, and shell commands have all been removed.

The plugin declares `installation_scope: "device"` and can only be installed as "this device only". It cannot be moved into a shared space. AppID, AppSecret, the listening toggle, auto-reply configuration, and conversation bindings are stored in that device's plugin configuration and do not sync with space extensions. One selected device runs the same Bot's listening and auto-reply. The Waifu dependency can choose its installation scope independently.

## Use

1. In the QQ Bot management console, configure the app and C2C and group message event permissions, and prepare the AppID and AppSecret. Configure a chat model in the app to use text auto-reply. Install Waifu mode and character cards as needed.
2. In "Connect QQ", enter the AppID and AppSecret and click "Save and verify". Verification uses the credentials entered this time and saves only after it passes. A saved secret is not shown again; leaving it blank keeps it, and changing the AppID requires entering the secret again. Test bots can enable the sandbox environment.
3. In "Set up replies", directly select a character card or character group, or follow the current character. Choose to reply to private chats, group messages, or both. Timeout, reply requirements, chat history grouping, and Waifu reply effect configuration are in "Advanced settings". Wait time is entered in seconds.
4. Click "Start bot". This saves the current connection information and reply settings, verifies the connection, and starts auto-reply. Connection success is shown only after QQ's `READY` is received. After starting, reopening the app next time restores running. Clicking "Stop bot" stops both the connection and replies and cancels auto-start next time.
5. Run status and specific errors are shown at the top of the page. Refreshing status, stopping the bot, and saving another part of the settings do not overwrite unsaved input. "Save reply settings" alone does not start a stopped bot.

Each private chat and group binds one persistent native chat. Changing the reply character takes effect only for new conversations. The app must keep running to keep receiving messages. Stopping the bot closes the connection and cancels AI requests being executed.

"Diagnostics" provides the pending event count, a readable message preview, and a clear-queue action. The message preview does not consume events. Messages already handled by auto-reply can be viewed in chat history. For manual sending and receiving, you can also use the event tool to read `replyHint`, then call the send tool. `openid` / `group_openid` come from QQ events; they are not QQ numbers.

## Tools

| Tool | Purpose |
| --- | --- |
| `usage_advice` | Reads setup and message reply instructions |
| `qqbot_configure` | Saves AppID, AppSecret, sandbox, and listening settings |
| `qqbot_status` / `qqbot_dashboard_status` | Reads connection, queue, and auto-reply status |
| `qqbot_test_connection` | Verifies authentication, bot profile, and Gateway |
| `qqbot_service_start` / `qqbot_service_stop` | Starts and stops the connection. Start supports explicit `restart` |
| `qqbot_receive_events` | Reads or consumes events by scene and event name |
| `qqbot_clear_events` | Clears the queue |
| `qqbot_send_c2c_message` / `qqbot_send_group_message` | Sends text or submits QQ message fields through a JSON `payload` |
| `qqbot_auto_reply_configure` | Sets auto-reply scenes, model timeout, conversation grouping, character selection, Waifu profile name, and instructions |
| `qqbot_auto_reply_status` | Views auto-reply and persistent chat bindings |
| `qqbot_auto_reply_start` / `qqbot_auto_reply_stop` | Starts and stops auto-reply. Listening must be on before starting |
| `qqbot_auto_reply_run_once` | Consumes one message matching the scene settings |
| `qqbot_upload_image` | Compatibility image upload, returns `file_info`, does not send a message |
| `qqbot_upload_media` | Uploads an image, video, voice, or file, returns `file_info`, does not send a message |
| `qqbot_send_media` | Uploads and sends an image, video, voice, or file, supports body text, passive reply, and native quoting |
| `qqbot_waifu_preview` | Calls the real Waifu dependency in a specified conversation, returns segments and timing, does not send to QQ |

Pass the original `msg_id` when sending a reply. The service maintains send sequence numbers by scene, target, and original message, and also accepts an explicit `msg_seq`. Rich messages can use `payload` JSON text, or explicitly provide `markdown`, `keyboard`, `card`, `media`, and `message_reference` JSON text. Explicit parameters override same-named fields in `payload`. When `msg_type` is omitted, it is inferred as 7, 2, or 8 from media, Markdown, or image-text card fields. Ordinary text is 0. Conflicting content fields error before going online.

## Lifecycle and boundaries

- The settings page and tools call the same main runtime through in-package IPC. The Gateway, queue, and auto-reply have a single owner.
- Auto-reply can optionally use `com.operit.waifu >= 1.0.0` for sentence splitting and expression matching. When it is not installed or not enabled, only the native Chat final text is sent. Waifu images are uploaded through `/v2/users/{openid}/files` or `/v2/groups/{openid}/files` and sent with `msg_type: 7`. All message segments share the original `msg_id` and monotonically increasing sequence numbers. After a failure, the same chat round is not rerun in another mode.
- `waifu_profile` specifies a named profile in the dependency plugin (initially `default`). Typing rhythm, punctuation, expressions, and selfie rules are managed uniformly on the Waifu mode page. Cancellation, blocking, consumption, and timeout all error explicitly, and already delivered message segments are kept.
- Auto-reply downloads images, videos, voice, files, and attachments in nested quotes through the host file interface and submits them as structured Chat attachments. Voice preferentially uses the WAV URL provided by QQ and gives the ASR reference text to the model. Nested messages are at most 6 levels and 50 elements, with at most 10 attachments in total. Auto-reply skips attachments over 20 MiB and continues with the body text and remaining attachments. Files are stored in the `incoming` subdirectory of the current plugin configuration directory, keeping chat attachment references.
- The pending-consumption queue capacity is 200, and a single read is at most 100 items. When the queue is full, the connection stops and shows an error. The user reads or clears events and then starts explicitly.
- Message events are deduplicated by actual remote message ID. The most recent 512 message identifiers claimed by auto-reply are persisted. Auto-reply and manual consumption share the event queue.
- QQ `RECONNECT` and `INVALID_SESSION` are handled per protocol. Other network errors, heartbeat timeouts, and protocol errors are kept on the status page. The user can start or restart explicitly.
- The secret is stored only in plugin configuration. Status and dashboard do not return the AppSecret.
- When the plugin engine is released, the host session closes its WebSocket. All platforms share the same plugin implementation, and the host is responsible for the specific network connection.

## Development checks

Run from the repository root:

```powershell
node plugins/packages/buildin/workflow/node_modules/typescript/bin/tsc --noEmit -p plugins/packages/external/qqbot/tsconfig.json
node --test plugins/packages/external/qqbot/tests/*.test.mjs
```

The plugin is discovered, compiled, and packaged uniformly by the repository's `plugins/tools/sync_plugin_packages.py`. For the network interface, see `plugins/docs/WEBSOCKET.md`.

Real model, dependency call, and expression resource verification with the official CLI:

```powershell
.venv/Scripts/python.exe tools/tests/waifu_cli_smoke.py --chat <chat-id>
```

The test uses the current identity, model, and Waifu configuration and does not send messages to QQ. Real QQBot send and receive verification requires the user to send a new message in QQ and check status and logs to confirm item-by-item delivery.

The development isolation regression script `tools/tests/qqbot_cli_smoke.py` needs both `--package` and `--waifu-package`. It is only for local protocol regression and is not responsible for deploying the user's normal configuration.

Protocol field check sources: Tencent `tencent-connect/botgo` token and message definitions, and the QQ Bot official documentation for C2C/group file upload and rich media message interfaces. Local media binary direct upload is limited to 5 MiB and supports HTTP(S) URL upload. Chunked upload of larger local files is not implemented yet. Media format and scene permissions are validated by QQ. Whether the model can understand audio and video depends on the selected model.

## Channel public API

`manifest.public_api` publishes `src/channel-api.ts`. After declaring this Bot as a dependency in their manifest, callers only need to copy that file to their own `src/dependencies/qqbot/api.ts` to reference it locally. Message, configuration, context, request, and return types are all defined in this single file. There is no need to copy the inbox or Bot implementation.

```ts
import {request, peek} from "./dependencies/qqbot/api";
const status = await request({action: "status"});
const {messages} = await peek(20, "actual conversation ID");
// After the consumer persists successful processing, acknowledge item by item.
for (const message of messages) {
  // First process and persist message on the caller side.
  // await request({action: "ack", key: message.key});
}
```

`request` derives the return type from `action`. It rejects the Promise when not installed, disabled, version-mismatched, or the call fails. The upstream responses of `reply` and `send` stay `unknown`, with no type guarantee for fields the platform does not promise.

## Multimodal and message attributes (1.2.0)

Event summaries and the channel inbox now provide `author` (nickname, avatar, bot marker), `messageType`, `attachments` (type, MIME, size, width and height, WAV URL, and voice transcript), `card`, recursive `elements`, and this message's `referenceIndex` and the user-quoted object's `referencedMessageIndex`. These attributes do not depend on `include_raw`. The raw event can still be read as needed.

`msg_id` is used for passive reply and deduplication. `message_reference.message_id` uses QQ's reference index: for a received message, take `msg_idx` from `message_scene.ext` (normalized as `referenceIndex`); for a message the bot itself sent, take the response `ext_info.ref_idx`. An Operit internal message ID cannot substitute. Auto-reply and channel `reply` submit only `msg_id` by default. When calling `reply`, use `quote: true` to quote the original message, or pass `message_reference` explicitly. Channel `send` proactively sends using a discovered conversation's `conversationKey`, subject to QQ's proactive message settings and rate limits.

The unified send exit removes known internal quote envelopes (such as `[[reply_to:...]]`, `[CQ:reply,id=...]`, and XML quote attributes). Streaming replies cache unclosed quote markers across sentence splits to avoid sending ID fragments to the group. Model input uses structured JSON distinguishing message ID, sender identity, and body text. The body contains readable quotes, card summaries, and attachments. Authentication tokens and raw events do not enter model input. This filtering targets known protocol markers and does not arbitrarily delete or alter numbers, URLs, or user-written identifiers in ordinary body text.

Channel clients keep existing text call compatibility and support:

```ts
// Ordinary passive reply.
await request({ action: "reply", key: message.key, text: "Got it." });
// Quote the original message, requires a QQ reference index.
await request({ action: "reply", key: message.key, quote: true, text: "Got it." });
// Send a video. audio, image, and file work the same way.
await request({ action: "reply", key: message.key,
  media: { kind: "video", source: "https://example.com/demo.mp4" }, text: "Demo video" });
// Markdown and embedded buttons use native QQ objects.
await request({ action: "reply", key: message.key,
  markdown: { content: "**Processing complete**" }, keyboard: { id: "authorized button template ID" } });
```

After an inbox message is acknowledged, a delayed reply keeps only the necessary routing information and reference index, not the acknowledged message's body, attachments, author profile, or raw event.

## Group chat context and feedback subscription

- By default, the same group shares one persistent chat. A new message that triggers auto-reply interrupts that group's reply being generated and replaces an auto-reply that has not started yet. Different groups and private chats are independent, with at most 3 conversations processed at the same time.
- The settings page option "Isolate group context by member" can use an independent AI session per member. Only a new message from the same member in the same group interrupts that member's reply, and the context tool also filters by member. Turning isolation off restores the original shared chat.
- "Record ordinary messages from group members" is on by default. QQ Bot recent records keep at most 80 items, each body at most 6000 characters. A bound Operit group conversation also shows newly received ordinary messages even if the bot stays silent. When only writing to chat history, attachments show as names. The fix takes effect from newly received messages. Whether messages without an @ mention can be received depends on the event permissions QQ grants the bot.
- The group message reply condition defaults to "Reply only when @ mentioned". It can switch to "Reply to all received group messages" or "AI decides whether to join in".
- In "AI decides whether to join in" mode, an @ mention goes directly into the reply flow. Ordinary messages first go to the chat model to decide, with input including the current text and at most 8 recent history items. QQ-provided voice transcripts can participate in the decision. If the model decides to skip, the decision times out, fails, or output is invalid, the bot stays silent. With "Record ordinary messages from group members" on, these new messages also appear in the bound Operit group conversation.
- When replying, the AI can call `qqbot_chat_context` to read the preceding context of its conversation, default 20 items, at most 50 items, total body at most 12000 characters. The tool reads only the current conversation and does not consume messages.
- Pending reply tasks are persisted, keeping only the latest one per conversation. Already sent content is kept, and inbound messages can be viewed through recent history and subscription. After a send failure or app interruption, check the sent content in "Diagnostics", then choose retry or skip.
- `channel.v1` provides `conversations`, `open_chat`, `history`, `subscribe`, and `peek/ack` with `consumerId`. Feedback plugins subscribe to messages from real Bot conversations, and each consumer acknowledges independently. Maintenance does not rewrite the Bot's global filter configuration. Copying `src/channel-api.ts` gives single-file reference to all types and the client.

These rules have passed local protocol and host simulation tests. Group event permissions, real account networking, and model behavior need verification in the actual environment.
