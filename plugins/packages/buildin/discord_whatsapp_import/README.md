# Discord and WhatsApp Import

Imports old Discord and WhatsApp conversations into Operit 3 as brand new
chats. An import never appends to, overwrites, or reuses the id of an
existing chat, so importing an old conversation cannot conflict with
anything already on the device. Re-importing the same conversation makes
another new copy by default (`on_duplicate`: `new_copy`, `skip`, or
`error`), and a title that already exists gets a `(2)` suffix by default
(`on_title_collision`: `suffix`, `keep`, or `error`).

## Tools

- `chat_import_status`: configuration with token presence only, every
  default, supported sources.
- `chat_import_configure`: save token (write only, never returned), auth
  scheme, token file, API base, self identity, default channel, WhatsApp
  database paths, self name, date order, extractor settings, and any import
  default.
- `discord_import_preview` / `discord_import`: DiscordChatExporter JSON or
  CSV, a raw API message array, normalized `{title, messages}` JSON, or a
  live channel, DM, or thread fetch with pagination (`before_id`,
  `after_id`, `around_id`, `pinned_only`, `max_messages`).
- `discord_list_channels`: guilds, then channels, to find a `channel_id`.
- `discord_list_threads`: active and archived public threads; import one by
  passing its id as `channel_id`.
- `whatsapp_import_preview` / `whatsapp_import`: in-app Export chat text
  (Android and iOS layouts, `date_order` auto/dmy/mdy), normalized JSON, or
  the `msgstore.db` plus `wa.db` snapshot.
- `whatsapp_list_chats`: chats in the snapshot with resolved names and
  `chat_row_id` values for exact import.
- `chat_import_registry`: previous imports; clearing entries never deletes
  a chat.

## Destinations

- `destination: new_chat` (default) creates a new chat and delivers the
  conversation into it. `delivery: chunked` (default) groups messages into
  transcript chunks with author and original time labels, committed at
  increasing past timestamps, so order is preserved and no model runs.
  `delivery: per_message` delivers one chat message per source message.
- `destination: archive_file` writes an Operit chat archive JSON
  (formatVersion 5) under `/sdcard/Download/Operit/chat_import` by default.
  Import it from Settings, Data, Import chat JSON. The archive chat id is
  fresh on every run unless `archive_chat_id` or
  `archive_id_mode: deterministic` is set, so the file always creates a new
  chat instead of updating one. Archive mode is the one that can map own
  messages to the user role with exact timestamps
  (`sender_mapping: self_user_others_ai`).
- `destination: both` does both.

Every filter and rendering choice is a parameter: system and bot messages,
attachments, embeds, stickers, reactions, replies, edited and deleted
markers, author include and exclude, keyword, date bounds, offset and
limit, reverse order, chunk sizes, title and title template, group, pinned,
locked, set as current, notify, and error handling (`keep_partial` or
`delete_new_chat`). Preview tools and `dry_run` show counts, authors, date
range, filter drops, duplicate status, and a sample before anything is
created.

## Discord tokens

Resolution order: `token` parameter, stored config, `OPERIT_DISCORD_TOKEN`
/ `DISCORD_TOKEN` / `DISCORD_BOT_TOKEN` environment, then `token_file`.
`auth_scheme: bot` sends `Bot <token>`; `user` and `raw` send the token
as-is. Tokens are never returned by a tool, never written to the registry,
an archive, or a chat, and never appear in error messages. A bot needs
read access to the channel and the Message Content intent for message text.

## WhatsApp database and LID addressing

WhatsApp now addresses direct messages by LID (a long number at `@lid`),
not by the phone number JID, so resolving phone to PN jid row to chat finds
nothing. The bundled extractor resolves through the `jid_map` table:

```text
phone/name -> wa.db wa_contacts -> PN jid row (s.whatsapp.net)
-> jid_map.jid_row_id = PN row, giving jid_map.lid_row_id
-> chat.jid_row_id in (LID row, PN row) -> message.chat_row_id
```

Select a chat by `query` (phone digits or name fragment), `chat_row_id`
(from `whatsapp_list_chats`), or `jid` (phone JID, `@lid` JID, or group
`@g.us` JID). Ambiguous matches are listed as candidates instead of
guessing; `pick` or `merge_matches` overrides. Group sender names resolve
LID to PN to contact the same way.

The extractor is a standard-library Python script written to the work dir
(default `/sdcard/Download/Operit/chat_import`) and run through the
terminal. It copies `msgstore.db` (with `-wal` and `-shm`) and `wa.db`,
queries the copies read only, deletes the copies unless `keep_snapshot`,
and writes normalized JSON. It never writes to the live databases and never
reads the WhatsApp key file. Default snapshot paths are
`/sdcard/Download/Operit/wapp/msgstore.db` and
`/sdcard/Download/Operit/wapp/wa.db`; both are configurable. Message data
stays on the device. `extract_only` writes the normalized JSON without
importing, for inspection or a later import by `path`.

## Tests

```sh
node ../character_cards/node_modules/typescript/bin/tsc -p tsconfig.json
node ../character_cards/node_modules/typescript/bin/tsc -p tsconfig.tests.json
node --test tests-dist/tests/discord_whatsapp_import.test.js
```

The database tests build a synthetic `msgstore.db` and `wa.db` with a LID
addressed DM and run the real extractor against them, so the LID chain is
proven without any real message data.
