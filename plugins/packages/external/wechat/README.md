# WeChat Bot

An official optional Operit plugin, package ID `com.operit.wechat_bot`, ToolPkg API `2.0.0`.

It connects directly to the WeChat Bot backend through the host's native HTTP. QR code login, long polling, and text and encrypted media sending and receiving all run inside the plugin main runtime. No OpenClaw, Python, terminal process, local port, or relay server is needed.

## Use

1. Install and enable this plugin. When managing uniformly with External Connectors, also install and enable the connector. Maintenance Control Center, character cards, and Waifu do not need to be installed.
2. In External Connectors, get the WeChat login QR code. After scanning and confirming, listening starts automatically. When the phone asks for a verification code, submit it in the same panel. You can also use the original "WeChat Bot Settings" to scan and start.
3. Send the first message with WeChat, and the console discovers the conversation automatically. By default it only receives messages. For AI auto-reply, configure a chat model and enable auto-reply. The default `native` mode sends native model text. Optionally use a character card, or install Waifu and select its profile to enable sentence splitting and emotion images.
4. Each WeChat user corresponds to an independent native chat. App restart restores explicitly enabled listening. "Stop listening" cancels a reply being processed. "Log out" on the original settings page clears this device's account credentials and pending messages while keeping app chats.

The QR code is generated as SVG by the in-package generator and displayed by native Compose `Svg`, without depending on an external QR code service or WebView. Login expiry, verification code limits, route changes, and interface errors all show the actual status.

## Messages and media

- Supports WeChat Bot private chat text, image, video, file, and voice messages. Server transcript text in voice messages is submitted to the model. Media is submitted as native Chat attachments by actual MIME type. Recognition results are not faked, and conversion of unsupported audio encodings is not claimed.
- Received SILK voice is converted locally to 24 kHz mono WAV, then handed to Chat. Conversion is limited to a 2 MiB original and 2 minutes of audio. When conversion is impossible, the original attachment is still kept, and console download always provides the original file. Actual recognition ability depends on whether the current model supports audio.
- Outbound images, videos, files, and voice go through real file reading, binary MD5, AES-128-ECB / PKCS#7 encryption, and CDN upload, then submit `sendmessage`. Each file is at most 25 MiB. Voice must explicitly provide the original file encoding, sample rate, and duration in milliseconds; no implicit transcoding is done.
- Media sources accept host file paths and HTTPS URLs. File messages can specify a display name, and caption text is sent independently. If upload fails, the media message is not submitted further and no other transport is substituted automatically.
- Inbound media supports the protocol-specified raw 16-byte and hex text base64 key representations, and an explicit hex `aeskey` for images. Decryption validates complete PKCS#7 padding. Files are stored in `incoming` in the plugin configuration directory to keep chat attachment references.
- Sending uses the specific user's `context_token`. Manual tools can pass the token explicitly or use the context saved from that user's most recent inbound message. With no context, it errors explicitly.
- A single text message is at most 4000 Unicode characters. Longer AI-generated text is sent in segments at character boundaries without splitting surrogate pairs, and the final execution receipt is not resent as a message.
- Quotes extract available quoted text and media. With only a server ID, it searches only the same user's history and omits it if not found, without splicing the ID into the body.
- `wechat_set_typing` uses the actual `typing_ticket` to set or cancel the typing state.

## Delivery and lifecycle

- The settings page and tools access the single main runtime through in-package IPC. Each device runs only one listener. Auto-reply processes at most three users in parallel. When the same user sends a new message, the current reply is interrupted, and of multiple pending reply messages only the latest is processed.
- `installation_scope: "device"`. Login credentials, queue, cursor, reply configuration, and conversation bindings are stored only on this device and do not sync to a shared space. Conversation bindings include the Bot ID, so switching accounts does not mix chat history.
- Persistence keeps valid inbound messages, deduplication identifiers, and reply context. A missing cursor does not clear the old value. A single malformed or unsupported message does not block other messages in the same batch. When auto-reply is enabled, the same user's pending reply messages are merged first. When pending reply tasks from different users exceed capacity, the server cursor is kept.
- Connected is shown only after a successful `getupdates` response is received. Network and recoverable business errors reconnect with backoff. Account expiry prompts rescanning. Outbound failures are not resent automatically.
- Stop and logout first block new replies and cancel actual native Chat requests, then wait for already issued HTTP requests to end. The current network interface has no per-request cancellation handle, so stopping may wait for this long poll to expire. It does not open a second listener to bypass it.
- Each auto-reply saves a delivery record after claiming and before processing starts, and saves the delivered count after each segment is sent successfully. After failure, partial delivery, or app interruption, at most 200 failure records are kept for checking, and new messages can keep triggering replies. The settings page can choose "Retry whole request" or "Skip" item by item. Retry may duplicate already delivered content, so check first. A reply interrupted by a new message stops sending later content, and already sent content remains viewable in conversation history.
- Settings page status refresh does not overwrite unsaved input. Closing the page releases the status refresh timer. Saving reply settings does not start a stopped listener and does not interrupt a current reply that is still enabled.
- The app must keep running to receive messages. The current implementation does not register ordinary WeChat group features and does not read a personal WeChat friend list or all chat history.

## Tools

