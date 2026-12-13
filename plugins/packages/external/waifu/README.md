# Waifu Mode Plugin

An independent ToolPkg API 2.0.0 plugin, package ID `com.operit.waifu`. Ordinary chat can use Waifu mode directly, supporting input merging, streaming sentence splitting, typing rhythm, emotion expression images, custom prompts, and selfie prompt rules. Plugins such as QQBot can also use the sentence-splitting capability through `requires` and the public client.

## Install and configure

Import and enable `waifu.toolpkg` and the character card plugin it declares as a dependency. Turn the mode on for the current character on the toolbox "Waifu Mode" page, or switch it in the chat input menu. Settings bind to the character card, character group, or model conversation selection, and ordinary chat reads settings by the character actually bound to the conversation.

Conversation binding is queried through the character card plugin's `chat.configuration.binding.find` and is used only to determine which selection the Waifu settings belong to. A conversation created while the character card plugin is off can have no binding. Later enabling the character card plugin does not automatically bind a character to those conversations. For an unbound conversation, Waifu adds no input toggle, does not merge input, does not append a prompt, and does not take over reply display. Text, images, and quotes are sent through the ordinary chat flow. Only after the user explicitly binds does it use that selection's existing Waifu settings. Storage or dependency errors in the binding query itself are still reported.

The settings page provides, in the Operit1 manner, a master toggle, merged sending and wait time, typing speed, sentence-ending punctuation, custom prompt, expression management, and selfie appearance keywords. Expression management can preview built-in images, import local images, and remove images. Changes save automatically and take effect from the next reply.

Input merging waits for short messages to stop being entered before submitting. Continuous speaking waits at most 15 seconds, and a batch reaching 20 messages or 16000 characters also submits immediately. Consecutively submitted attachments and quotes keep their original information and are sent in order. Messages submitted through the plugin API do not go through manual input merging. Segmented delivery uses the host message display interface, and each delivered bubble and completion state is written to the conversation record. Re-entering the chat keeps the same bubbles. Model context still uses the complete original semantic message.

When rolling back a conversation or editing and resending, the host first waits for the `before_history_truncate` lifecycle to complete, then restores the workspace, deletes the original history, and sends the new content. Waifu clears that conversation's undelivered merged input and queued sends and waits for the executing native request to cancel. The character card plugin simultaneously ends the original group chat plan and releases the recovery cursor. The new send does not carry the old batch, and other conversations' input is unaffected. If lifecycle or cancellation fails, rollback stops and the original history is kept. This flow requires updating the host, character card, and Waifu plugins together.

- The first text segment is delivered immediately, and later text segments wait by per-character delay, at most 3 seconds per segment. Waiting and network sending do not block model stream collection.
- Sentence-ending punctuation can be removed, keeping ellipses, code, and formulas.
- Built-in old-version expressions: 9 categories, 53 images. When enabled, the prompt asks the model to output tags such as `<emotion>happy</emotion>` by emotion, and the interface returns independent image segments.
- `emojis` stores the complete category-to-image-source mapping. `resource:` specifies an in-package resource, and HTTP(S) URLs and Host file paths indicate custom images. Categories can be added or existing categories modified.
- The selfie toggle adds appearance and drawing prompt rules. Appearance keywords must be filled in, and a usable drawing tool must be installed and configured. Markdown images produced by the model are also delivered as independent image segments.
- Custom XML is delivered as opaque original content, without parsing attributes, modifying inner text, or converting it to an image or emotion segment. Ordinary chat does not apply typing delay to XML and still hands it as Markdown content to the host's existing XML rendering chain for the corresponding plugin to handle, for example the electronic mouth's `<voice ...>`. Paired tags and self-closing tags are delivered as a whole, and not-yet-closed content waits until the reply completes and is delivered as-is. Whether the specific format is valid is judged by the renderer. The dependency API keeps the existing protocol and passes XML as-is with `kind: "text"`, leaving display to the consuming plugin.
- Each reply fixes a configuration snapshot. Configuration changes take effect from the next reply.

