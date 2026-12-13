/* METADATA
{
 "api_version": "2.0.0",
 "name": "discord_whatsapp_import_tools",
 "display_name": {
  "zh": "Discord and WhatsApp Import Tools",
  "en": "Discord and WhatsApp Import Tools"
 },
 "description": {
  "zh": "Import old Discord and WhatsApp conversations as brand new Operit chats, or as archive files, without touching existing chats.",
  "en": "Import old Discord and WhatsApp conversations as brand new Operit chats, or as archive files, without touching existing chats. Discord from DiscordChatExporter JSON or CSV, an API message array, or a live channel fetch. WhatsApp from an Export chat text file, normalized JSON, or the msgstore database snapshot with LID addressing resolved through jid_map. Preview first, every option exposed, tokens never echoed."
 },
 "category": "Import",
 "tools": [
  {
   "name": "chat_import_status",
   "description": {
    "zh": "Show Discord and WhatsApp import configuration with token presence only (never token values), every default, and supported sources and formats.",
    "en": "Show Discord and WhatsApp import configuration with token presence only (never token values), every default, and supported sources and formats."
   },
   "parameters": []
  },
  {
   "name": "chat_import_configure",
   "description": {
    "zh": "Save import configuration: Discord token (write only), auth scheme, token file, API base, self identity, default channel, WhatsApp database paths, self name, date order, extractor settings, and any import default. Pass clear_discord_token to remove the stored token.",
    "en": "Save import configuration: Discord token (write only), auth scheme, token file, API base, self identity, default channel, WhatsApp database paths, self name, date order, extractor settings, and any import default. Pass clear_discord_token to remove the stored token."
   },
   "parameters": [
    {
     "name": "discord_token",
     "description": {
      "zh": "Discord token to store in the plugin config dir. Never returned by any tool.",
      "en": "Discord token to store in the plugin config dir. Never returned by any tool."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "clear_discord_token",
     "description": {
      "zh": "Remove the stored Discord token. Default false.",
      "en": "Remove the stored Discord token. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "discord_auth_scheme",
     "description": {
      "zh": "bot, user, or raw.",
      "en": "bot, user, or raw."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "discord_token_file",
     "description": {
      "zh": "Path to a file holding the Discord token.",
      "en": "Path to a file holding the Discord token."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "discord_api_base",
     "description": {
      "zh": "Discord API base URL.",
      "en": "Discord API base URL."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "discord_self_user_id",
     "description": {
      "zh": "Own Discord user id.",
      "en": "Own Discord user id."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "discord_self_author_name",
     "description": {
      "zh": "Own Discord author name.",
      "en": "Own Discord author name."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "discord_default_channel_id",
     "description": {
      "zh": "Default live channel id.",
      "en": "Default live channel id."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "whatsapp_msgstore_path",
     "description": {
      "zh": "msgstore.db snapshot path.",
      "en": "msgstore.db snapshot path."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "whatsapp_wa_db_path",
     "description": {
      "zh": "wa.db snapshot path.",
      "en": "wa.db snapshot path."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "whatsapp_self_name",
     "description": {
      "zh": "Own WhatsApp display name.",
      "en": "Own WhatsApp display name."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "whatsapp_date_order",
     "description": {
      "zh": "auto, dmy, or mdy.",
      "en": "auto, dmy, or mdy."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "whatsapp_timestamp_offset_minutes",
     "description": {
      "zh": "Minutes added to WhatsApp database timestamps.",
      "en": "Minutes added to WhatsApp database timestamps."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "whatsapp_work_dir",
     "description": {
      "zh": "Extractor work directory.",
      "en": "Extractor work directory."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "python_command",
     "description": {
      "zh": "Python command for the extractor.",
      "en": "Python command for the extractor."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "terminal_session",
     "description": {
      "zh": "Terminal session name for the extractor.",
      "en": "Terminal session name for the extractor."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "terminal_wait_ms",
     "description": {
      "zh": "Extractor wait budget in milliseconds.",
      "en": "Extractor wait budget in milliseconds."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "destination",
     "description": {
      "zh": "new_chat default, archive_file, or both. Always a new chat, never overwrites.",
      "en": "new_chat default, archive_file, or both. Always a new chat, never overwrites."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "delivery",
     "description": {
      "zh": "chunked default transcript chunks, or per_message.",
      "en": "chunked default transcript chunks, or per_message."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "sender_mapping",
     "description": {
      "zh": "all_ai default, self_user_others_ai, or all_user (archive).",
      "en": "all_ai default, self_user_others_ai, or all_user (archive)."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_labels",
     "description": {
      "zh": "always default, others, or never.",
      "en": "always default, others, or never."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "timestamp_labels",
     "description": {
      "zh": "date_time default, date, time, iso, or none.",
      "en": "date_time default, date, time, iso, or none."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_label",
     "description": {
      "zh": "Own message label. Default You.",
      "en": "Own message label. Default You."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "include_header",
     "description": {
      "zh": "Import header first. Default true.",
      "en": "Import header first. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_footer",
     "description": {
      "zh": "End footer last. Default false.",
      "en": "End footer last. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_system",
     "description": {
      "zh": "Keep system messages. Default true.",
      "en": "Keep system messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_bots",
     "description": {
      "zh": "Keep bot messages. Default true.",
      "en": "Keep bot messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_attachments",
     "description": {
      "zh": "Keep attachment links. Default true.",
      "en": "Keep attachment links. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_extras",
     "description": {
      "zh": "Keep embeds, stickers, reactions, media notes. Default true.",
      "en": "Keep embeds, stickers, reactions, media notes. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_replies",
     "description": {
      "zh": "Quote replied to message. Default true.",
      "en": "Quote replied to message. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_edited_marker",
     "description": {
      "zh": "Mark edited messages. Default true.",
      "en": "Mark edited messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_deleted",
     "description": {
      "zh": "Keep deleted placeholders. Default true.",
      "en": "Keep deleted placeholders. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "author_include",
     "description": {
      "zh": "Only these author ids or names, comma separated.",
      "en": "Only these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_exclude",
     "description": {
      "zh": "Drop these author ids or names, comma separated.",
      "en": "Drop these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "keyword",
     "description": {
      "zh": "Only messages containing this text.",
      "en": "Only messages containing this text."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "from",
     "description": {
      "zh": "At or after this ISO date or unix time.",
      "en": "At or after this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "to",
     "description": {
      "zh": "At or before this ISO date or unix time.",
      "en": "At or before this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "offset",
     "description": {
      "zh": "Skip this many matching messages. Default 0.",
      "en": "Skip this many matching messages. Default 0."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "limit",
     "description": {
      "zh": "Keep at most this many, 0 means all.",
      "en": "Keep at most this many, 0 means all."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "reverse",
     "description": {
      "zh": "Newest first. Default false.",
      "en": "Newest first. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "chunk_max_messages",
     "description": {
      "zh": "Messages per chunk. Default 200.",
      "en": "Messages per chunk. Default 200."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "chunk_max_chars",
     "description": {
      "zh": "Chars per chunk, 500 to 60000. Default 24000.",
      "en": "Chars per chunk, 500 to 60000. Default 24000."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "title",
     "description": {
      "zh": "Chat title override.",
      "en": "Chat title override."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "title_template",
     "description": {
      "zh": "Title with {source} {title} {count} {first_date} {last_date}.",
      "en": "Title with {source} {title} {count} {first_date} {last_date}."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "group",
     "description": {
      "zh": "Folder or group for the new chat.",
      "en": "Folder or group for the new chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "pinned",
     "description": {
      "zh": "Pin new chat. Default false.",
      "en": "Pin new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "locked",
     "description": {
      "zh": "Lock new chat. Default false.",
      "en": "Lock new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "set_as_current",
     "description": {
      "zh": "Switch to new chat after. Default false.",
      "en": "Switch to new chat after. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "notify",
     "description": {
      "zh": "Notify on last chunk. Default false.",
      "en": "Notify on last chunk. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "on_duplicate",
     "description": {
      "zh": "new_copy default, skip, or error.",
      "en": "new_copy default, skip, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_title_collision",
     "description": {
      "zh": "suffix default, keep, or error.",
      "en": "suffix default, keep, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_error",
     "description": {
      "zh": "keep_partial default, or delete_new_chat.",
      "en": "keep_partial default, or delete_new_chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_chat_id",
     "description": {
      "zh": "Explicit archive chat id. Empty means fresh id every run.",
      "en": "Explicit archive chat id. Empty means fresh id every run."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_id_mode",
     "description": {
      "zh": "fresh default, or deterministic.",
      "en": "fresh default, or deterministic."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "output_path",
     "description": {
      "zh": "Archive path. Default under Download/Operit/chat_import.",
      "en": "Archive path. Default under Download/Operit/chat_import."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "dry_run",
     "description": {
      "zh": "Preview only, write nothing. Default false.",
      "en": "Preview only, write nothing. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "sample_count",
     "description": {
      "zh": "Preview sample size. Default 5.",
      "en": "Preview sample size. Default 5."
     },
     "type": "number",
     "required": false
    }
   ]
  },
  {
   "name": "discord_import_preview",
   "description": {
    "zh": "Preview a Discord import from an export file or a live channel: counts, authors, date range, filter drops, duplicate status, and a sample. Creates nothing.",
    "en": "Preview a Discord import from an export file or a live channel: counts, authors, date range, filter drops, duplicate status, and a sample. Creates nothing."
   },
   "parameters": [
    {
     "name": "path",
     "description": {
      "zh": "Discord export file to import: DiscordChatExporter JSON or CSV, an API message array JSON, or normalized {title, messages} JSON. Omit for a live channel fetch.",
      "en": "Discord export file to import: DiscordChatExporter JSON or CSV, an API message array JSON, or normalized {title, messages} JSON. Omit for a live channel fetch."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "channel_id",
     "description": {
      "zh": "Live Discord channel, DM, or thread id to fetch. Default is the configured channel.",
      "en": "Live Discord channel, DM, or thread id to fetch. Default is the configured channel."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "guild_id",
     "description": {
      "zh": "Guild id, only used to name the conversation and list threads.",
      "en": "Guild id, only used to name the conversation and list threads."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "token",
     "description": {
      "zh": "Discord token for this call only. Prefer chat_import_configure, an env var, or a token file. Never echoed back.",
      "en": "Discord token for this call only. Prefer chat_import_configure, an env var, or a token file. Never echoed back."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "token_file",
     "description": {
      "zh": "Path to a file holding the Discord token. Default is the configured file.",
      "en": "Path to a file holding the Discord token. Default is the configured file."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "auth_scheme",
     "description": {
      "zh": "bot (default), user, or raw. Bot sends Bot plus token, user and raw send the token as-is.",
      "en": "bot (default), user, or raw. Bot sends Bot plus token, user and raw send the token as-is."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "api_base",
     "description": {
      "zh": "Discord API base. Default https://discord.com/api/v10.",
      "en": "Discord API base. Default https://discord.com/api/v10."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_user_id",
     "description": {
      "zh": "Own Discord user id, marks self messages. Live fetches auto-detect when empty.",
      "en": "Own Discord user id, marks self messages. Live fetches auto-detect when empty."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_author_name",
     "description": {
      "zh": "Own Discord author name in an export file, marks self messages.",
      "en": "Own Discord author name in an export file, marks self messages."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "max_messages",
     "description": {
      "zh": "Live fetch cap, 0 fetches all history up to a 100000 safety cap. Default 0.",
      "en": "Live fetch cap, 0 fetches all history up to a 100000 safety cap. Default 0."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "before_id",
     "description": {
      "zh": "Live fetch: only messages before this message id, walking backwards.",
      "en": "Live fetch: only messages before this message id, walking backwards."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "after_id",
     "description": {
      "zh": "Live fetch: only messages after this message id, walking forwards.",
      "en": "Live fetch: only messages after this message id, walking forwards."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "around_id",
     "description": {
      "zh": "Live fetch: the page of messages around this message id.",
      "en": "Live fetch: the page of messages around this message id."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "pinned_only",
     "description": {
      "zh": "Live fetch: pinned messages only. Default false.",
      "en": "Live fetch: pinned messages only. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "page_size",
     "description": {
      "zh": "Live fetch page size, 1 to 100. Default 100.",
      "en": "Live fetch page size, 1 to 100. Default 100."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "max_retries",
     "description": {
      "zh": "Rate limit retries. Default 5.",
      "en": "Rate limit retries. Default 5."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "destination",
     "description": {
      "zh": "new_chat default, archive_file, or both. Always a new chat, never overwrites.",
      "en": "new_chat default, archive_file, or both. Always a new chat, never overwrites."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "delivery",
     "description": {
      "zh": "chunked default transcript chunks, or per_message.",
      "en": "chunked default transcript chunks, or per_message."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "sender_mapping",
     "description": {
      "zh": "all_ai default, self_user_others_ai, or all_user (archive).",
      "en": "all_ai default, self_user_others_ai, or all_user (archive)."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_labels",
     "description": {
      "zh": "always default, others, or never.",
      "en": "always default, others, or never."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "timestamp_labels",
     "description": {
      "zh": "date_time default, date, time, iso, or none.",
      "en": "date_time default, date, time, iso, or none."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_label",
     "description": {
      "zh": "Own message label. Default You.",
      "en": "Own message label. Default You."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "include_header",
     "description": {
      "zh": "Import header first. Default true.",
      "en": "Import header first. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_footer",
     "description": {
      "zh": "End footer last. Default false.",
      "en": "End footer last. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_system",
     "description": {
      "zh": "Keep system messages. Default true.",
      "en": "Keep system messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_bots",
     "description": {
      "zh": "Keep bot messages. Default true.",
      "en": "Keep bot messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_attachments",
     "description": {
      "zh": "Keep attachment links. Default true.",
      "en": "Keep attachment links. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_extras",
     "description": {
      "zh": "Keep embeds, stickers, reactions, media notes. Default true.",
      "en": "Keep embeds, stickers, reactions, media notes. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_replies",
     "description": {
      "zh": "Quote replied to message. Default true.",
      "en": "Quote replied to message. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_edited_marker",
     "description": {
      "zh": "Mark edited messages. Default true.",
      "en": "Mark edited messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_deleted",
     "description": {
      "zh": "Keep deleted placeholders. Default true.",
      "en": "Keep deleted placeholders. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "author_include",
     "description": {
      "zh": "Only these author ids or names, comma separated.",
      "en": "Only these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_exclude",
     "description": {
      "zh": "Drop these author ids or names, comma separated.",
      "en": "Drop these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "keyword",
     "description": {
      "zh": "Only messages containing this text.",
      "en": "Only messages containing this text."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "from",
     "description": {
      "zh": "At or after this ISO date or unix time.",
      "en": "At or after this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "to",
     "description": {
      "zh": "At or before this ISO date or unix time.",
      "en": "At or before this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "offset",
     "description": {
      "zh": "Skip this many matching messages. Default 0.",
      "en": "Skip this many matching messages. Default 0."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "limit",
     "description": {
      "zh": "Keep at most this many, 0 means all.",
      "en": "Keep at most this many, 0 means all."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "reverse",
     "description": {
      "zh": "Newest first. Default false.",
      "en": "Newest first. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "chunk_max_messages",
     "description": {
      "zh": "Messages per chunk. Default 200.",
      "en": "Messages per chunk. Default 200."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "chunk_max_chars",
     "description": {
      "zh": "Chars per chunk, 500 to 60000. Default 24000.",
      "en": "Chars per chunk, 500 to 60000. Default 24000."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "title",
     "description": {
      "zh": "Chat title override.",
      "en": "Chat title override."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "title_template",
     "description": {
      "zh": "Title with {source} {title} {count} {first_date} {last_date}.",
      "en": "Title with {source} {title} {count} {first_date} {last_date}."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "group",
     "description": {
      "zh": "Folder or group for the new chat.",
      "en": "Folder or group for the new chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "pinned",
     "description": {
      "zh": "Pin new chat. Default false.",
      "en": "Pin new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "locked",
     "description": {
      "zh": "Lock new chat. Default false.",
      "en": "Lock new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "set_as_current",
     "description": {
      "zh": "Switch to new chat after. Default false.",
      "en": "Switch to new chat after. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "notify",
     "description": {
      "zh": "Notify on last chunk. Default false.",
      "en": "Notify on last chunk. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "on_duplicate",
     "description": {
      "zh": "new_copy default, skip, or error.",
      "en": "new_copy default, skip, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_title_collision",
     "description": {
      "zh": "suffix default, keep, or error.",
      "en": "suffix default, keep, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_error",
     "description": {
      "zh": "keep_partial default, or delete_new_chat.",
      "en": "keep_partial default, or delete_new_chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_chat_id",
     "description": {
      "zh": "Explicit archive chat id. Empty means fresh id every run.",
      "en": "Explicit archive chat id. Empty means fresh id every run."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_id_mode",
     "description": {
      "zh": "fresh default, or deterministic.",
      "en": "fresh default, or deterministic."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "output_path",
     "description": {
      "zh": "Archive path. Default under Download/Operit/chat_import.",
      "en": "Archive path. Default under Download/Operit/chat_import."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "dry_run",
     "description": {
      "zh": "Preview only, write nothing. Default false.",
      "en": "Preview only, write nothing. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "sample_count",
     "description": {
      "zh": "Preview sample size. Default 5.",
      "en": "Preview sample size. Default 5."
     },
     "type": "number",
     "required": false
    }
   ]
  },
  {
   "name": "discord_import",
   "description": {
    "zh": "Import a Discord conversation from an export file or a live channel as a brand new Operit chat and/or an archive file. Never appends to or overwrites an existing chat.",
    "en": "Import a Discord conversation from an export file or a live channel as a brand new Operit chat and/or an archive file. Never appends to or overwrites an existing chat."
   },
   "parameters": [
    {
     "name": "path",
     "description": {
      "zh": "Discord export file to import: DiscordChatExporter JSON or CSV, an API message array JSON, or normalized {title, messages} JSON. Omit for a live channel fetch.",
      "en": "Discord export file to import: DiscordChatExporter JSON or CSV, an API message array JSON, or normalized {title, messages} JSON. Omit for a live channel fetch."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "channel_id",
     "description": {
      "zh": "Live Discord channel, DM, or thread id to fetch. Default is the configured channel.",
      "en": "Live Discord channel, DM, or thread id to fetch. Default is the configured channel."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "guild_id",
     "description": {
      "zh": "Guild id, only used to name the conversation and list threads.",
      "en": "Guild id, only used to name the conversation and list threads."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "token",
     "description": {
      "zh": "Discord token for this call only. Prefer chat_import_configure, an env var, or a token file. Never echoed back.",
      "en": "Discord token for this call only. Prefer chat_import_configure, an env var, or a token file. Never echoed back."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "token_file",
     "description": {
      "zh": "Path to a file holding the Discord token. Default is the configured file.",
      "en": "Path to a file holding the Discord token. Default is the configured file."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "auth_scheme",
     "description": {
      "zh": "bot (default), user, or raw. Bot sends Bot plus token, user and raw send the token as-is.",
      "en": "bot (default), user, or raw. Bot sends Bot plus token, user and raw send the token as-is."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "api_base",
     "description": {
      "zh": "Discord API base. Default https://discord.com/api/v10.",
      "en": "Discord API base. Default https://discord.com/api/v10."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_user_id",
     "description": {
      "zh": "Own Discord user id, marks self messages. Live fetches auto-detect when empty.",
      "en": "Own Discord user id, marks self messages. Live fetches auto-detect when empty."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_author_name",
     "description": {
      "zh": "Own Discord author name in an export file, marks self messages.",
      "en": "Own Discord author name in an export file, marks self messages."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "max_messages",
     "description": {
      "zh": "Live fetch cap, 0 fetches all history up to a 100000 safety cap. Default 0.",
      "en": "Live fetch cap, 0 fetches all history up to a 100000 safety cap. Default 0."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "before_id",
     "description": {
      "zh": "Live fetch: only messages before this message id, walking backwards.",
      "en": "Live fetch: only messages before this message id, walking backwards."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "after_id",
     "description": {
      "zh": "Live fetch: only messages after this message id, walking forwards.",
      "en": "Live fetch: only messages after this message id, walking forwards."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "around_id",
     "description": {
      "zh": "Live fetch: the page of messages around this message id.",
      "en": "Live fetch: the page of messages around this message id."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "pinned_only",
     "description": {
      "zh": "Live fetch: pinned messages only. Default false.",
      "en": "Live fetch: pinned messages only. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "page_size",
     "description": {
      "zh": "Live fetch page size, 1 to 100. Default 100.",
      "en": "Live fetch page size, 1 to 100. Default 100."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "max_retries",
     "description": {
      "zh": "Rate limit retries. Default 5.",
      "en": "Rate limit retries. Default 5."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "destination",
     "description": {
      "zh": "new_chat default, archive_file, or both. Always a new chat, never overwrites.",
      "en": "new_chat default, archive_file, or both. Always a new chat, never overwrites."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "delivery",
     "description": {
      "zh": "chunked default transcript chunks, or per_message.",
      "en": "chunked default transcript chunks, or per_message."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "sender_mapping",
     "description": {
      "zh": "all_ai default, self_user_others_ai, or all_user (archive).",
      "en": "all_ai default, self_user_others_ai, or all_user (archive)."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_labels",
     "description": {
      "zh": "always default, others, or never.",
      "en": "always default, others, or never."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "timestamp_labels",
     "description": {
      "zh": "date_time default, date, time, iso, or none.",
      "en": "date_time default, date, time, iso, or none."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_label",
     "description": {
      "zh": "Own message label. Default You.",
      "en": "Own message label. Default You."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "include_header",
     "description": {
      "zh": "Import header first. Default true.",
      "en": "Import header first. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_footer",
     "description": {
      "zh": "End footer last. Default false.",
      "en": "End footer last. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_system",
     "description": {
      "zh": "Keep system messages. Default true.",
      "en": "Keep system messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_bots",
     "description": {
      "zh": "Keep bot messages. Default true.",
      "en": "Keep bot messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_attachments",
     "description": {
      "zh": "Keep attachment links. Default true.",
      "en": "Keep attachment links. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_extras",
     "description": {
      "zh": "Keep embeds, stickers, reactions, media notes. Default true.",
      "en": "Keep embeds, stickers, reactions, media notes. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_replies",
     "description": {
      "zh": "Quote replied to message. Default true.",
      "en": "Quote replied to message. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_edited_marker",
     "description": {
      "zh": "Mark edited messages. Default true.",
      "en": "Mark edited messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_deleted",
     "description": {
      "zh": "Keep deleted placeholders. Default true.",
      "en": "Keep deleted placeholders. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "author_include",
     "description": {
      "zh": "Only these author ids or names, comma separated.",
      "en": "Only these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_exclude",
     "description": {
      "zh": "Drop these author ids or names, comma separated.",
      "en": "Drop these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "keyword",
     "description": {
      "zh": "Only messages containing this text.",
      "en": "Only messages containing this text."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "from",
     "description": {
      "zh": "At or after this ISO date or unix time.",
      "en": "At or after this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "to",
     "description": {
      "zh": "At or before this ISO date or unix time.",
      "en": "At or before this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "offset",
     "description": {
      "zh": "Skip this many matching messages. Default 0.",
      "en": "Skip this many matching messages. Default 0."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "limit",
     "description": {
      "zh": "Keep at most this many, 0 means all.",
      "en": "Keep at most this many, 0 means all."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "reverse",
     "description": {
      "zh": "Newest first. Default false.",
      "en": "Newest first. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "chunk_max_messages",
     "description": {
      "zh": "Messages per chunk. Default 200.",
      "en": "Messages per chunk. Default 200."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "chunk_max_chars",
     "description": {
      "zh": "Chars per chunk, 500 to 60000. Default 24000.",
      "en": "Chars per chunk, 500 to 60000. Default 24000."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "title",
     "description": {
      "zh": "Chat title override.",
      "en": "Chat title override."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "title_template",
     "description": {
      "zh": "Title with {source} {title} {count} {first_date} {last_date}.",
      "en": "Title with {source} {title} {count} {first_date} {last_date}."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "group",
     "description": {
      "zh": "Folder or group for the new chat.",
      "en": "Folder or group for the new chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "pinned",
     "description": {
      "zh": "Pin new chat. Default false.",
      "en": "Pin new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "locked",
     "description": {
      "zh": "Lock new chat. Default false.",
      "en": "Lock new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "set_as_current",
     "description": {
      "zh": "Switch to new chat after. Default false.",
      "en": "Switch to new chat after. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "notify",
     "description": {
      "zh": "Notify on last chunk. Default false.",
      "en": "Notify on last chunk. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "on_duplicate",
     "description": {
      "zh": "new_copy default, skip, or error.",
      "en": "new_copy default, skip, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_title_collision",
     "description": {
      "zh": "suffix default, keep, or error.",
      "en": "suffix default, keep, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_error",
     "description": {
      "zh": "keep_partial default, or delete_new_chat.",
      "en": "keep_partial default, or delete_new_chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_chat_id",
     "description": {
      "zh": "Explicit archive chat id. Empty means fresh id every run.",
      "en": "Explicit archive chat id. Empty means fresh id every run."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_id_mode",
     "description": {
      "zh": "fresh default, or deterministic.",
      "en": "fresh default, or deterministic."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "output_path",
     "description": {
      "zh": "Archive path. Default under Download/Operit/chat_import.",
      "en": "Archive path. Default under Download/Operit/chat_import."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "dry_run",
     "description": {
      "zh": "Preview only, write nothing. Default false.",
      "en": "Preview only, write nothing. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "sample_count",
     "description": {
      "zh": "Preview sample size. Default 5.",
      "en": "Preview sample size. Default 5."
     },
     "type": "number",
     "required": false
    }
   ]
  },
  {
   "name": "discord_list_channels",
   "description": {
    "zh": "List Discord guilds (no guild_id) or the channels in a guild, to find a channel_id to import. Needs a configured token.",
    "en": "List Discord guilds (no guild_id) or the channels in a guild, to find a channel_id to import. Needs a configured token."
   },
   "parameters": [
    {
     "name": "guild_id",
     "description": {
      "zh": "Guild id. Omit to list guilds the token can see.",
      "en": "Guild id. Omit to list guilds the token can see."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "token",
     "description": {
      "zh": "Discord token for this call only. Never echoed back.",
      "en": "Discord token for this call only. Never echoed back."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "token_file",
     "description": {
      "zh": "Path to a file holding the Discord token.",
      "en": "Path to a file holding the Discord token."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "auth_scheme",
     "description": {
      "zh": "bot, user, or raw.",
      "en": "bot, user, or raw."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "api_base",
     "description": {
      "zh": "Discord API base URL.",
      "en": "Discord API base URL."
     },
     "type": "string",
     "required": false
    }
   ]
  },
  {
   "name": "discord_list_threads",
   "description": {
    "zh": "List active and archived public threads under a Discord channel. Import a thread by passing its id as channel_id to discord_import.",
    "en": "List active and archived public threads under a Discord channel. Import a thread by passing its id as channel_id to discord_import."
   },
   "parameters": [
    {
     "name": "channel_id",
     "description": {
      "zh": "Parent channel id.",
      "en": "Parent channel id."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "guild_id",
     "description": {
      "zh": "Guild id, needed for active threads.",
      "en": "Guild id, needed for active threads."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "include_archived",
     "description": {
      "zh": "Include archived public threads. Default true.",
      "en": "Include archived public threads. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "token",
     "description": {
      "zh": "Discord token for this call only. Never echoed back.",
      "en": "Discord token for this call only. Never echoed back."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "token_file",
     "description": {
      "zh": "Path to a file holding the Discord token.",
      "en": "Path to a file holding the Discord token."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "auth_scheme",
     "description": {
      "zh": "bot, user, or raw.",
      "en": "bot, user, or raw."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "api_base",
     "description": {
      "zh": "Discord API base URL.",
      "en": "Discord API base URL."
     },
     "type": "string",
     "required": false
    }
   ]
  },
  {
   "name": "whatsapp_import_preview",
   "description": {
    "zh": "Preview a WhatsApp import from an export file or the database snapshot (LID aware): counts, authors, date range, filter drops, duplicate status, candidates when ambiguous, and a sample. Creates nothing.",
    "en": "Preview a WhatsApp import from an export file or the database snapshot (LID aware): counts, authors, date range, filter drops, duplicate status, candidates when ambiguous, and a sample. Creates nothing."
   },
   "parameters": [
    {
     "name": "path",
     "description": {
      "zh": "WhatsApp export file: in-app Export chat .txt, or normalized {title, messages} JSON. Omit to read the database snapshot.",
      "en": "WhatsApp export file: in-app Export chat .txt, or normalized {title, messages} JSON. Omit to read the database snapshot."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "query",
     "description": {
      "zh": "Database lookup by phone digits or contact or group name fragment. LID addressing is resolved through jid_map.",
      "en": "Database lookup by phone digits or contact or group name fragment. LID addressing is resolved through jid_map."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "chat_row_id",
     "description": {
      "zh": "Database chat row id, from whatsapp_list_chats. Most exact selector.",
      "en": "Database chat row id, from whatsapp_list_chats. Most exact selector."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "jid",
     "description": {
      "zh": "Database JID selector, for example a phone JID, a LID JID ending @lid, or a group JID ending @g.us.",
      "en": "Database JID selector, for example a phone JID, a LID JID ending @lid, or a group JID ending @g.us."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "msgstore_path",
     "description": {
      "zh": "msgstore.db snapshot path. Default /sdcard/Download/Operit/wapp/msgstore.db.",
      "en": "msgstore.db snapshot path. Default /sdcard/Download/Operit/wapp/msgstore.db."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "wa_db_path",
     "description": {
      "zh": "wa.db snapshot path for contact names. Default /sdcard/Download/Operit/wapp/wa.db.",
      "en": "wa.db snapshot path for contact names. Default /sdcard/Download/Operit/wapp/wa.db."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_name",
     "description": {
      "zh": "Own display name in a text export, marks self messages.",
      "en": "Own display name in a text export, marks self messages."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "date_order",
     "description": {
      "zh": "auto (default), dmy, or mdy for text export dates.",
      "en": "auto (default), dmy, or mdy for text export dates."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "timestamp_offset_minutes",
     "description": {
      "zh": "Minutes added to WhatsApp timestamps. Default 0.",
      "en": "Minutes added to WhatsApp timestamps. Default 0."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "merge_matches",
     "description": {
      "zh": "Database: merge every matching chat into one import. Default false, ambiguous matches are listed instead.",
      "en": "Database: merge every matching chat into one import. Default false, ambiguous matches are listed instead."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "pick",
     "description": {
      "zh": "Database: when several chats match, pick largest, latest, or first instead of erroring with candidates.",
      "en": "Database: when several chats match, pick largest, latest, or first instead of erroring with candidates."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "keep_snapshot",
     "description": {
      "zh": "Keep the copied database snapshot after extraction. Default false, copies are deleted.",
      "en": "Keep the copied database snapshot after extraction. Default false, copies are deleted."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "extract_only",
     "description": {
      "zh": "Database: only write the normalized JSON extraction, do not import. Default false.",
      "en": "Database: only write the normalized JSON extraction, do not import. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "work_dir",
     "description": {
      "zh": "Directory for the extractor script and its JSON. Default /sdcard/Download/Operit/chat_import.",
      "en": "Directory for the extractor script and its JSON. Default /sdcard/Download/Operit/chat_import."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "python_command",
     "description": {
      "zh": "Python command for the extractor. Default python3.",
      "en": "Python command for the extractor. Default python3."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "terminal_wait_ms",
     "description": {
      "zh": "Extractor wait budget in milliseconds. Default 120000.",
      "en": "Extractor wait budget in milliseconds. Default 120000."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "destination",
     "description": {
      "zh": "new_chat default, archive_file, or both. Always a new chat, never overwrites.",
      "en": "new_chat default, archive_file, or both. Always a new chat, never overwrites."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "delivery",
     "description": {
      "zh": "chunked default transcript chunks, or per_message.",
      "en": "chunked default transcript chunks, or per_message."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "sender_mapping",
     "description": {
      "zh": "all_ai default, self_user_others_ai, or all_user (archive).",
      "en": "all_ai default, self_user_others_ai, or all_user (archive)."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_labels",
     "description": {
      "zh": "always default, others, or never.",
      "en": "always default, others, or never."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "timestamp_labels",
     "description": {
      "zh": "date_time default, date, time, iso, or none.",
      "en": "date_time default, date, time, iso, or none."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_label",
     "description": {
      "zh": "Own message label. Default You.",
      "en": "Own message label. Default You."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "include_header",
     "description": {
      "zh": "Import header first. Default true.",
      "en": "Import header first. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_footer",
     "description": {
      "zh": "End footer last. Default false.",
      "en": "End footer last. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_system",
     "description": {
      "zh": "Keep system messages. Default true.",
      "en": "Keep system messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_bots",
     "description": {
      "zh": "Keep bot messages. Default true.",
      "en": "Keep bot messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_attachments",
     "description": {
      "zh": "Keep attachment links. Default true.",
      "en": "Keep attachment links. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_extras",
     "description": {
      "zh": "Keep embeds, stickers, reactions, media notes. Default true.",
      "en": "Keep embeds, stickers, reactions, media notes. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_replies",
     "description": {
      "zh": "Quote replied to message. Default true.",
      "en": "Quote replied to message. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_edited_marker",
     "description": {
      "zh": "Mark edited messages. Default true.",
      "en": "Mark edited messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_deleted",
     "description": {
      "zh": "Keep deleted placeholders. Default true.",
      "en": "Keep deleted placeholders. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "author_include",
     "description": {
      "zh": "Only these author ids or names, comma separated.",
      "en": "Only these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_exclude",
     "description": {
      "zh": "Drop these author ids or names, comma separated.",
      "en": "Drop these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "keyword",
     "description": {
      "zh": "Only messages containing this text.",
      "en": "Only messages containing this text."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "from",
     "description": {
      "zh": "At or after this ISO date or unix time.",
      "en": "At or after this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "to",
     "description": {
      "zh": "At or before this ISO date or unix time.",
      "en": "At or before this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "offset",
     "description": {
      "zh": "Skip this many matching messages. Default 0.",
      "en": "Skip this many matching messages. Default 0."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "limit",
     "description": {
      "zh": "Keep at most this many, 0 means all.",
      "en": "Keep at most this many, 0 means all."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "reverse",
     "description": {
      "zh": "Newest first. Default false.",
      "en": "Newest first. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "chunk_max_messages",
     "description": {
      "zh": "Messages per chunk. Default 200.",
      "en": "Messages per chunk. Default 200."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "chunk_max_chars",
     "description": {
      "zh": "Chars per chunk, 500 to 60000. Default 24000.",
      "en": "Chars per chunk, 500 to 60000. Default 24000."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "title",
     "description": {
      "zh": "Chat title override.",
      "en": "Chat title override."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "title_template",
     "description": {
      "zh": "Title with {source} {title} {count} {first_date} {last_date}.",
      "en": "Title with {source} {title} {count} {first_date} {last_date}."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "group",
     "description": {
      "zh": "Folder or group for the new chat.",
      "en": "Folder or group for the new chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "pinned",
     "description": {
      "zh": "Pin new chat. Default false.",
      "en": "Pin new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "locked",
     "description": {
      "zh": "Lock new chat. Default false.",
      "en": "Lock new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "set_as_current",
     "description": {
      "zh": "Switch to new chat after. Default false.",
      "en": "Switch to new chat after. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "notify",
     "description": {
      "zh": "Notify on last chunk. Default false.",
      "en": "Notify on last chunk. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "on_duplicate",
     "description": {
      "zh": "new_copy default, skip, or error.",
      "en": "new_copy default, skip, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_title_collision",
     "description": {
      "zh": "suffix default, keep, or error.",
      "en": "suffix default, keep, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_error",
     "description": {
      "zh": "keep_partial default, or delete_new_chat.",
      "en": "keep_partial default, or delete_new_chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_chat_id",
     "description": {
      "zh": "Explicit archive chat id. Empty means fresh id every run.",
      "en": "Explicit archive chat id. Empty means fresh id every run."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_id_mode",
     "description": {
      "zh": "fresh default, or deterministic.",
      "en": "fresh default, or deterministic."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "output_path",
     "description": {
      "zh": "Archive path. Default under Download/Operit/chat_import.",
      "en": "Archive path. Default under Download/Operit/chat_import."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "dry_run",
     "description": {
      "zh": "Preview only, write nothing. Default false.",
      "en": "Preview only, write nothing. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "sample_count",
     "description": {
      "zh": "Preview sample size. Default 5.",
      "en": "Preview sample size. Default 5."
     },
     "type": "number",
     "required": false
    }
   ]
  },
  {
   "name": "whatsapp_import",
   "description": {
    "zh": "Import a WhatsApp conversation from an export file or the database snapshot (LID aware) as a brand new Operit chat and/or an archive file. Never appends to or overwrites an existing chat.",
    "en": "Import a WhatsApp conversation from an export file or the database snapshot (LID aware) as a brand new Operit chat and/or an archive file. Never appends to or overwrites an existing chat."
   },
   "parameters": [
    {
     "name": "path",
     "description": {
      "zh": "WhatsApp export file: in-app Export chat .txt, or normalized {title, messages} JSON. Omit to read the database snapshot.",
      "en": "WhatsApp export file: in-app Export chat .txt, or normalized {title, messages} JSON. Omit to read the database snapshot."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "query",
     "description": {
      "zh": "Database lookup by phone digits or contact or group name fragment. LID addressing is resolved through jid_map.",
      "en": "Database lookup by phone digits or contact or group name fragment. LID addressing is resolved through jid_map."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "chat_row_id",
     "description": {
      "zh": "Database chat row id, from whatsapp_list_chats. Most exact selector.",
      "en": "Database chat row id, from whatsapp_list_chats. Most exact selector."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "jid",
     "description": {
      "zh": "Database JID selector, for example a phone JID, a LID JID ending @lid, or a group JID ending @g.us.",
      "en": "Database JID selector, for example a phone JID, a LID JID ending @lid, or a group JID ending @g.us."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "msgstore_path",
     "description": {
      "zh": "msgstore.db snapshot path. Default /sdcard/Download/Operit/wapp/msgstore.db.",
      "en": "msgstore.db snapshot path. Default /sdcard/Download/Operit/wapp/msgstore.db."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "wa_db_path",
     "description": {
      "zh": "wa.db snapshot path for contact names. Default /sdcard/Download/Operit/wapp/wa.db.",
      "en": "wa.db snapshot path for contact names. Default /sdcard/Download/Operit/wapp/wa.db."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_name",
     "description": {
      "zh": "Own display name in a text export, marks self messages.",
      "en": "Own display name in a text export, marks self messages."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "date_order",
     "description": {
      "zh": "auto (default), dmy, or mdy for text export dates.",
      "en": "auto (default), dmy, or mdy for text export dates."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "timestamp_offset_minutes",
     "description": {
      "zh": "Minutes added to WhatsApp timestamps. Default 0.",
      "en": "Minutes added to WhatsApp timestamps. Default 0."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "merge_matches",
     "description": {
      "zh": "Database: merge every matching chat into one import. Default false, ambiguous matches are listed instead.",
      "en": "Database: merge every matching chat into one import. Default false, ambiguous matches are listed instead."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "pick",
     "description": {
      "zh": "Database: when several chats match, pick largest, latest, or first instead of erroring with candidates.",
      "en": "Database: when several chats match, pick largest, latest, or first instead of erroring with candidates."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "keep_snapshot",
     "description": {
      "zh": "Keep the copied database snapshot after extraction. Default false, copies are deleted.",
      "en": "Keep the copied database snapshot after extraction. Default false, copies are deleted."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "extract_only",
     "description": {
      "zh": "Database: only write the normalized JSON extraction, do not import. Default false.",
      "en": "Database: only write the normalized JSON extraction, do not import. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "work_dir",
     "description": {
      "zh": "Directory for the extractor script and its JSON. Default /sdcard/Download/Operit/chat_import.",
      "en": "Directory for the extractor script and its JSON. Default /sdcard/Download/Operit/chat_import."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "python_command",
     "description": {
      "zh": "Python command for the extractor. Default python3.",
      "en": "Python command for the extractor. Default python3."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "terminal_wait_ms",
     "description": {
      "zh": "Extractor wait budget in milliseconds. Default 120000.",
      "en": "Extractor wait budget in milliseconds. Default 120000."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "destination",
     "description": {
      "zh": "new_chat default, archive_file, or both. Always a new chat, never overwrites.",
      "en": "new_chat default, archive_file, or both. Always a new chat, never overwrites."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "delivery",
     "description": {
      "zh": "chunked default transcript chunks, or per_message.",
      "en": "chunked default transcript chunks, or per_message."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "sender_mapping",
     "description": {
      "zh": "all_ai default, self_user_others_ai, or all_user (archive).",
      "en": "all_ai default, self_user_others_ai, or all_user (archive)."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_labels",
     "description": {
      "zh": "always default, others, or never.",
      "en": "always default, others, or never."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "timestamp_labels",
     "description": {
      "zh": "date_time default, date, time, iso, or none.",
      "en": "date_time default, date, time, iso, or none."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "self_label",
     "description": {
      "zh": "Own message label. Default You.",
      "en": "Own message label. Default You."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "include_header",
     "description": {
      "zh": "Import header first. Default true.",
      "en": "Import header first. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_footer",
     "description": {
      "zh": "End footer last. Default false.",
      "en": "End footer last. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_system",
     "description": {
      "zh": "Keep system messages. Default true.",
      "en": "Keep system messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_bots",
     "description": {
      "zh": "Keep bot messages. Default true.",
      "en": "Keep bot messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_attachments",
     "description": {
      "zh": "Keep attachment links. Default true.",
      "en": "Keep attachment links. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_extras",
     "description": {
      "zh": "Keep embeds, stickers, reactions, media notes. Default true.",
      "en": "Keep embeds, stickers, reactions, media notes. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_replies",
     "description": {
      "zh": "Quote replied to message. Default true.",
      "en": "Quote replied to message. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_edited_marker",
     "description": {
      "zh": "Mark edited messages. Default true.",
      "en": "Mark edited messages. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "include_deleted",
     "description": {
      "zh": "Keep deleted placeholders. Default true.",
      "en": "Keep deleted placeholders. Default true."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "author_include",
     "description": {
      "zh": "Only these author ids or names, comma separated.",
      "en": "Only these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "author_exclude",
     "description": {
      "zh": "Drop these author ids or names, comma separated.",
      "en": "Drop these author ids or names, comma separated."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "keyword",
     "description": {
      "zh": "Only messages containing this text.",
      "en": "Only messages containing this text."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "from",
     "description": {
      "zh": "At or after this ISO date or unix time.",
      "en": "At or after this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "to",
     "description": {
      "zh": "At or before this ISO date or unix time.",
      "en": "At or before this ISO date or unix time."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "offset",
     "description": {
      "zh": "Skip this many matching messages. Default 0.",
      "en": "Skip this many matching messages. Default 0."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "limit",
     "description": {
      "zh": "Keep at most this many, 0 means all.",
      "en": "Keep at most this many, 0 means all."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "reverse",
     "description": {
      "zh": "Newest first. Default false.",
      "en": "Newest first. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "chunk_max_messages",
     "description": {
      "zh": "Messages per chunk. Default 200.",
      "en": "Messages per chunk. Default 200."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "chunk_max_chars",
     "description": {
      "zh": "Chars per chunk, 500 to 60000. Default 24000.",
      "en": "Chars per chunk, 500 to 60000. Default 24000."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "title",
     "description": {
      "zh": "Chat title override.",
      "en": "Chat title override."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "title_template",
     "description": {
      "zh": "Title with {source} {title} {count} {first_date} {last_date}.",
      "en": "Title with {source} {title} {count} {first_date} {last_date}."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "group",
     "description": {
      "zh": "Folder or group for the new chat.",
      "en": "Folder or group for the new chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "pinned",
     "description": {
      "zh": "Pin new chat. Default false.",
      "en": "Pin new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "locked",
     "description": {
      "zh": "Lock new chat. Default false.",
      "en": "Lock new chat. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "set_as_current",
     "description": {
      "zh": "Switch to new chat after. Default false.",
      "en": "Switch to new chat after. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "notify",
     "description": {
      "zh": "Notify on last chunk. Default false.",
      "en": "Notify on last chunk. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "on_duplicate",
     "description": {
      "zh": "new_copy default, skip, or error.",
      "en": "new_copy default, skip, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_title_collision",
     "description": {
      "zh": "suffix default, keep, or error.",
      "en": "suffix default, keep, or error."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "on_error",
     "description": {
      "zh": "keep_partial default, or delete_new_chat.",
      "en": "keep_partial default, or delete_new_chat."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_chat_id",
     "description": {
      "zh": "Explicit archive chat id. Empty means fresh id every run.",
      "en": "Explicit archive chat id. Empty means fresh id every run."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "archive_id_mode",
     "description": {
      "zh": "fresh default, or deterministic.",
      "en": "fresh default, or deterministic."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "output_path",
     "description": {
      "zh": "Archive path. Default under Download/Operit/chat_import.",
      "en": "Archive path. Default under Download/Operit/chat_import."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "dry_run",
     "description": {
      "zh": "Preview only, write nothing. Default false.",
      "en": "Preview only, write nothing. Default false."
     },
     "type": "boolean",
     "required": false
    },
    {
     "name": "sample_count",
     "description": {
      "zh": "Preview sample size. Default 5.",
      "en": "Preview sample size. Default 5."
     },
     "type": "number",
     "required": false
    }
   ]
  },
  {
   "name": "whatsapp_list_chats",
   "description": {
    "zh": "List chats in the WhatsApp database snapshot with resolved names (LID resolved to contact where possible), message counts, and chat_row_id values for exact import.",
    "en": "List chats in the WhatsApp database snapshot with resolved names (LID resolved to contact where possible), message counts, and chat_row_id values for exact import."
   },
   "parameters": [
    {
     "name": "query",
     "description": {
      "zh": "Filter by name, subject, or JID fragment.",
      "en": "Filter by name, subject, or JID fragment."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "limit",
     "description": {
      "zh": "Maximum chats to return. Default 50.",
      "en": "Maximum chats to return. Default 50."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "msgstore_path",
     "description": {
      "zh": "msgstore.db snapshot path.",
      "en": "msgstore.db snapshot path."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "wa_db_path",
     "description": {
      "zh": "wa.db snapshot path.",
      "en": "wa.db snapshot path."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "work_dir",
     "description": {
      "zh": "Extractor work directory.",
      "en": "Extractor work directory."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "python_command",
     "description": {
      "zh": "Python command for the extractor.",
      "en": "Python command for the extractor."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "terminal_wait_ms",
     "description": {
      "zh": "Extractor wait budget in milliseconds.",
      "en": "Extractor wait budget in milliseconds."
     },
     "type": "number",
     "required": false
    },
    {
     "name": "keep_snapshot",
     "description": {
      "zh": "Keep the copied database snapshot. Default false.",
      "en": "Keep the copied database snapshot. Default false."
     },
     "type": "boolean",
     "required": false
    }
   ]
  },
  {
   "name": "chat_import_registry",
   "description": {
    "zh": "List previous imports recorded by this package, or clear registry entries. Clearing never deletes any chat; it only forgets duplicate detection.",
    "en": "List previous imports recorded by this package, or clear registry entries. Clearing never deletes any chat; it only forgets duplicate detection."
   },
   "parameters": [
    {
     "name": "action",
     "description": {
      "zh": "list (default), clear_one, or clear_all.",
      "en": "list (default), clear_one, or clear_all."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "fingerprint",
     "description": {
      "zh": "Fingerprint to clear for clear_one.",
      "en": "Fingerprint to clear for clear_one."
     },
     "type": "string",
     "required": false
    },
    {
     "name": "limit",
     "description": {
      "zh": "Maximum entries to list, newest first. Default 50.",
      "en": "Maximum entries to list, newest first. Default 50."
     },
     "type": "number",
     "required": false
    }
   ]
  }
 ]
}
*/

