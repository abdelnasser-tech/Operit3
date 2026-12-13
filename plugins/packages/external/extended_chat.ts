/* METADATA
{
    "api_version": "2.0.0",
    "name": "extended_chat",
    "display_name": {
        "zh": "Extended Chat",
        "en": "Extended Chat"
    },
    "description": {
        "zh": "Generic chat tools: list, find, rename, delete and read conversations, and send to an explicit runtime participant. Character cards are managed by their owning plugin.",
        "en": "Generic chat tools: list, find, rename, delete and read conversations, and send to an explicit runtime participant. Character cards are managed by their owning plugin."
    },
    "enabledByDefault": true,
    "category": "Chat",
    "tools": [
        {
            "name": "list_chats",
            "description": {
                "zh": "List and filter chats (to discover chat_id).",
                "en": "List and filter chats (to discover chat_id)."
            },
            "parameters": [
                {
                    "name": "query",
                    "description": {
                        "zh": "Optional title keyword",
                        "en": "Optional title keyword"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "match",
                    "description": {
                        "zh": "Optional: contains/exact/regex (default contains)",
                        "en": "Optional: contains/exact/regex (default contains)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "limit",
                    "description": {
                        "zh": "Optional max results (default 50)",
                        "en": "Optional max results (default 50)"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "sort_by",
                    "description": {
                        "zh": "Optional: updatedAt/createdAt/messageCount (default updatedAt)",
                        "en": "Optional: updatedAt/createdAt/messageCount (default updatedAt)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "sort_order",
                    "description": {
                        "zh": "Optional: asc/desc (default desc)",
                        "en": "Optional: asc/desc (default desc)"
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "find_chat",
            "description": {
                "zh": "Find a single chat by title and return chat_id.",
                "en": "Find a single chat by title and return chat_id."
            },
            "parameters": [
                {
                    "name": "query",
                    "description": {
                        "zh": "Title keyword/regex",
                        "en": "Title keyword/regex"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "match",
                    "description": {
                        "zh": "Optional: contains/exact/regex (default contains)",
                        "en": "Optional: contains/exact/regex (default contains)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "index",
                    "description": {
                        "zh": "Optional: pick Nth when multiple matches (default 0)",
                        "en": "Optional: pick Nth when multiple matches (default 0)"
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "read_messages",
            "description": {
                "zh": "Read messages from a chat (by chat_id or chat_title).",
                "en": "Read messages from a chat (by chat_id or chat_title)."
            },
            "parameters": [
                {
                    "name": "chat_id",
                    "description": {
                        "zh": "Target chat id (optional)",
                        "en": "Target chat id (optional)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chat_title",
                    "description": {
                        "zh": "Target chat title (optional; used when chat_id is empty)",
                        "en": "Target chat title (optional; used when chat_id is empty)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chat_query",
                    "description": {
                        "zh": "Optional title keyword (used when chat_id/chat_title is empty)",
                        "en": "Optional title keyword (used when chat_id/chat_title is empty)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chat_index",
                    "description": {
                        "zh": "Optional: pick Nth when multiple matches (default 0)",
                        "en": "Optional: pick Nth when multiple matches (default 0)"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "match",
                    "description": {
                        "zh": "Optional: contains/exact/regex (default contains)",
                        "en": "Optional: contains/exact/regex (default contains)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "order",
                    "description": {
                        "zh": "Optional: asc/desc (default desc)",
                        "en": "Optional: asc/desc (default desc)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "limit",
                    "description": {
                        "zh": "Optional: max number of messages (default 20)",
                        "en": "Optional: max number of messages (default 20)"
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "rename_chat",
            "description": {
                "zh": "Rename a chat (by chat_id or chat_title).",
                "en": "Rename a chat (by chat_id or chat_title)."
            },
            "parameters": [
                {
                    "name": "new_title",
                    "description": {
                        "zh": "New chat title",
                        "en": "New chat title"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "chat_id",
                    "description": {
                        "zh": "Target chat id (optional)",
                        "en": "Target chat id (optional)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chat_title",
                    "description": {
                        "zh": "Target chat title (optional; used when chat_id is empty)",
                        "en": "Target chat title (optional; used when chat_id is empty)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chat_query",
                    "description": {
                        "zh": "Optional title keyword (used when chat_id/chat_title is empty)",
                        "en": "Optional title keyword (used when chat_id/chat_title is empty)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chat_index",
                    "description": {
                        "zh": "Optional: pick Nth when multiple matches (default 0)",
                        "en": "Optional: pick Nth when multiple matches (default 0)"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "match",
                    "description": {
                        "zh": "Optional: contains/exact/regex (default contains)",
                        "en": "Optional: contains/exact/regex (default contains)"
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "delete_chat",
            "description": {
                "zh": "Delete a chat (by chat_id or chat_title).",
                "en": "Delete a chat (by chat_id or chat_title)."
            },
            "parameters": [
                {
                    "name": "chat_id",
                    "description": {
                        "zh": "Target chat id (optional)",
                        "en": "Target chat id (optional)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chat_title",
                    "description": {
                        "zh": "Target chat title (optional; used when chat_id is empty)",
                        "en": "Target chat title (optional; used when chat_id is empty)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chat_query",
                    "description": {
                        "zh": "Optional title keyword (used when chat_id/chat_title is empty)",
                        "en": "Optional title keyword (used when chat_id/chat_title is empty)"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chat_index",
                    "description": {
                        "zh": "Optional: pick Nth when multiple matches (default 0)",
                        "en": "Optional: pick Nth when multiple matches (default 0)"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "match",
                    "description": {
                        "zh": "Optional: contains/exact/regex (default contains)",
                        "en": "Optional: contains/exact/regex (default contains)"
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "chat_with_agent",
            "description": {
                "zh": "Send to an existing conversation in an explicit runtime, optionally selecting a participant. Does not read or modify character-card bindings.",
                "en": "Send to an existing conversation in an explicit runtime, optionally selecting a participant. Does not read or modify character-card bindings."
            },
            "parameters": [
                {
                    "name": "message",
                    "description": {
                        "zh": "Original message",
                        "en": "Original message"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "chat_id",
                    "description": {
                        "zh": "Existing chat ID",
                        "en": "Existing chat ID"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "runtime",
                    "description": {
                        "zh": "Chat runtime: main or floating",
                        "en": "Chat runtime: main or floating"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "participant_id",
                    "description": {
                        "zh": "Optional execution participant ID",
                        "en": "Optional execution participant ID"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout",
                    "description": {
                        "zh": "Optional wait seconds, default 180; the task continues after timeout",
                        "en": "Optional wait seconds, default 180; the task continues after timeout"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "notify_reply",
                    "description": {
                        "zh": "Optional reply notification, default false",
                        "en": "Optional reply notification, default false"
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "agent_status",
            "description": {
                "zh": "Check a chat's input processing status.",
                "en": "Check a chat's input processing status."
            },
            "parameters": [
                {
                    "name": "chat_id",
                    "description": {
                        "zh": "Target chat id",
                        "en": "Target chat id"
                    },
                    "type": "string",
                    "required": true
                }
            ]
        }
    ]
}*/

