"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "remote_operit",
    "display_name": {
        "en": "Remote Operit"
    },
    "description": {
        "en": "Call another Operit device over the authenticated peer-link transport for cross-device collaboration: delegate chat work, list remote chats and tools, and run named tools on the paired device. Pair in Settings, Runtime, Device Space, then save the device ID in Remote Operit Setup. Every option has a stored default there, none is hidden."
    },
    "enabledByDefault": true,
    "category": "System",
    "env": [
        {
            "name": "REMOTE_OPERIT_NODE_ID",
            "description": {
                "en": "Paired device node ID, used when no node ID is saved in Remote Operit Setup"
            },
            "required": false
        },
        {
            "name": "REMOTE_OPERIT_DEVICE_LABEL",
            "description": {
                "en": "Human label for the paired device"
            },
            "required": false
        },
        {
            "name": "REMOTE_OPERIT_TIMEOUT_MS",
            "description": {
                "en": "Default peer-link timeout in ms, default 60000"
            },
            "required": false
        }
    ],
    "tools": [
        {
            "name": "usage_advice",
            "advice": true,
            "parameters": [],
            "description": {
                "en": "Remote Operit advice:\n- Use remote_operit_chat when another paired device has files, apps, permissions, or context this device lacks.\n- Pair devices in Settings, Runtime, Device Space first, then save the device ID with remote_operit_configure or in Remote Operit Setup. Peer-link carries the call, no LAN URL or Bearer token.\n- Run remote_operit_test_connection before delegating, it proves pairing with a real catalog round trip.\n- Make the delegated task specific to reduce back-and-forth across devices.\n- remote_operit_call_tool runs a named tool directly on the paired device; avoid high-risk cross-device actions without explicit authorization."
            }
        },
        {
            "name": "remote_operit_configure",
            "description": {
                "en": "Configure and persist the Remote Operit peer-link connection and chat defaults, optionally testing the connection immediately. Partial updates merge with stored settings, an empty string clears a text option."
            },
            "parameters": [
                {
                    "name": "node_id",
                    "description": {
                        "en": "Paired device node ID. Default is the configured node ID from Remote Operit Setup or REMOTE_OPERIT_NODE_ID."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "device_label",
                    "description": {
                        "en": "Human label for the paired device, shown in results."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Peer-link call timeout in ms for this call. Default is the configured timeout (60000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "group",
                    "description": {
                        "en": "Remote chat group (folder). Default is the configured group."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "create_new_chat",
                    "description": {
                        "en": "Create a new remote chat first. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "chat_id",
                    "description": {
                        "en": "Target remote chat ID, used when create_new_chat is false. Default is the configured chat ID, else the remote current chat."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "create_if_none",
                    "description": {
                        "en": "Create a chat when none exists on the remote device. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "show_floating",
                    "description": {
                        "en": "Show the floating chat window on the remote device. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating_mode",
                    "description": {
                        "en": "Floating mode: WINDOW, BALL, VOICE_BALL, FULLSCREEN, RESULT_DISPLAY, or SCREEN_OCR. Default WINDOW."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "auto_enter_voice_chat",
                    "description": {
                        "en": "Enter voice chat right after the floating service starts. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "keep_floating_if_exists",
                    "description": {
                        "en": "Keep an existing floating service instead of replacing it. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating_start_timeout_ms",
                    "description": {
                        "en": "Floating service startup wait in ms, 1000-120000. Default 10000."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "auto_exit_after_ms",
                    "description": {
                        "en": "Stop the floating service this many ms after the chat, -1 disables auto exit. Default -1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "stop_after",
                    "description": {
                        "en": "Stop the remote chat service right after the request finishes. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "notify_reply",
                    "description": {
                        "en": "Ask the remote device to notify when the reply lands. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "set_as_current_chat",
                    "description": {
                        "en": "Make the target chat the remote current chat. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "include_catalog_names",
                    "description": {
                        "en": "Test connection and tool listing include tool names, not just counts. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "catalog_name_limit",
                    "description": {
                        "en": "Cap on tool names returned by catalog listings, 0-500. Default 50."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "allow_remote_tool_call",
                    "description": {
                        "en": "Allow remote_operit_call_tool to run tools on the paired device. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "allowed_tool_prefixes",
                    "description": {
                        "en": "Comma-separated tool name prefixes allowed for remote tool calls, empty means all."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "blocked_tool_prefixes",
                    "description": {
                        "en": "Comma-separated tool name prefixes blocked for remote tool calls, empty means none."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "max_message_chars",
                    "description": {
                        "en": "Reject chat messages longer than this, 0 means no limit. Default 0."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "result_max_chars",
                    "description": {
                        "en": "Truncate the returned reply to this many chars, 0 means no limit. Default 0."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "test_connection",
                    "description": {
                        "en": "Test the peer-link connection right after saving. Default false."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "remote_operit_get_config",
            "description": {
                "en": "Show the stored Remote Operit settings, the effective node ID and timeout, and where each came from."
            },
            "parameters": []
        },
        {
            "name": "remote_operit_test_connection",
            "description": {
                "en": "Test whether the paired device answers over peer-link, by fetching its tool catalog. Returns tool count by category and source."
            },
            "parameters": [
                {
                    "name": "node_id",
                    "description": {
                        "en": "Paired device node ID. Default is the configured node ID from Remote Operit Setup or REMOTE_OPERIT_NODE_ID."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Peer-link call timeout in ms for this call. Default is the configured timeout (60000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "include_catalog_names",
                    "description": {
                        "en": "Include tool names in the result. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "catalog_name_limit",
                    "description": {
                        "en": "Cap on tool names returned, 0-500. Default is the configured limit (50)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "remote_operit_chat",
            "description": {
                "en": "Send one chat request to the paired Operit device over peer-link and wait for the final reply. Resolves or creates the remote chat from the options, which default to Remote Operit Setup."
            },
            "parameters": [
                {
                    "name": "message",
                    "description": {
                        "en": "Message content sent to the remote Operit."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "node_id",
                    "description": {
                        "en": "Paired device node ID. Default is the configured node ID from Remote Operit Setup or REMOTE_OPERIT_NODE_ID."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Peer-link call timeout in ms for this call. Default is the configured timeout (60000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "group",
                    "description": {
                        "en": "Remote chat group (folder). Default is the configured group."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "create_new_chat",
                    "description": {
                        "en": "Create a new remote chat first. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "chat_id",
                    "description": {
                        "en": "Target remote chat ID, used when create_new_chat is false. Default is the configured chat ID, else the remote current chat."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "create_if_none",
                    "description": {
                        "en": "Create a chat when none exists on the remote device. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "show_floating",
                    "description": {
                        "en": "Show the floating chat window on the remote device. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating_mode",
                    "description": {
                        "en": "Floating mode: WINDOW, BALL, VOICE_BALL, FULLSCREEN, RESULT_DISPLAY, or SCREEN_OCR. Default WINDOW."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "auto_enter_voice_chat",
                    "description": {
                        "en": "Enter voice chat right after the floating service starts. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "keep_floating_if_exists",
                    "description": {
                        "en": "Keep an existing floating service instead of replacing it. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating_start_timeout_ms",
                    "description": {
                        "en": "Floating service startup wait in ms, 1000-120000. Default 10000."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "auto_exit_after_ms",
                    "description": {
                        "en": "Stop the floating service this many ms after the chat, -1 disables auto exit. Default -1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "stop_after",
                    "description": {
                        "en": "Stop the remote chat service right after the request finishes. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "notify_reply",
                    "description": {
                        "en": "Ask the remote device to notify when the reply lands. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "set_as_current_chat",
                    "description": {
                        "en": "Make the target chat the remote current chat. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "max_message_chars",
                    "description": {
                        "en": "Reject the message if longer than this, 0 means no limit. Default is the configured value."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "result_max_chars",
                    "description": {
                        "en": "Truncate the returned reply to this many chars, 0 means no limit. Default is the configured value."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "remote_operit_list_chats",
            "description": {
                "en": "List chats on the paired device, with the current chat ID."
            },
            "parameters": [
                {
                    "name": "node_id",
                    "description": {
                        "en": "Paired device node ID. Default is the configured node ID from Remote Operit Setup or REMOTE_OPERIT_NODE_ID."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Peer-link call timeout in ms for this call. Default is the configured timeout (60000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "query",
                    "description": {
                        "en": "Filter by chat title or ID text."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "match",
                    "description": {
                        "en": "contains, exact, or regex. Default contains."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "limit",
                    "description": {
                        "en": "Maximum chats returned, 1-200."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "sort_by",
                    "description": {
                        "en": "updatedAt, createdAt, or messageCount."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "sort_order",
                    "description": {
                        "en": "asc or desc."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "remote_operit_list_tools",
            "description": {
                "en": "List tools available on the paired device from its peer-link catalog, filtered by query, category, or source."
            },
            "parameters": [
                {
                    "name": "node_id",
                    "description": {
                        "en": "Paired device node ID. Default is the configured node ID from Remote Operit Setup or REMOTE_OPERIT_NODE_ID."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Peer-link call timeout in ms for this call. Default is the configured timeout (60000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "query",
                    "description": {
                        "en": "Substring matched against tool name and description."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "category",
                    "description": {
                        "en": "Exact tool category filter."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "source",
                    "description": {
                        "en": "Exact tool source filter."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "include_parameters",
                    "description": {
                        "en": "Include each tool parameter schema. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "limit",
                    "description": {
                        "en": "Maximum tools returned, 1-500. Default is the configured catalog limit (50)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "remote_operit_call_tool",
            "description": {
                "en": "Run one named tool directly on the paired device over peer-link. Gated by allow_remote_tool_call and the allowed and blocked prefix settings. Find names with remote_operit_list_tools."
            },
            "parameters": [
                {
                    "name": "tool_name",
                    "description": {
                        "en": "Exact remote tool name, for example read_file."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "node_id",
                    "description": {
                        "en": "Paired device node ID. Default is the configured node ID from Remote Operit Setup or REMOTE_OPERIT_NODE_ID."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Peer-link call timeout in ms for this call. Default is the configured timeout (60000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "params",
                    "description": {
                        "en": "Tool arguments as an object."
                    },
                    "type": "object",
                    "required": false
                },
                {
                    "name": "params_json",
                    "description": {
                        "en": "Tool arguments as a JSON object string. Wins over params when non-empty."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "remote_operit_agent_status",
            "description": {
                "en": "Check agent execution status for one chat on the paired device."
            },
            "parameters": [
                {
                    "name": "chat_id",
                    "description": {
                        "en": "Remote chat ID."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "node_id",
                    "description": {
                        "en": "Paired device node ID. Default is the configured node ID from Remote Operit Setup or REMOTE_OPERIT_NODE_ID."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Peer-link call timeout in ms for this call. Default is the configured timeout (60000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "remote_operit_cancel_chat",
            "description": {
                "en": "Cancel this plugin execution in one chat on the paired device. Other executions in that chat are not cancelled."
            },
            "parameters": [
                {
                    "name": "chat_id",
                    "description": {
                        "en": "Remote chat ID."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "node_id",
                    "description": {
                        "en": "Paired device node ID. Default is the configured node ID from Remote Operit Setup or REMOTE_OPERIT_NODE_ID."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Peer-link call timeout in ms for this call. Default is the configured timeout (60000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        }
    ]
}
*/
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const config_js_1 = require("../config.js");
const remote = __importStar(require("../remote.js"));
function fileDeps() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
async function deps() {
    const config = await (0, config_js_1.loadRemoteOperitConfig)(fileDeps());
    return {
        config,
        getEnv: (name) => getEnv(name),
        device: (nodeId, timeoutMs) => Tools.device(nodeId, { timeoutMs }),
        saveConfig: (next) => (0, config_js_1.saveRemoteOperitConfig)(fileDeps(), next),
        schedule: (delayMs, run) => { setTimeout(run, delayMs); },
    };
}
function wrap(handler) {
    return (params) => handler(params ?? {}).then((result) => { complete({ success: true, data: result }); }, (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); });
}
function tool(fn) {
    return wrap(async (params) => fn(await deps(), params));
}
exports.usage_advice = wrap(async () => ({
    advice: [
        "Pair devices in Settings, Runtime, Device Space, then save the device ID in Remote Operit Setup or with remote_operit_configure.",
        "Peer-link carries the call, so there is no LAN URL or Bearer token to paste.",
        "Run remote_operit_test_connection before delegating work to the other device.",
        "Use remote_operit_chat for delegated work, remote_operit_list_tools plus remote_operit_call_tool for one exact remote tool.",
    ].join("\n"),
}));
exports.remote_operit_configure = tool(remote.configure);
exports.remote_operit_get_config = tool(async (d) => remote.getConfig(d));
exports.remote_operit_test_connection = tool(remote.testConnection);
exports.remote_operit_chat = tool(remote.remoteChat);
exports.remote_operit_list_chats = tool(remote.listRemoteChats);
exports.remote_operit_list_tools = tool(remote.listRemoteTools);
exports.remote_operit_call_tool = tool(remote.callRemoteTool);
exports.remote_operit_agent_status = tool(remote.agentStatus);
exports.remote_operit_cancel_chat = tool(remote.cancelRemoteChat);