import {
  loadChatImportConfig,
  loadRegistry,
  readTextFile,
  redactedConfig,
  saveChatImportConfig,
  saveRegistry,
  type ChatImportConfig,
  type DiscordAuthScheme,
} from "../config";
import { DiscordClient } from "../discord";
import { buildPreview, runImport } from "../importer";
import { realRuntime, type ImportRuntime } from "../main";
import {
  filterMessages,
  importOptionsFromParams,
  type ImportConversation,
  type ImportOptions,
} from "../model";
import { parseDiscordExport, parseWhatsAppExport, type SelfIdentity } from "../parse";
import {
  shellQuote,
  WHATSAPP_EXTRACTOR_PYTHON,
  type WhatsAppChatCandidate,
} from "../whatsapp_db";

type Params = Record<string, unknown>;

function str(params: Params, name: string, fallback = ""): string {
  const value = params[name];
  return typeof value === "string" ? value.trim() : fallback;
}

function bool(params: Params, name: string, fallback: boolean): boolean {
  const value = params[name];
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    if (value.toLowerCase() === "true") return true;
    if (value.toLowerCase() === "false") return false;
  }
  return fallback;
}

function int(params: Params, name: string, fallback: number, min: number, max: number): number {
  const value = params[name];
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

function fileNameOf(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

async function wrap(handler: (params: Params) => Promise<unknown>, params: Params): Promise<void> {
  try {
    complete(await handler(params ?? {}));
  } catch (error) {
    complete({ success: false, message: error instanceof Error ? error.message : String(error) });
  }
}

interface ResolvedToken {
  token: string;
  source: "parameter" | "config" | "environment" | "token_file" | "none";
}

/**
 * Token resolution order: explicit parameter, stored config, environment,
 * token file. The value is only handed to the Discord client.
 */
export async function resolveDiscordToken(
  runtime: ImportRuntime,
  config: ChatImportConfig,
  params: Params,
): Promise<ResolvedToken> {
  const fromParam = str(params, "token");
  if (fromParam !== "") return { token: fromParam, source: "parameter" };
  if (config.discordToken !== "") return { token: config.discordToken, source: "config" };
  for (const name of ["OPERIT_DISCORD_TOKEN", "DISCORD_TOKEN", "DISCORD_BOT_TOKEN"]) {
    const value = runtime.getEnv(name);
    if (value && value.trim() !== "") return { token: value.trim(), source: "environment" };
  }
  const tokenFile = str(params, "token_file", config.discordTokenFile);
  if (tokenFile !== "") {
    try {
      const text = await readTextFile(runtime.deps, tokenFile);
      const token = text.trim().split(/\s+/)[0] ?? "";
      if (token !== "") return { token, source: "token_file" };
    } catch {
      throw new Error(`Discord token file could not be read: ${tokenFile}`);
    }
  }
  return { token: "", source: "none" };
}

function authScheme(params: Params, config: ChatImportConfig): DiscordAuthScheme {
  const value = str(params, "auth_scheme", config.discordAuthScheme);
  return value === "user" || value === "raw" ? value : "bot";
}

async function discordClient(
  runtime: ImportRuntime,
  config: ChatImportConfig,
  params: Params,
): Promise<{ client: DiscordClient; tokenSource: string }> {
  const resolved = await resolveDiscordToken(runtime, config, params);
  if (resolved.token === "") {
    throw new Error(
      "No Discord token configured. Set one with chat_import_configure, point token_file at a token file, " +
      "set OPERIT_DISCORD_TOKEN, or import an export file with path instead. Tokens are never echoed back.",
    );
  }
  const apiBase = str(params, "api_base", config.discordApiBase);
  const maxRetries = int(params, "max_retries", 5, 0, 20);
  return {
    client: new DiscordClient(runtime.discord, apiBase, resolved.token, authScheme(params, config), maxRetries),
    tokenSource: resolved.source,
  };
}

async function loadDiscordConversation(
  runtime: ImportRuntime,
  config: ChatImportConfig,
  params: Params,
): Promise<{ conversation: ImportConversation; tokenSource: string }> {
  const self: SelfIdentity = {
    userId: str(params, "self_user_id", config.discordSelfUserId),
    authorName: str(params, "self_author_name", config.discordSelfAuthorName),
  };
  const path = str(params, "path");
  if (path !== "") {
    const text = await readTextFile(runtime.deps, path);
    return { conversation: parseDiscordExport(text, fileNameOf(path), self), tokenSource: "none" };
  }
  const channelId = str(params, "channel_id", config.discordDefaultChannelId);
  if (channelId === "") {
    throw new Error("Pass path for a Discord export file, or channel_id for a live fetch (or set a default channel).");
  }
  const { client, tokenSource } = await discordClient(runtime, config, params);
  if (self.userId === "") {
    try {
      const me = await client.currentUser();
      self.userId = me.id;
      if (self.authorName === "") self.authorName = me.name;
    } catch {
      // Self marking is best effort; the fetch itself will surface auth errors.
    }
  }
  const conversation = await client.fetchConversation({
    channelId,
    maxMessages: int(params, "max_messages", 0, 0, 1000000),
    beforeId: str(params, "before_id"),
    afterId: str(params, "after_id"),
    aroundId: str(params, "around_id"),
    pinnedOnly: bool(params, "pinned_only", false),
    maxRetries: int(params, "max_retries", 5, 0, 20),
    pageSize: int(params, "page_size", 100, 1, 100),
  }, self);
  return { conversation, tokenSource };
}

export interface WhatsAppExtractResult {
  conversation: ImportConversation | null;
  candidates: WhatsAppChatCandidate[];
  outputPath: string;
  scriptPath: string;
  error: string;
  hint: string;
  raw: Record<string, unknown>;
}

export async function runWhatsAppExtractor(
  runtime: ImportRuntime,
  config: ChatImportConfig,
  params: Params,
  mode: "extract" | "list",
  keepOutput = false,
): Promise<WhatsAppExtractResult> {
  const workDir = str(params, "work_dir", config.whatsappWorkDir).replace(/\/+$/, "");
  const stamp = Date.now();
  const scriptPath = `${workDir}/wa_import_extract.py`;
  const configPath = `${workDir}/wa_import_config_${stamp}.json`;
  const outputPath = `${workDir}/wa_import_output_${stamp}.json`;
  const extractorConfig = {
    mode,
    msgstore_path: str(params, "msgstore_path", config.whatsappMsgstorePath),
    wa_db_path: str(params, "wa_db_path", config.whatsappWaDbPath),
    query: str(params, "query"),
    chat_row_id: int(params, "chat_row_id", 0, 0, 1000000000),
    jid: str(params, "jid"),
    limit: mode === "list" ? int(params, "limit", 50, 1, 10000) : 0,
    offset: 0,
    from_ms: 0,
    to_ms: 0,
    merge_matches: bool(params, "merge_matches", false),
    pick: ["largest", "latest", "first"].includes(str(params, "pick")) ? str(params, "pick") : "",
    timestamp_offset_minutes: int(
      params, "timestamp_offset_minutes", config.whatsappTimestampOffsetMinutes, -10080, 10080,
    ),
    keep_snapshot: bool(params, "keep_snapshot", false),
    temp_dir: workDir,
    output_path: outputPath,
  };
  await runtime.deps.files.mkdir(workDir, true).catch(() => undefined);
  await runtime.deps.files.write(scriptPath, WHATSAPP_EXTRACTOR_PYTHON);
  await runtime.deps.files.write(configPath, JSON.stringify(extractorConfig, null, 2));
  const python = str(params, "python_command", config.pythonCommand) || "python3";
  const waitMs = int(params, "terminal_wait_ms", config.terminalWaitMs, 1000, 1800000);
  const command = `${python} ${shellQuote(scriptPath)} ${shellQuote(configPath)}`;
  const result = await runtime.terminal.run(command, config.terminalSession, waitMs);
  // The extractor config carries the lookup query; do not leave it behind.
  await runtime.deps.files.deleteFile?.(configPath).catch(() => undefined);
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(await readTextFile(runtime.deps, outputPath)) as Record<string, unknown>;
  } catch {
    throw new Error(
      `WhatsApp extractor produced no output (exit ${result.exitCode}). ` +
      `Command: ${command}. Output tail: ${result.output.slice(-500)}. ` +
      "Check that the terminal environment has python3 and can read the database snapshot paths, " +
      "or import an Export chat text file with path instead.",
    );
  }
  const candidates = Array.isArray(raw.candidates)
    ? raw.candidates as WhatsAppChatCandidate[]
    : Array.isArray(raw.chats) ? raw.chats as WhatsAppChatCandidate[] : [];
  const error = typeof raw.error === "string" ? raw.error : "";
  let conversation: ImportConversation | null = null;
  if (mode === "extract" && error === "" && Array.isArray(raw.messages)) {
    conversation = parseWhatsAppExport(JSON.stringify(raw), "whatsapp-db.json", {
      selfName: str(params, "self_name", config.whatsappSelfName),
      dateOrder: "auto",
      timestampOffsetMinutes: 0,
      title: "",
    });
    if (raw.hasJidMap === false) {
      conversation.notes.push("This msgstore has no jid_map table, so LID addressing could not be resolved beyond direct JID matches.");
    }
  }
  if (!keepOutput) {
    // Normalized message JSON is private; only extract_only keeps it.
    await runtime.deps.files.deleteFile?.(outputPath).catch(() => undefined);
  }
  return {
    conversation,
    candidates,
    outputPath: keepOutput ? outputPath : "",
    scriptPath,
    error,
    hint: typeof raw.hint === "string" ? raw.hint : "",
    raw,
  };
}

async function loadWhatsAppConversation(
  runtime: ImportRuntime,
  config: ChatImportConfig,
  params: Params,
): Promise<{ conversation: ImportConversation; extract: WhatsAppExtractResult | null }> {
  const path = str(params, "path");
  if (path !== "") {
    const text = await readTextFile(runtime.deps, path);
    const dateOrderRaw = str(params, "date_order", config.whatsappDateOrder);
    const conversation = parseWhatsAppExport(text, fileNameOf(path), {
      selfName: str(params, "self_name", config.whatsappSelfName),
      dateOrder: dateOrderRaw === "dmy" || dateOrderRaw === "mdy" ? dateOrderRaw : "auto",
      timestampOffsetMinutes: int(
        params, "timestamp_offset_minutes", config.whatsappTimestampOffsetMinutes, -10080, 10080,
      ),
      title: "",
    });
    return { conversation, extract: null };
  }
  if (str(params, "query") === "" && int(params, "chat_row_id", 0, 0, 1000000000) === 0 && str(params, "jid") === "") {
    throw new Error(
      "Pass path for a WhatsApp export file, or query, chat_row_id, or jid to read the database snapshot. " +
      "whatsapp_list_chats shows what is in the snapshot.",
    );
  }
  const extract = await runWhatsAppExtractor(runtime, config, params, "extract");
  if (extract.error === "multiple_chats") {
    const lines = extract.candidates.map((c) =>
      `chat_row_id ${c.chatRowId}: ${c.resolvedName || c.subject || c.jid} (${c.messageCount} messages, ${c.jid})`);
    throw new Error(
      `More than one WhatsApp chat matched. Re-run with chat_row_id, pick largest/latest/first, or merge_matches true.\n${lines.join("\n")}`,
    );
  }
  if (extract.error !== "" || extract.conversation === null) {
    throw new Error(
      `No WhatsApp chat matched that selector. ${extract.hint} ` +
      "List the snapshot with whatsapp_list_chats, or import an Export chat text file with path.",
    );
  }
  return { conversation: extract.conversation, extract };
}

function previewResult(
  conversation: ImportConversation,
  options: ImportOptions,
  registry: Awaited<ReturnType<typeof loadRegistry>>,
  params: Params,
  extra: Record<string, unknown>,
): Record<string, unknown> {
  const { messages, report } = filterMessages(conversation, options);
  const preview = buildPreview(
    conversation, messages, report, options, registry,
    int(params, "sample_count", 5, 0, 50),
  );
  return {
    success: true,
    results:
      `${preview.resolvedTitle}: ${preview.keptMessages} of ${preview.totalMessages} message(s) would import ` +
      `as a new chat. Authors: ${preview.authors.map((a) => `${a.name} (${a.count})`).join(", ")}. ` +
      (preview.alreadyImported.length > 0
        ? `Already imported ${preview.alreadyImported.length} time(s); on_duplicate decides what happens. `
        : "Not imported before. ") +
      preview.notes.join(" "),
    preview,
    ...extra,
  };
}

async function statusTool(runtime: ImportRuntime): Promise<unknown> {
  const config = await loadChatImportConfig(runtime.deps);
  const resolved = await resolveDiscordToken(runtime, config, {}).catch(() => ({ token: "", source: "none" as const }));
  const registry = await loadRegistry(runtime.deps);
  return {
    success: true,
    results:
      "Discord: export file (DiscordChatExporter JSON/CSV, API array, normalized JSON) or live channel fetch. " +
      "WhatsApp: Export chat text, normalized JSON, or msgstore database snapshot with LID resolution through jid_map. " +
      "Every import makes a new chat or a fresh archive chat id; existing chats are never appended to or overwritten. " +
      `Discord token source: ${resolved.source}. Previous imports recorded: ${registry.length}.`,
    config: redactedConfig(config),
    discordTokenSource: resolved.source,
    registryCount: registry.length,
  };
}

async function configureTool(runtime: ImportRuntime, params: Params): Promise<unknown> {
  const config = await loadChatImportConfig(runtime.deps);
  const next: ChatImportConfig = { ...config, defaults: { ...config.defaults } };
  if (bool(params, "clear_discord_token", false)) next.discordToken = "";
  const token = str(params, "discord_token");
  if (token !== "") next.discordToken = token;
  const scheme = str(params, "discord_auth_scheme");
  if (scheme === "bot" || scheme === "user" || scheme === "raw") next.discordAuthScheme = scheme;
  const setString = (param: string, field: keyof ChatImportConfig) => {
    if (params[param] !== undefined) (next as any)[field] = str(params, param);
  };
  setString("discord_token_file", "discordTokenFile");
  setString("discord_api_base", "discordApiBase");
  setString("discord_self_user_id", "discordSelfUserId");
  setString("discord_self_author_name", "discordSelfAuthorName");
  setString("discord_default_channel_id", "discordDefaultChannelId");
  setString("whatsapp_msgstore_path", "whatsappMsgstorePath");
  setString("whatsapp_wa_db_path", "whatsappWaDbPath");
  setString("whatsapp_self_name", "whatsappSelfName");
  setString("whatsapp_work_dir", "whatsappWorkDir");
  setString("python_command", "pythonCommand");
  setString("terminal_session", "terminalSession");
  const dateOrder = str(params, "whatsapp_date_order");
  if (dateOrder === "auto" || dateOrder === "dmy" || dateOrder === "mdy") next.whatsappDateOrder = dateOrder;
  if (params.whatsapp_timestamp_offset_minutes !== undefined) {
    next.whatsappTimestampOffsetMinutes = int(params, "whatsapp_timestamp_offset_minutes", 0, -10080, 10080);
  }
  if (params.terminal_wait_ms !== undefined) {
    next.terminalWaitMs = int(params, "terminal_wait_ms", config.terminalWaitMs, 1000, 1800000);
  }
  next.defaults = importOptionsFromParams(params, config.defaults);
  // A configure call must not silently arm a dry run or a one-off title.
  next.defaults.dryRun = false;
  await saveChatImportConfig(runtime.deps, next);
  return {
    success: true,
    results: "Import configuration saved. Token values are stored in the plugin config dir and never returned.",
    config: redactedConfig(next),
  };
}

async function discordPreviewTool(runtime: ImportRuntime, params: Params): Promise<unknown> {
  const config = await loadChatImportConfig(runtime.deps);
  const options = importOptionsFromParams(params, config.defaults);
  const { conversation, tokenSource } = await loadDiscordConversation(runtime, config, params);
  const registry = await loadRegistry(runtime.deps);
  return previewResult(conversation, options, registry, params, { tokenSource });
}

async function discordImportTool(runtime: ImportRuntime, params: Params): Promise<unknown> {
  const config = await loadChatImportConfig(runtime.deps);
  const options = importOptionsFromParams(params, config.defaults);
  const { conversation, tokenSource } = await loadDiscordConversation(runtime, config, params);
  const result = await runImport(runtime.deps, runtime.host, conversation, options);
  return {
    success: true,
    results: importSummary(result),
    import: result,
    tokenSource,
  };
}

async function whatsappPreviewTool(runtime: ImportRuntime, params: Params): Promise<unknown> {
  const config = await loadChatImportConfig(runtime.deps);
  const options = importOptionsFromParams(params, config.defaults);
  const { conversation, extract } = await loadWhatsAppConversation(runtime, config, params);
  const registry = await loadRegistry(runtime.deps);
  return previewResult(conversation, options, registry, params, {
    candidates: extract?.candidates ?? [],
    extractOutputPath: extract?.outputPath ?? "",
  });
}

async function whatsappImportTool(runtime: ImportRuntime, params: Params): Promise<unknown> {
  const config = await loadChatImportConfig(runtime.deps);
  const options = importOptionsFromParams(params, config.defaults);
  if (bool(params, "extract_only", false) && str(params, "path") === "") {
    const extract = await runWhatsAppExtractor(runtime, config, params, "extract", true);
    if (extract.error !== "") {
      throw new Error(`WhatsApp extraction did not select a chat: ${extract.error}. ${extract.hint}`);
    }
    return {
      success: true,
      results: `Extracted normalized WhatsApp JSON to ${extract.outputPath}. Import it later with whatsapp_import path set to that file.`,
      extractOutputPath: extract.outputPath,
      candidates: extract.candidates,
    };
  }
  const { conversation, extract } = await loadWhatsAppConversation(runtime, config, params);
  const result = await runImport(runtime.deps, runtime.host, conversation, options);
  return {
    success: true,
    results: importSummary(result),
    import: result,
    candidates: extract?.candidates ?? [],
    extractOutputPath: extract?.outputPath ?? "",
  };
}

function importSummary(result: Awaited<ReturnType<typeof runImport>>): string {
  if (result.status === "skipped_duplicate") {
    return `Skipped: "${result.title}" was already imported and on_duplicate is skip. Nothing was created.`;
  }
  if (result.status === "dry_run") {
    return `Dry run: "${result.title}" would import ${result.keptMessages} message(s) in ${result.chunksTotal} chunk(s). Nothing was created.`;
  }
  const parts = [`Imported "${result.title}" (${result.keptMessages} messages) as a new chat.`];
  if (result.chatId !== "") parts.push(`New chat id: ${result.chatId}.`);
  if (result.archivePath !== "") parts.push(`Archive file: ${result.archivePath} (chat id ${result.archiveChatId}).`);
  parts.push("No existing chat was appended to or overwritten.");
  if (result.notes.length > 0) parts.push(result.notes.join(" "));
  return parts.join(" ");
}

async function discordListChannelsTool(runtime: ImportRuntime, params: Params): Promise<unknown> {
  const config = await loadChatImportConfig(runtime.deps);
  const { client, tokenSource } = await discordClient(runtime, config, params);
  const guildId = str(params, "guild_id");
  if (guildId === "") {
    const guilds = await client.guilds();
    const lines = guilds.map((g: any) => `${g.id}: ${g.name}`);
    return {
      success: true,
      results: lines.length > 0
        ? `Guilds:\n${lines.join("\n")}\nPass guild_id to list its channels.`
        : "No guilds visible to this token. DM channels can still be imported by channel_id.",
      guilds: guilds.map((g: any) => ({ id: String(g.id), name: String(g.name ?? "") })),
      tokenSource,
    };
  }
  const channels = await client.guildChannels(guildId);
  const summarized = channels.map((c: any) => ({
    id: String(c.id),
    name: String(c.name ?? ""),
    type: typeof c.type === "number" ? c.type : -1,
    topic: String(c.topic ?? ""),
    parentId: String(c.parent_id ?? ""),
  }));
  return {
    success: true,
    results: summarized.map((c) => `${c.id}: #${c.name} (type ${c.type})`).join("\n") || "No channels returned.",
    channels: summarized,
    tokenSource,
  };
}

async function discordListThreadsTool(runtime: ImportRuntime, params: Params): Promise<unknown> {
  const config = await loadChatImportConfig(runtime.deps);
  const channelId = str(params, "channel_id", config.discordDefaultChannelId);
  if (channelId === "") throw new Error("channel_id is required.");
  const { client, tokenSource } = await discordClient(runtime, config, params);
  const threads = await client.threads(
    channelId,
    str(params, "guild_id"),
    bool(params, "include_archived", true),
  );
  const summarized = threads.map((t: any) => ({
    id: String(t.id),
    name: String(t.name ?? ""),
    archived: t.thread_metadata?.archived === true,
    messageCount: typeof t.message_count === "number" ? t.message_count : null,
  }));
  return {
    success: true,
    results: summarized.length > 0
      ? summarized.map((t) => `${t.id}: ${t.name}${t.archived ? " (archived)" : ""}`).join("\n") +
        "\nImport one with discord_import channel_id set to the thread id."
      : "No threads found under that channel.",
    threads: summarized,
    tokenSource,
  };
}

async function whatsappListChatsTool(runtime: ImportRuntime, params: Params): Promise<unknown> {
  const config = await loadChatImportConfig(runtime.deps);
  const extract = await runWhatsAppExtractor(runtime, config, params, "list");
  const chats = extract.candidates;
  const total = typeof extract.raw.total === "number" ? extract.raw.total : chats.length;
  return {
    success: true,
    results: chats.length > 0
      ? chats.map((c) =>
          `chat_row_id ${c.chatRowId}: ${c.resolvedName || c.subject || c.jid} (${c.messageCount} messages, ${c.jid})`,
        ).join("\n") + `\nShowing ${chats.length} of ${total} chat(s). Import one with whatsapp_import chat_row_id.`
      : "No chats with messages in that database snapshot.",
    chats,
    total,
    extractOutputPath: extract.outputPath,
  };
}

async function registryTool(runtime: ImportRuntime, params: Params): Promise<unknown> {
  const action = str(params, "action", "list");
  const registry = await loadRegistry(runtime.deps);
  if (action === "clear_all") {
    await saveRegistry(runtime.deps, []);
    return {
      success: true,
      results: `Cleared ${registry.length} registry entr${registry.length === 1 ? "y" : "ies"}. No chat was deleted.`,
      entries: [],
    };
  }
  if (action === "clear_one") {
    const print = str(params, "fingerprint");
    if (print === "") throw new Error("fingerprint is required for clear_one.");
    const kept = registry.filter((entry) => entry.fingerprint !== print);
    await saveRegistry(runtime.deps, kept);
    return {
      success: true,
      results: `Cleared ${registry.length - kept.length} registry entr${registry.length - kept.length === 1 ? "y" : "ies"}. No chat was deleted.`,
      entries: kept,
    };
  }
  const limit = int(params, "limit", 50, 1, 1000);
  const entries = [...registry].reverse().slice(0, limit);
  return {
    success: true,
    results: entries.length > 0
      ? entries.map((e) =>
          `${e.fingerprint}: ${e.title} (${e.source}, ${e.messageCount} messages, ${e.status}, chat ${e.chatId || "none"})`,
        ).join("\n")
      : "No imports recorded yet.",
    entries,
  };
}

export const toolHandlers = {
  chat_import_status: (runtime: ImportRuntime, params: Params) => statusTool(runtime),
  chat_import_configure: configureTool,
  discord_import_preview: discordPreviewTool,
  discord_import: discordImportTool,
  discord_list_channels: discordListChannelsTool,
  discord_list_threads: discordListThreadsTool,
  whatsapp_import_preview: whatsappPreviewTool,
  whatsapp_import: whatsappImportTool,
  whatsapp_list_chats: whatsappListChatsTool,
  chat_import_registry: registryTool,
};

exports.chat_import_status = (params: Params) => wrap((p) => statusTool(realRuntime()), params);
exports.chat_import_configure = (params: Params) => wrap((p) => configureTool(realRuntime(), p), params);
exports.discord_import_preview = (params: Params) => wrap((p) => discordPreviewTool(realRuntime(), p), params);
exports.discord_import = (params: Params) => wrap((p) => discordImportTool(realRuntime(), p), params);
exports.discord_list_channels = (params: Params) => wrap((p) => discordListChannelsTool(realRuntime(), p), params);
exports.discord_list_threads = (params: Params) => wrap((p) => discordListThreadsTool(realRuntime(), p), params);
exports.whatsapp_import_preview = (params: Params) => wrap((p) => whatsappPreviewTool(realRuntime(), p), params);
exports.whatsapp_import = (params: Params) => wrap((p) => whatsappImportTool(realRuntime(), p), params);
exports.whatsapp_list_chats = (params: Params) => wrap((p) => whatsappListChatsTool(realRuntime(), p), params);
exports.chat_import_registry = (params: Params) => wrap((p) => registryTool(realRuntime(), p), params);