const HistoryChat = (function () {

    interface ToolResponse<T = unknown> {
        success: boolean;
        message: string;
        data?: T;
    }

    type ResolveChatIdParams = {
        chat_id?: string;
        chat_title?: string;
        chat_query?: string;
        chat_index?: number;
        match?: string;
    };

    type ReadMessagesParams = ResolveChatIdParams & {
        order?: string;
        limit?: number;
    };

    type RenameChatParams = ResolveChatIdParams & {
        new_title: string;
    };

    type DeleteChatParams = ResolveChatIdParams;

    type ListChatsParams = {
        query?: string;
        match?: string;
        limit?: number;
        sort_by?: string;
        sort_order?: string;
    };

    type FindChatParams = {
        query: string;
        match?: string;
        index?: number;
    };

    type AgentStatusParams = {
        chat_id: string;
    };

    type ChatWithAgentParams = {
        message: string;
        chat_id: string;
        runtime: 'main' | 'floating';
        participant_id?: string;
        timeout?: number;
        notify_reply?: boolean;
    };

    function normalizeMatchMode(match?: string): 'contains' | 'exact' | 'regex' {
        const m = (match || '').trim().toLowerCase();
        if (m === 'exact' || m === 'regex' || m === 'contains') return m;
        return 'contains';
    }

    async function list_chats_impl(params: ListChatsParams): Promise<ToolResponse> {
        const query = (params?.query ?? '').toString().trim();
        const matchMode = normalizeMatchMode(params?.match);
        const limitRaw = params && params.limit !== undefined ? Number(params.limit) : undefined;
        const limit = limitRaw !== undefined && !isNaN(limitRaw) ? limitRaw : undefined;
        const sortBy = params?.sort_by ? params.sort_by.toString().trim() : undefined;
        const sortOrder = params?.sort_order ? params.sort_order.toString().trim().toLowerCase() : undefined;

        const listParams: ToolParams = {};
        if (query) listParams.query = query;
        if (matchMode) listParams.match = matchMode;
        if (limit !== undefined) listParams.limit = limit;
        if (sortBy) listParams.sort_by = sortBy;
        if (sortOrder) listParams.sort_order = sortOrder;

        const listResult = await Tools.Chat.listChats(listParams);
        const chats = listResult.chats;
        return {
            success: true,
            message: 'Conversation list fetched',
            data: {
                totalCount: listResult?.totalCount ?? chats.length,
                currentChatId: listResult?.currentChatId ?? null,
                matchedCount: listResult?.totalCount ?? chats.length,
                chats,
            }
        };
    }

    async function find_chat_impl(params: FindChatParams): Promise<ToolResponse> {
        const query = (params?.query ?? '').toString().trim();
        if (!query) {
            throw new Error('Missing parameter: query');
        }

        const matchMode = normalizeMatchMode(params?.match);
        const indexRaw = params && params.index !== undefined ? Number(params.index) : 0;
        const index = isNaN(indexRaw) ? 0 : indexRaw;
        const findParams: Parameters<typeof Tools.Chat.findChat>[0] = { query };
        if (matchMode) findParams.match = matchMode;
        if (index !== undefined) findParams.index = index;
        const findResult = await Tools.Chat.findChat(findParams);
        const picked = findResult?.chat ?? null;
        if (!picked) {
            throw new Error(`Chat not found by query: ${query}`);
        }

        return {
            success: true,
            message: 'Conversation lookup complete',
            data: {
                chat: picked,
                matchedCount: findResult?.matchedCount ?? 1,
            }
        };
    }

    async function resolveChatId(params: ResolveChatIdParams): Promise<string> {
        if (params && typeof params.chat_id === 'string' && params.chat_id.trim()) {
            return params.chat_id.trim();
        }

        const title = params && typeof params.chat_title === 'string' ? params.chat_title.trim() : '';
        const query = params && typeof params.chat_query === 'string' ? params.chat_query.trim() : '';
        const matchMode = normalizeMatchMode(params?.match);
        const indexRaw = params && params.chat_index !== undefined ? Number(params.chat_index) : 0;
        const index = isNaN(indexRaw) ? 0 : indexRaw;

        if (!title && !query) {
            throw new Error('Missing parameter: chat_id or chat_title or chat_query is required');
        }

        const needle = title || query;
        const findParams: Parameters<typeof Tools.Chat.findChat>[0] = { query: needle };
        findParams.match = title ? 'exact' : matchMode;
        if (index !== undefined) findParams.index = index;
        const findResult = await Tools.Chat.findChat(findParams);
        const picked = findResult?.chat ?? null;
        if (!picked?.id) {
            throw new Error(`Chat not found by query: ${needle}`);
        }
        return picked.id;
    }

    async function read_messages_impl(params: ReadMessagesParams): Promise<ToolResponse> {
        const chatId = await resolveChatId(params || {});

        const orderRaw = params && params.order !== undefined ? String(params.order).trim().toLowerCase() : '';
        const order = (orderRaw === 'asc' || orderRaw === 'desc') ? orderRaw : 'desc';

        const limitRaw = params && params.limit !== undefined ? Number(params.limit) : 20;
        const limit = isNaN(limitRaw) ? 20 : limitRaw;

        const result = await Tools.Chat.getMessages(chatId, {
            order,
            limit,
        });

        const rawMessages = result.messages;
        const text = rawMessages
            .map((m) => {
                const role = (m.sender ?? '').toString() || 'message';
                const ts = (m.timestamp !== undefined && m.timestamp !== null) ? String(m.timestamp) : '';
                const header = ts ? `[${ts}] ${role}` : role;
                return `${header}:\n${(m.content ?? '').toString()}`;
            })
            .join('\n\n');

        return {
            success: true,
            message: 'Conversation messages read',
            data: {
                result,
                text,
            },
        };
    }

    async function rename_chat_impl(params: RenameChatParams): Promise<ToolResponse> {
        const newTitle = (params?.new_title ?? '').toString().trim();
        if (!newTitle) {
            throw new Error('Missing parameter: new_title');
        }

        const chatId = await resolveChatId(params || {});
        const result = await Tools.Chat.updateTitle(chatId, newTitle);

        return {
            success: true,
            message: 'Conversation renamed',
            data: {
                chat_id: chatId,
                title: newTitle,
                result,
            },
        };
    }

    async function delete_chat_impl(params: DeleteChatParams): Promise<ToolResponse> {
        const chatId = await resolveChatId(params || {});
        const result = await Tools.Chat.deleteChat(chatId);

        return {
            success: true,
            message: 'Conversation deleted',
            data: {
                chat_id: chatId,
                result,
            },
        };
    }

    async function agent_status_impl(params: AgentStatusParams): Promise<ToolResponse> {
        const chatId = (params?.chat_id ?? '').toString().trim();
        if (!chatId) {
            throw new Error('Missing parameter: chat_id');
        }
        const result = await Tools.Chat.agentStatus(chatId);
        return {
            success: true,
            message: 'Conversation status queried',
            data: {
                result,
            },
        };
    }

    /** Sends only a generic SDK request; plugin-owned configuration stays opaque. */
    async function chat_with_agent_impl(params: ChatWithAgentParams): Promise<ToolResponse> {
        const message = (params?.message ?? '').toString();
        const chatId = (params?.chat_id ?? '').toString().trim();
        const runtime = params?.runtime;
        if (!message.trim()) throw new Error('Missing parameter: message');
        if (!chatId) throw new Error('Missing parameter: chat_id');
        if (runtime !== 'main' && runtime !== 'floating') {
            throw new Error('runtime must be main or floating');
        }
        for (const key of ['character_card_name', 'persist_turn', 'hide_user_message', 'disable_warning']) {
            if (Object.prototype.hasOwnProperty.call(params, key)) {
                throw new Error(`Unsupported retired parameter: ${key}`);
            }
        }
        const participantId = params.participant_id?.trim();
        if (params.participant_id !== undefined && !participantId) {
            throw new Error('participant_id must be nonblank when supplied');
        }
        const timeoutSec = params.timeout === undefined ? 180 : Number(params.timeout);
        if (!Number.isFinite(timeoutSec) || timeoutSec <= 0) {
            throw new Error('timeout must be a positive finite number');
        }
        const sendPromise = Tools.Chat.sendMessage({
            kind: 'submit', chatId, runtime,
            input: { text: message, attachments: [], replyToMessageTimestamp: null },
            turn: participantId ? { kind: 'execute', participantId } : { kind: 'execute' },
            notifyReply: params.notify_reply ?? false,
        });
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const timeoutPromise = new Promise<null>((resolve) => {
                timer = setTimeout(() => resolve(null), timeoutSec * 1000);
            });
            const result = await Promise.race([sendPromise, timeoutPromise]);
            return {
                success: true,
                message: result === null ? `Waiting for response timed out (${timeoutSec}s); the task is still running` : 'Message sent',
                data: result === null
                    ? { chat_id: chatId, timeout: true, hint: 'Use agent_status to check execution.' }
                    : { chat_id: chatId, result },
            };
        } finally {
            if (timer !== undefined) clearTimeout(timer);
        }
    }

    async function wrapToolExecution<P>(func: (params: P) => Promise<ToolResponse>, params: P): Promise<void> {
        try {
            const result = await func(params);
            complete(result);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            console.error(`Tool ${func.name} failed unexpectedly`, error);
            complete({
                success: false,
                message: `Failed to read conversation messages: ${message}`,
            });
        }
    }

    async function read_messages(params: ReadMessagesParams): Promise<void> {
        return await wrapToolExecution(read_messages_impl, params);
    }

    async function rename_chat(params: RenameChatParams): Promise<void> {
        return await wrapToolExecution(rename_chat_impl, params);
    }

    async function delete_chat(params: DeleteChatParams): Promise<void> {
        return await wrapToolExecution(delete_chat_impl, params);
    }

    async function list_chats(params: ListChatsParams): Promise<void> {
        return await wrapToolExecution(list_chats_impl, params);
    }

    async function find_chat(params: FindChatParams): Promise<void> {
        return await wrapToolExecution(find_chat_impl, params);
    }

    async function agent_status(params: AgentStatusParams): Promise<void> {
        return await wrapToolExecution(agent_status_impl, params);
    }

    async function chat_with_agent(params: ChatWithAgentParams): Promise<void> {
        return await wrapToolExecution(chat_with_agent_impl, params);
    }

    async function main(): Promise<void> {
        complete({
            success: true,
            message: 'extended_chat tool package loaded',
            data: {
                hint: 'Use extended_chat:read_messages / rename_chat / delete_chat.',
            },
        });
    }

    return {
        list_chats,
        find_chat,
        read_messages,
        rename_chat,
        delete_chat,
        chat_with_agent,
        agent_status,
        main,
    };
})();

exports.list_chats = HistoryChat.list_chats;
exports.find_chat = HistoryChat.find_chat;
exports.read_messages = HistoryChat.read_messages;
exports.rename_chat = HistoryChat.rename_chat;
exports.delete_chat = HistoryChat.delete_chat;
exports.chat_with_agent = HistoryChat.chat_with_agent;
exports.agent_status = HistoryChat.agent_status;
exports.main = HistoryChat.main;