| Tool | Purpose |
| --- | --- |
| `usage_advice` | Views connection and reply instructions |
| `wechat_status` | Login, connection, queue, conversation, and delivery status. Does not return the Bot token |
| `wechat_login` / `wechat_login_verify` / `wechat_login_cancel` | Gets the QR code, submits a verification code, cancels this scan |
| `wechat_logout` | Logs out, deletes this device's credentials and pending messages |
| `wechat_test_connection` | Verifies current account credentials |
| `wechat_service_start` / `wechat_service_stop` | Starts and stops listening. Start can explicitly `restart` |
| `wechat_receive_events` / `wechat_clear_events` | Previews, consumes, or clears the queue |
| `wechat_send_message` / `wechat_send_media` | Sends text or encrypted media |
| `wechat_download_media` | Downloads all media in a specified received message |
| `wechat_set_typing` | Sets or cancels the typing indicator |
| `wechat_auto_reply_configure` | Saves character, Waifu profile, timeout, and reply requirements |
| `wechat_auto_reply_start` / `wechat_auto_reply_stop` | Toggles auto-reply, does not start a stopped listener |
| `wechat_auto_reply_run_once` | Processes one message when listening is ready and continuous auto-reply is off |
| `wechat_delivery_resolve` | Explicitly retries or skips a failed delivery |
| `wechat_reset_conversation` | Unbinds the current Bot's conversation for a user, old chat is kept |

## Host capabilities

Media uses general capabilities added in this repository, not plugin-private platform implementations:

- `CryptoJS.binary.randomHex`: secure random bytes.
- `CryptoJS.binary.md5`: computes MD5 over raw bytes represented in base64.
- `CryptoJS.binary.encryptAesEcb` / `decryptAesEcb`: binary AES-128-ECB / PKCS#7. Input and output are both base64, and the key is 32 hex digits.
- OkHttp request body type `base64`: decoded by the standard HTTP tool into real bytes, keeping the explicit `Content-Type`, without uploading base64 text as a file.

This plugin needs an Operit host containing these changes. Importing only the plugin into an old host does not add native capabilities. All platforms share the same plugin and Rust capabilities, with no Android / Windows / Web specific branches.

## Development checks

Run from the repository root:

```powershell
node plugins/packages/buildin/workflow/node_modules/typescript/bin/tsc --noEmit -p plugins/packages/external/wechat/tsconfig.json
node --test plugins/packages/external/wechat/tests/*.test.mjs plugins/packages/external/qqbot/tests/*.test.mjs plugins/packages/external/waifu/tests/*.test.mjs
node plugins/packages/external/wechat/tests/live-smoke.mjs
```

`live-smoke.mjs` only accesses the real not-logged-in QR code interface. It does not output QR code content, log in to an account, or send messages. Other Node tests use deterministic network, file, timer, and Chat boundaries and call real plugin code, the Waifu public client, and service implementations.

Run native checks in the `core` directory:

```powershell
cargo check -p operit-js-bridge --tests --offline --locked
cargo test -p operit-js-bridge JsBinaryCrypto --lib --offline --locked
cargo test -p operit-js-bridge wechat --lib --offline --locked
cargo test -p operit-tools binary_body_tests --lib --offline --locked
```

The plugin is handled by `plugins/tools/sync_plugin_packages.py` through the standard directory discovery, TypeScript compilation, and ToolPkg packaging chain, delivered as an optional plugin like QQ Bot. Real account scanning, device background running, and WeChat-side media display need actual device verification. Protocol and simulation tests do not replace these verifications.

## Protocol and dependency sources

- Tencent WeChat channel source and protocol: <https://github.com/Tencent/openclaw-weixin>, <https://github.com/Tencent/openclaw-weixin/blob/main/docs/protocol_zh_CN.md>.
- In-package QR code generator: `qrcode-generator` 2.0.4, Copyright (c) Kazuhiko Arase, MIT. Keep the license notice in the original files and declarations. See `THIRD_PARTY_LICENSES.md` for the full license.

## Channel public API

`manifest.public_api` publishes `src/channel-api.ts`. After declaring this Bot as a dependency in their manifest, callers only need to copy that file to their own `src/dependencies/wechat/api.ts` to reference it locally. Message, configuration, context, request, and return types are all defined in this single file. There is no need to copy the inbox or Bot implementation.

```ts
import {request, peek} from "./dependencies/wechat/api";
const status = await request({action: "status"});
const {messages} = await peek(20, "actual conversation ID");
// After the consumer persists successful processing, acknowledge item by item.
for (const message of messages) {
  // First process and persist message on the caller side.
  // await request({action: "ack", key: message.key});
}
```

`request` derives the return type from `action`. It rejects the Promise when not installed, disabled, version-mismatched, or the call fails. The upstream response of `reply` stays `unknown`, with no type guarantee for fields the platform does not promise.

## Conversations and maintenance subscription

`channel.v1` provides the Bot's own private chat conversation list, app chat bindings, bounded recent history, and independent consumer subscriptions. Maintenance Control Center reads these conversations automatically and directly uses their host chat workspace, with no need to enter a WeChat conversation ID or parent chat again. With auto-reply off, the ordinary event queue uses the most recent 200 rolling records. Subscribed maintenance messages are persisted independently. After auto-reply is turned on, queue capacity checks are still kept, and at full load the server cursor is kept to avoid silently losing pending reply messages. The current WeChat channel supports only the private chats actually provided by the connected interface and does not claim support for ordinary WeChat groups.
