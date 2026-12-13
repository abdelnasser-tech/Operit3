"use strict";
/**
 * Live Discord history fetching over the Discord HTTP API.
 *
 * The token is resolved by the caller and only ever placed in the
 * Authorization header. It is never logged, returned, or written anywhere
 * by this module. Error messages carry status and Discord's own message,
 * never request headers.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DiscordClient = exports.DiscordApiError = void 0;
exports.authorizationHeader = authorizationHeader;
const parse_1 = require("./parse");
class DiscordApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
exports.DiscordApiError = DiscordApiError;
function authorizationHeader(token, scheme) {
    const trimmed = token.trim();
    if (scheme === "bot")
        return trimmed.toLowerCase().startsWith("bot ") ? trimmed : `Bot ${trimmed}`;
    return trimmed;
}
class DiscordClient {
    constructor(runtime, apiBase, token, scheme, maxRetries) {
        this.runtime = runtime;
        this.apiBase = apiBase;
        this.token = token;
        this.scheme = scheme;
        this.maxRetries = maxRetries;
    }
    async get(path) {
        const url = `${this.apiBase.replace(/\/+$/, "")}${path}`;
        let attempt = 0;
        for (;;) {
            const response = await this.runtime.http({
                url,
                method: "GET",
                headers: {
                    Authorization: authorizationHeader(this.token, this.scheme),
                    "Content-Type": "application/json",
                    "User-Agent": "Operit3 (discord_whatsapp_import, 0.1.0)",
                },
            });
            if (response.status === 429 && attempt < this.maxRetries) {
                attempt++;
                let waitMs = 1000 * attempt;
                try {
                    const parsed = JSON.parse(response.body);
                    if (typeof parsed.retry_after === "number")
                        waitMs = Math.ceil(parsed.retry_after * 1000) + 100;
                }
                catch {
                    // Keep the backoff.
                }
                await this.runtime.sleep(Math.min(waitMs, 60000));
                continue;
            }
            if (response.status < 200 || response.status >= 300) {
                let detail = "";
                try {
                    const parsed = JSON.parse(response.body);
                    detail = typeof parsed.message === "string" ? `: ${parsed.message}` : "";
                }
                catch {
                    detail = "";
                }
                const hint = response.status === 401
                    ? " The token was rejected; check the token and auth_scheme (bot tokens need scheme bot)."
                    : response.status === 403
                        ? " The token cannot read this channel; check bot permissions and the Message Content intent."
                        : response.status === 404
                            ? " Channel not found for this token."
                            : "";
                throw new DiscordApiError(response.status, `Discord API ${response.status}${detail}.${hint}`);
            }
            try {
                return JSON.parse(response.body);
            }
            catch {
                throw new DiscordApiError(response.status, "Discord API returned a non-JSON response.");
            }
        }
    }
    async currentUser() {
        const user = await this.get("/users/@me");
        return { id: String(user.id ?? ""), name: String(user.global_name || user.username || "") };
    }
    async channel(channelId) {
        return this.get(`/channels/${encodeURIComponent(channelId)}`);
    }
    async guildChannels(guildId) {
        const channels = await this.get(`/guilds/${encodeURIComponent(guildId)}/channels`);
        return Array.isArray(channels) ? channels : [];
    }
    async guilds() {
        const guilds = await this.get("/users/@me/guilds");
        return Array.isArray(guilds) ? guilds : [];
    }
    async threads(channelId, guildId, includeArchived) {
        const found = [];
        if (guildId !== "") {
            try {
                const active = await this.get(`/guilds/${encodeURIComponent(guildId)}/threads/active`);
                for (const thread of Array.isArray(active.threads) ? active.threads : []) {
                    if (String(thread.parent_id ?? "") === channelId)
                        found.push(thread);
                }
            }
            catch {
                // Active thread listing needs guild access; archived may still work.
            }
        }
        if (includeArchived) {
            const archived = await this.get(`/channels/${encodeURIComponent(channelId)}/threads/archived/public?limit=100`);
            for (const thread of Array.isArray(archived.threads) ? archived.threads : [])
                found.push(thread);
        }
        const seen = new Set();
        return found.filter((thread) => {
            const id = String(thread.id ?? "");
            if (id === "" || seen.has(id))
                return false;
            seen.add(id);
            return true;
        });
    }
    /**
     * Fetches channel history. Discord returns newest first; pages walk
     * backwards with before, or forwards with after when afterId is set.
     * aroundId fetches the single page Discord returns around that message.
     */
    async fetchConversation(options, self) {
        const channelId = options.channelId.trim();
        if (!/^\d+$/.test(channelId))
            throw new Error("channel_id must be a numeric Discord channel id.");
        let title = `channel ${channelId}`;
        let subtitle = "";
        let guildId = "";
        try {
            const channel = await this.channel(channelId);
            guildId = String(channel.guild_id ?? "");
            if (Array.isArray(channel.recipients) && channel.recipients.length > 0) {
                const names = channel.recipients
                    .map((r) => String(r.global_name || r.username || r.id))
                    .join(", ");
                title = `DM with ${names}`;
            }
            else if (channel.name) {
                title = `#${String(channel.name)}`;
            }
            subtitle = String(channel.topic ?? "");
        }
        catch (error) {
            if (error instanceof DiscordApiError && (error.status === 401 || error.status === 403))
                throw error;
            // A channel read failure should not block a message fetch that may work.
        }
        if (guildId !== "") {
            try {
                const guild = await this.get(`/guilds/${encodeURIComponent(guildId)}`);
                if (guild.name)
                    subtitle = [String(guild.name), subtitle].filter(Boolean).join(" - ");
            }
            catch {
                // Guild name is decoration only.
            }
        }
        const pageSize = Math.min(100, Math.max(1, options.pageSize));
        const cap = options.maxMessages > 0 ? options.maxMessages : 100000;
        const raw = [];
        if (options.pinnedOnly) {
            const pins = await this.get(`/channels/${channelId}/pins`);
            const items = Array.isArray(pins) ? pins : Array.isArray(pins.items) ? pins.items : [];
            for (const item of items)
                raw.push(item.message ?? item);
        }
        else if (options.aroundId !== "") {
            const page = await this.get(`/channels/${channelId}/messages?limit=${pageSize}&around=${encodeURIComponent(options.aroundId)}`);
            if (Array.isArray(page))
                raw.push(...page);
        }
        else if (options.afterId !== "") {
            let after = options.afterId;
            while (raw.length < cap) {
                const page = await this.get(`/channels/${channelId}/messages?limit=${pageSize}&after=${encodeURIComponent(after)}`);
                if (!Array.isArray(page) || page.length === 0)
                    break;
                // After pages come back newest first within the page.
                const ordered = [...page].sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
                raw.push(...ordered);
                after = String(ordered[ordered.length - 1].id);
                if (page.length < pageSize)
                    break;
            }
        }
        else {
            let before = options.beforeId;
            while (raw.length < cap) {
                const query = before !== "" ? `&before=${encodeURIComponent(before)}` : "";
                const page = await this.get(`/channels/${channelId}/messages?limit=${pageSize}${query}`);
                if (!Array.isArray(page) || page.length === 0)
                    break;
                raw.push(...page);
                before = String(page[page.length - 1].id);
                if (page.length < pageSize)
                    break;
            }
        }
        const trimmed = raw.slice(0, cap);
        const messages = trimmed.map((item) => (0, parse_1.discordMessageFromApi)(item, self));
        messages.sort((a, b) => a.timestamp - b.timestamp);
        const byId = new Map(messages.map((m) => [m.id, m]));
        for (const message of messages) {
            if (message.replyToId !== "" && message.replyToText === "") {
                const target = byId.get(message.replyToId);
                if (target) {
                    message.replyToAuthor = target.authorName;
                    message.replyToText = target.text;
                }
            }
        }
        const notes = [];
        if (options.maxMessages === 0 && trimmed.length >= cap) {
            notes.push(`Stopped at the ${cap} message safety cap. Use before_id to continue from the oldest fetched message.`);
        }
        return { source: "discord", sourceId: channelId, title, subtitle, messages, notes };
    }
}
exports.DiscordClient = DiscordClient;
