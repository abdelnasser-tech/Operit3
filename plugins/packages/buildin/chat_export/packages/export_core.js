/* METADATA
{
    "name": "export_core",
    "api_version": "2.0.1",
    "display_name": {
        "default": "Chat Export Engine",
        "en": "Chat Export Engine"
    },
    "description": {
        "default": "Core export: export chats to Markdown, HTML, JSON, or TXT. Supports single and batch export. No Characters dependency.",
        "en": "Core export: export chats to Markdown, HTML, JSON, or TXT. Supports single and batch export. No Characters dependency."
    },
    "enabledByDefault": true,
    "category": "Chat",
    "tools": [
        {
            "name": "export_chat",
            "description": {
                "default": "Export a specified chat to a file. Supports Markdown / HTML / JSON / TXT formats.",
                "en": "Export a specified chat to a file. Supports Markdown / HTML / JSON / TXT formats."
            },
            "parameters": [
                { "name": "chat_id", "description": { "default": "Target chat id (optional)", "en": "Target chat id (optional)" }, "type": "string", "required": false },
                { "name": "chat_title", "description": { "default": "Target chat title (optional; used when chat_id is empty)", "en": "Target chat title (optional; used when chat_id is empty)" }, "type": "string", "required": false },
                { "name": "chat_query", "description": { "default": "Optional title keyword", "en": "Optional title keyword" }, "type": "string", "required": false },
                { "name": "format", "description": { "default": "Export format: md / html / json / txt (default md)", "en": "Export format: md / html / json / txt (default md)" }, "type": "string", "required": false },
                { "name": "output_dir", "description": { "default": "Output directory (default /sdcard/Download/Operit/chat_exports/)", "en": "Output directory (default /sdcard/Download/Operit/chat_exports/)" }, "type": "string", "required": false },
                { "name": "message_limit", "description": { "default": "Optional: max messages (default 1000)", "en": "Optional: max messages (default 1000)" }, "type": "number", "required": false },
                { "name": "strip_reasoning", "description": { "default": "Optional: strip AI reasoning (think tags), default false", "en": "Optional: strip AI reasoning (think tags), default false" }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "export_all_chats",
            "description": {
                "default": "Batch export all chats to a directory. One file per chat.",
                "en": "Batch export all chats to a directory. One file per chat."
            },
            "parameters": [
                { "name": "format", "description": { "default": "Export format: md / html / json / txt (default md)", "en": "Export format: md / html / json / txt (default md)" }, "type": "string", "required": false },
                { "name": "output_dir", "description": { "default": "Output directory", "en": "Output directory" }, "type": "string", "required": false },
                { "name": "message_limit", "description": { "default": "Optional: max messages per chat (default 500)", "en": "Optional: max messages per chat (default 500)" }, "type": "number", "required": false },
                { "name": "min_messages", "description": { "default": "Optional: min messages to include (default 1)", "en": "Optional: min messages to include (default 1)" }, "type": "number", "required": false },
                { "name": "strip_reasoning", "description": { "default": "Optional: strip AI reasoning (think tags), default false", "en": "Optional: strip AI reasoning (think tags), default false" }, "type": "boolean", "required": false }
            ]
        }
    ]
}*/
"use strict";

const engine = require("./export_engine.js");

async function export_chat(params) {
    try {
        const record = await engine.exportOneChat(params || {});
        complete({
            success: true,
            message: "Chat exported successfully" + (record.reasoning_stripped ? " (reasoning stripped)" : ""),
            data: record,
        });
    } catch (e) {
        complete({ success: false, message: "Export failed: " + ((e && e.message) || String(e)) });
    }
}

async function export_all_chats(params) {
    try {
        const result = await engine.exportManyChats(params || {});
        complete({
            success: true,
            message: "Batch export completed" + (result.reasoning_stripped ? " (reasoning stripped)" : ""),
            data: {
                total_chats: result.total_chats,
                exported: result.exported,
                skipped: result.skipped,
                errors: result.failed,
                format: result.format,
                output_dir: result.output_dir,
                reasoning_stripped: result.reasoning_stripped,
                exported_chats: result.exported_chats,
                error_details: result.error_details.length > 0 ? result.error_details : undefined,
            },
        });
    } catch (e) {
        complete({ success: false, message: "Batch export failed: " + ((e && e.message) || String(e)) });
    }
}

exports.export_chat = export_chat;
exports.export_all_chats = export_all_chats;
