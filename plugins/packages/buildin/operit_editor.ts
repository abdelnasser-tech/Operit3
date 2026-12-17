/* METADATA
{
    "api_version": "2.0.0",
    "name": "operit_editor",
    "display_name": {
        "zh": "Operit Platform Editor",
        "en": "Operit Platform Editor"
    },
    "description": {
        "zh": "Manage Operit2 packages, skills, MCP, models, preferences, chats, and workspaces through the real core command executor.",
        "en": "Manage Operit2 packages, skills, MCP, models, preferences, chats, and workspaces through the real core command executor."
    },
    "enabledByDefault": true,
    "category": "System",
    "tools": [
        {
            "name": "operit_editor",
            "display": {"label": {"zh": "Manage Operit settings", "en": "Manage Operit settings"}, "icon": "edit"},
            "description": {
                "zh": "Execute Operit2 editing commands via Tools.SoftwareSettings.exec(args), using the same executor as execute_cli_command. Use [] for live help, or e.g. [\"package\",\"list\"], [\"package\",\"enable\",\"name\"], [\"prefs\",\"show\"]. Read state first and verify state afterward. Settings changes pass the agent settings access gate: ask-first by default shows an approval card in chat, sensitive settings always ask, applied changes show an Undo card, and a denied change must not be retried without the user asking. Not a shell or arbitrary script evaluator; natural-language query is not supported.",
                "en": "Execute Operit2 editing commands via Tools.SoftwareSettings.exec(args), using the same executor as execute_cli_command. Use [] for live help, or e.g. [\"package\",\"list\"], [\"package\",\"enable\",\"name\"], [\"prefs\",\"show\"]. Read state first and verify state afterward. Settings changes pass the agent settings access gate: ask-first by default shows an approval card in chat, sensitive settings always ask, applied changes show an Undo card, and a denied change must not be retried without the user asking. Not a shell or arbitrary script evaluator; natural-language query is not supported."
            },
            "parameters": [
                {
                    "name": "args",
                    "description": {
                        "zh": "Required CLI string argument array (a JSON-encoded array is also accepted), without the operit2 executable name. An empty array requests help. Each argument is forwarded unchanged, including JSON tool payloads.",
                        "en": "Required CLI string argument array (a JSON-encoded array is also accepted), without the operit2 executable name. An empty array requests help. Each argument is forwarded unchanged, including JSON tool payloads."
                    },
                    "type": "array",
                    "required": true
                }
            ]
        }
    ]
}*/

/// <reference path="../../types/v200/index.d.ts" />

type OperitEditorParams = {
    args: string[] | string;
};

/** Validates structured CLI arguments without splitting or rewriting their contents. */
function commandArgs(value: unknown): string[] {
    let args = value;
    if (typeof args === "string") {
        try {
            args = JSON.parse(args);
        } catch {
            throw new Error('operit_editor: args must be a string array or its JSON string, e.g. ["package","list"].');
        }
    }
    if (!Array.isArray(args)) {
        throw new Error('operit_editor: an args string array is required; use [] for command help. Natural-language query is not supported.');
    }
    for (let index = 0; index < args.length; index++) {
        if (typeof args[index] !== "string") {
            throw new Error(`operit_editor: args[${index}] must be a string.`);
        }
    }
    return args;
}

/** Executes the requested command through the host tool and preserves its result or failure. */
async function operit_editor(params: OperitEditorParams) {
    if (!params || typeof params !== "object" || Array.isArray(params)) {
        throw new Error('operit_editor: a parameter object is required, e.g. {"args":["package","list"]}.');
    }
    if (Object.prototype.hasOwnProperty.call(params, "query")) {
        throw new Error('operit_editor: query has been removed; use an args string array to run a command, or [] for command help.');
    }
    return await Tools.SoftwareSettings.exec(commandArgs(params.args));
}

exports.operit_editor = operit_editor;
exports.main = operit_editor;