Ordinary chat mode CLI tools:

```text
waifu:waifu_mode_get {}
waifu:waifu_mode_set {"selection":"card:<character ID>","mode_json":"complete Mode JSON"}
```

`Mode` contains `enabled`, `mergeSend`, `mergeDelayMs`, and `settings`. `waifu_mode_get` returns the current character selection and complete configuration.

External plugin configuration is managed independently through named profiles, default name `default`. The consuming plugin explicitly selects a profile. CLI tools:

```text
waifu:waifu_settings_get {"profile":"default"}
waifu:waifu_settings_set {"profile":"default","settings_json":"complete Settings JSON"}
```

## Call as a plugin dependency

Declare in the consuming plugin's manifest:

```json
{
  "requires": [{ "id": "com.operit.waifu", "min_version": "1.0.0" }]
}
```

Copy the public file `src/api.ts` as-is to the consuming plugin's `src/dependencies/waifu/api.ts`:

```ts
import { stream } from "./dependencies/waifu/api.js";

/** Delivers native AI output through the declared waifu dependency. */
async function reply(chatId: string, text: string): Promise<void> {
  for await (const event of stream({
    kind: "submit", chatId, runtime: "main",
    input: { text, attachments: [], replyToMessageTimestamp: null },
    turn: { kind: "execute" }, notifyReply: false,
  }, "default")) {
    if (event.type === "segment") {
      // Send text or upload the actual image using the consumer's transport.
      console.log(event.index, event.segment);
    }
  }
}
```

Event protocol:

```ts
{ type: "segment", index: 0, segment: { kind: "text", text: "Hello." } }
{ type: "segment", index: 1, segment: { kind: "image", source: "/operitapp/data/cache/...", emotion: "happy" } }
{ type: "completed", result: /* originating native Chat receipt */ }
```

`source` is a Host-readable file path or image URL. The consuming plugin is responsible for delivering the image to the target platform. Do not send the path as chat text. `completed.result.aiResponse` is the original final receipt, and already delivered sentences do not need to be sent again.

## Call boundaries

The public client keeps the calling plugin's native Chat execution ownership. Model calls and cancellation use that caller's `Tools.Chat`. The Waifu main runtime holds settings, sentence-splitting sessions, and expression resolution, and receives JSON through the `session.open` / `session.feed` / `session.close` public methods. A single IPC handles only one snapshot and does not hang the whole model request, so the public call's 60 second deadline does not limit the whole reply duration.

Prompt hooks apply to conversations with ordinary Waifu mode enabled and to sentence-splitting sessions explicitly opened by external consumers. When an external consumer holds the session, that consumer delivers segments, and the ordinary chat display interface does not take over again. Thinking, tool, and status semantic parts are not delivered as sentences. Rewritten already sent content, unknown emotion, image read failure, queue over limit, or the model not completing successfully all error explicitly. Exiting iteration early cancels the actual model request, closes the observer, and releases the plugin session. At most 64 concurrent sessions are allowed, each session at most 64 assistant messages. A single snapshot is limited to 2 MiB, and the pending delivery queue is limited to 256 segments.

## Check

Repository root:

```powershell
node plugins/packages/buildin/workflow/node_modules/typescript/bin/tsc --noEmit -p plugins/packages/external/waifu/tsconfig.json
node --test plugins/packages/external/waifu/tests/*.test.mjs plugins/packages/external/qqbot/tests/*.test.mjs
```

Real model and dependency verification with the official CLI:

```powershell
.venv/Scripts/python.exe tools/tests/waifu_cli_smoke.py --chat <chat-id>
```

The script uses the installed CLI's current identity and persistent settings and calls QQBot's real public client. It does not create a temporary identity or rewrite model configuration, and does not send messages to QQ. Results include text, images, and delivery times.
