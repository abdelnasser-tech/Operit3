import type { DomainInput, DomainOperation, DomainOutput, MemoryRecord } from "./api";
import { jsonValue, parseDomainPayload, parseJsonObject, parseMemoryIdentifier, record } from "./domain";
import { parseImportSource, readImportSource } from "./import-source";
import { dispatchDomain } from "./service-runtime";
import { ITEM_USAGE, LINK_USAGE, MEMORY_USAGE, SHARED_MEMORY_USAGE, USER_USAGE } from "./command-spec";
import type { CommandFamily } from "./command-spec";

/** Describes a fully parsed invocation that has not performed a business operation yet. */
export interface DomainInvocation {
  kind: "domain";
  operation: DomainOperation;
  payload: DomainInput<DomainOperation>;
  execute: () => Promise<ToolPkg.CoreCommandResult>;
}
/** Describes an invocation whose file argument is read only when the command executes. */
export interface DeferredInvocation {
  kind: "deferred";
  execute: () => Promise<ToolPkg.CoreCommandResult>;
}
/** Describes explicit help output without touching stored domain data. */
export interface UsageInvocation { kind: "usage"; usage: readonly string[] }
export type CommandInvocation = DomainInvocation | DeferredInvocation | UsageInvocation;

/** Produces host text and structured JSON from the same successful domain result. */
function result(stdout: string, json: unknown): ToolPkg.CoreCommandResult { return { stdout, json: jsonValue(json) }; }
/** Appends the original command-line newline convention. */
function lines(values: readonly string[]): string { return `${values.join("\n")}\n`; }
/** Constructs a typed service invocation; commands never invoke other commands. */
function invocation<K extends DomainOperation>(operation: K, payload: DomainInput<K>, render: (value: DomainOutput<K>) => ToolPkg.CoreCommandResult): DomainInvocation {
  const checked = parseDomainPayload(operation, payload);
  return {
    kind: "domain", operation, payload: checked,
    /** Executes the shared business service once after all arguments have been validated. */
    async execute(): Promise<ToolPkg.CoreCommandResult> { return render(await dispatchDomain(operation, checked)); },
  };
}
/** Recognizes only declared help grammar and does not guess from content strings. */
function wantsHelp(args: readonly string[]): boolean {
  return args.length === 0 || (args.length === 1 && new Set(["help", "--help", "-h"]).has(args[0]));
}
/** Rejects both missing arguments and trailing parameters rather than ignoring user input. */
function arity(args: readonly string[], min: number, max: number, usage: string): void {
  if (args.length < min || args.length > max) throw new Error(`usage: ${usage}`);
}
/** Preserves the old CSV deduplication semantics for memory identifier lists. */
function csv(raw: string): string[] {
  const values = new Set<string>();
  for (const part of raw.split(",")) { const value = part.trim(); if (value !== "") values.add(value); }
  return [...values];
}
/** Converts a legacy optional identifier value into its declared nullable representation. */
function optionalIdentifier(raw: string): string | null { const value = raw.trim(); return value === "" ? null : value; }
/** Parses exact boolean values without JavaScript truthiness conversion. */
function bool(raw: string, field: string): boolean {
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new Error(`invalid bool for ${field}: ${raw}; expected true | false`);
}
/** Parses safe integer timestamps and counters without truncating numeric strings. */
function integer(raw: string, field: string): number {
  if (!/^[+-]?\d+$/.test(raw)) throw new Error(`${field} must be an integer: ${raw}`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) throw new Error(`${field} must be a safe integer: ${raw}`);
  return value;
}
/** Parses finite numeric fields without accepting blank strings. */
function number(raw: string, field: string): number {
  if (raw.trim() === "") throw new Error(`${field} must be a finite number`);
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`${field} must be a finite number: ${raw}`);
  return value;
}
/** Parses a structured field's explicit JSON spelling with the original error included. */
function json(raw: string, field: string): unknown {
  try { return JSON.parse(raw); }
  catch (error) { throw new Error(`${field}: invalid JSON: ${error instanceof Error ? error.message : String(error)}`); }
}
/** Formats null-valued stored fields as the original human-readable dash. */
function displayOptional(value: string | null): string { return value === null ? "-" : value; }

/** Formats the original memory tag-name summary. */
function memoryTags(item: MemoryRecord): string {
  /** Selects each stored tag name without changing the record. */
  return item.tags.map(tag => tag.name).join(", ");
}
/** Formats one legacy memory listing row. */
function memoryRow(item: MemoryRecord): string { return `- ${item.id} | ${item.title} | folder: ${displayOptional(item.folderPath)} | tags: ${memoryTags(item)}`; }
/** Formats the original detailed memory record output. */
function memoryText(item: MemoryRecord): string {
  return lines([`Memory item ${item.id}`, `UUID: ${item.uuid}`, `Title: ${item.title}`, `Content: ${item.content}`, `Content type: ${item.contentType}`, `Source: ${item.source}`, `Credibility: ${item.credibility}`, `Importance: ${item.importance}`, `Folder: ${displayOptional(item.folderPath)}`, `Created at: ${item.createdAt}`, `Updated at: ${item.updatedAt}`, `Last accessed at: ${item.lastAccessedAt}`, `Tags: ${memoryTags(item)}`]);
}
/** Decodes a memory field using its declared record type. */
function memoryField(field: string, raw: string): Record<string, unknown> {
  switch (field) {
    case "uuid": case "title": case "content": case "contentType": case "source": case "folderPath": return { [field]: raw };
    case "documentPath": case "chunkIndexFilePath": return { [field]: optionalIdentifier(raw) };
    case "credibility": case "importance": return { [field]: number(raw, field) };
    case "isDocumentNode": return { [field]: bool(raw, field) };
    case "createdAt": case "updatedAt": case "lastAccessedAt": return { [field]: integer(raw, field) };
    case "tags": return { tags: csv(raw) };
    case "properties": return { properties: json(raw, field) };
    default: throw new Error(`unsupported memory field: ${field}`);
  }
}
/** Converts the complete serde memory format into the named-tag mutation input format. */
function memoryRecord(raw: string): Record<string, unknown> {
  const complete = parseJsonObject(raw, "memory record");
  if (Object.prototype.hasOwnProperty.call(complete, "tags")) {
    if (!Array.isArray(complete.tags)) throw new Error("memory record.tags must be an array of stored tag records");
    /** Validates each complete stored tag record before converting it to the mutation tag name. */
    complete.tags = complete.tags.map((value, index) => {
      const tag = record(value, `memory record.tags[${index}]`);
      if (Object.keys(tag).length !== 2 || typeof tag.name !== "string") throw new Error(`memory record.tags[${index}] must have id and name`);
      parseMemoryIdentifier(tag.id, `memory record.tags[${index}].id`, false);
      return tag.name;
    });
  }
  return complete;
}
/** Parses the complete owner-scoped memory item subtree. */
function parseMemoryItems(ownerKey: string, args: readonly string[]): CommandInvocation {
  if (wantsHelp(args)) return { kind: "usage", usage: ITEM_USAGE };
  switch (args[0]) {
    case "list": {
      arity(args, 1, 2, ITEM_USAGE[0]);
      /** Preserves the original owner-plus-items list envelope. */
      return invocation("memory.list", { ownerKey, offset: args.length === 2 ? integer(args[1], "offset") : 0 }, value => result(lines([`Memory items: ${value.items.length}/${value.total}`, ...value.items.map(memoryRow)]), value));
    }
    case "search": {
      arity(args, 2, 2, ITEM_USAGE[1]);
      /** Preserves the original search query and owner envelope. */
      return invocation("memory.search", { ownerKey, query: args[1] }, value => result(lines([`Memory search results: ${value.items.length}`, `Query: ${value.query}`, ...value.items.map(memoryRow)]), value));
    }
    case "show": {
      arity(args, 2, 2, ITEM_USAGE[2]);
      /** Preserves title lookup and the original owner-plus-item envelope. */
      return invocation("memory.get", { ownerKey, title: args[1] }, value => result(memoryText(value.item), value));
    }
    case "create": {
      let values: DomainInput<"memory.create">["values"];
      if (args[1] === "--record") {
        arity(args, 3, 3, ITEM_USAGE[4]);
        values = parseDomainPayload("memory.create", { ownerKey, values: memoryRecord(args[2]) }).values;
      } else {
        arity(args, 3, 5, ITEM_USAGE[3]);
        values = { title: args[1], content: args[2], contentType: "text", source: "cli" };
        if (args.length >= 4) values.folderPath = args[3];
        if (args.length === 5) values.tags = csv(args[4]);
      }
      /** Preserves the original owner, created item, and status envelope. */
      return invocation("memory.create", { ownerKey, values }, value => result(lines([`Created memory item ${value.item.id}`, `Title: ${value.item.title}`]), value));
    }
    case "update": {
      arity(args, 4, 4, ITEM_USAGE[5]);
      const fields = args[2] === "--patch" ? parseJsonObject(args[3], "memory changes") : args[2] === "--record" ? memoryRecord(args[3]) : memoryField(args[2], args[3]);
      const { id: expectedId, ...mutable } = fields;
      const input: Record<string, unknown> = { ownerKey, originalTitle: args[1], changes: mutable };
      if (Object.prototype.hasOwnProperty.call(fields, "id")) {
        if (args[2] !== "--record") throw new Error("memory patch cannot change the immutable id");
        input.expectedId = expectedId;
      }
      const payload = parseDomainPayload("memory.update", input);
      /** Returns the updated canonical record instead of a refreshed UI graph. */
      return invocation("memory.update", payload, value => result(memoryText(value.item), value));
    }
    case "delete": {
      arity(args, 2, 2, ITEM_USAGE[8]);
      /** Deletes by the exact plugin-owned string identity without converting it to a number. */
      return invocation("memory.delete", { ownerKey, id: parseMemoryIdentifier(args[1], "memory id") }, value => result(lines([`Deleted memory item ${value.id}: ${value.deleted}`]), value));
    }
    case "move": {
      arity(args, 3, 3, ITEM_USAGE[9]);
      const ids: string[] = [];
      for (const part of args[1].split(",")) ids.push(parseMemoryIdentifier(part.trim(), "memory id"));
      /** Preserves the original moved count, CSV ID list, and folder key. */
      return invocation("memory.move", { ownerKey, ids, folderPath: args[2] }, value => result(lines([`Moved memory items: ${value.moved}`, `Folder: ${value.folder}`]), value));
    }
    default: throw new Error(`unknown memory item action: ${args[0]}; use memory <owner> item help`);
  }
}
/** Parses the owner's USER.md subtree without interpreting content as commands. */
function parseUser(ownerKey: string, args: readonly string[]): CommandInvocation {
  if (wantsHelp(args)) return { kind: "usage", usage: USER_USAGE };
  switch (args[0]) {
    case "show": {
      arity(args, 1, 1, USER_USAGE[0]);
      /** Prints the original markdown without appending a newline. */
      return invocation("memory.user.read", { ownerKey }, value => result(value.content, value));
    }
    case "write": {
      arity(args, 2, 2, USER_USAGE[1]);
      /** Returns the repository's write status and UTF-8 content length. */
      return invocation("memory.user.write", { ownerKey, content: args[1] }, value => result(lines([`Updated ${ownerKey}/USER.md`]), value));
    }
    case "path": {
      arity(args, 1, 1, USER_USAGE[2]);
      /** Returns the path supplied by the cross-platform host repository. */
      return invocation("memory.user.path", { ownerKey }, value => result(lines([`USER.md path: ${value.path}`]), value));
    }
    default: throw new Error(`unknown memory user action: ${args[0]}; use memory <owner> user help`);
  }
}
/** Parses owner-scoped relationships as domain mutations, never memory tool calls. */
function parseLinks(ownerKey: string, args: readonly string[]): CommandInvocation {
  if (wantsHelp(args)) return { kind: "usage", usage: LINK_USAGE };
  switch (args[0]) {
    case "create": {
      arity(args, 6, 6, LINK_USAGE[0]);
      /** Returns the link created by the owner's repository. */
      return invocation("memory.link.create", { ownerKey, sourceTitle: args[1], targetTitle: args[2], linkType: args[3], weight: number(args[4], "weight"), description: args[5] }, value => result(lines([`Created memory link ${value.link.id}`]), value));
    }
    case "update": {
      arity(args, 4, 4, LINK_USAGE[1]);
      const linkId = parseMemoryIdentifier(args[1], "link id");
      let patch: Record<string, unknown>;
      if (args[2] === "--patch") patch = parseJsonObject(args[3], "link changes");
      else if (args[2] === "weight") patch = { weight: number(args[3], "weight") };
      else if (args[2] === "linkType" || args[2] === "description") patch = { [args[2]]: args[3] };
      else throw new Error(`unsupported link field: ${args[2]}`);
      const payload = parseDomainPayload("memory.link.update", { ownerKey, linkId, changes: patch });
      /** Returns the canonical updated link. */
      return invocation("memory.link.update", payload, value => result(lines([`Updated memory link ${value.link.id}`]), value));
    }
    case "delete": {
      arity(args, 2, 2, LINK_USAGE[3]);
      /** Returns the repository's relationship deletion status. */
      return invocation("memory.link.delete", { ownerKey, linkId: parseMemoryIdentifier(args[1], "link id") }, value => result(lines([`Deleted memory link ${value.linkId}: ${value.deleted}`]), value));
    }
    default: throw new Error(`unknown memory link action: ${args[0]}; use memory <owner> link help`);
  }
}
/** Builds one validated memory import invocation once its document is available. */
function memoryImportInvocation(ownerKey: string, strategy: string, content: string): DomainInvocation {
  const payload = parseDomainPayload("memory.import", { ownerKey, strategy, content });
  /** Returns the repository's real memory and link import counts. */
  return invocation("memory.import", payload, value => result(lines([`Imported memory backup for ${ownerKey}`]), value));
}
/** Parses an owner subtree after namespace and identifier validation. */
function parseOwner(ownerKey: string, args: readonly string[], usage: readonly string[]): CommandInvocation {
  parseDomainPayload("memory.graph", { ownerKey });
  if (wantsHelp(args)) return { kind: "usage", usage };
  switch (args[0]) {
    case "user": return parseUser(ownerKey, args.slice(1));
    case "item": return parseMemoryItems(ownerKey, args.slice(1));
    case "link": return parseLinks(ownerKey, args.slice(1));
    case "graph": {
      arity(args, 1, 2, "operit2 memory <owner> graph [offset]");
      /** Preserves the owner-plus-graph envelope used by the original CLI. */
      return invocation("memory.graph", { ownerKey, offset: args.length === 2 ? integer(args[1], "offset") : 0 }, value => result(lines([`Memory graph for ${ownerKey}`, `Nodes: ${value.graph.nodes.length}/${value.total}`, `Edges: ${value.graph.edges.length}`]), value));
    }
    case "export": {
      arity(args, 1, 1, "operit2 memory <owner> export");
      /** Prints the repository's real backup JSON. */
      return invocation("memory.export", { ownerKey }, value => result(value.content, value));
    }
    case "import": {
      arity(args, 3, 3, "operit2 memory <owner> import <SKIP|UPDATE|CREATE_NEW> <json-content|file-path>");
      const source = parseImportSource(args[2]), strategy = args[1];
      if (source.kind === "inline") return memoryImportInvocation(ownerKey, strategy, source.content);
      /** Rejects an invalid strategy before reading a potentially large file. */
      if (strategy !== "SKIP" && strategy !== "UPDATE" && strategy !== "CREATE_NEW") throw new Error("memory.import.strategy must be SKIP | UPDATE | CREATE_NEW");
      /** Reads the path only after argument validation and before domain dispatch. */
      return {
        kind: "deferred",
        async execute(): Promise<ToolPkg.CoreCommandResult> {
          return memoryImportInvocation(ownerKey, strategy, await readImportSource(source)).execute();
        },
      };
    }
    case "settings": {
      const help = ["operit2 memory <owner> settings show", "operit2 memory <owner> settings write <settings-json>"];
      const sub = args.slice(1);
      if (wantsHelp(sub)) return { kind: "usage", usage: help };
      if (sub[0] === "show") {
        arity(sub, 1, 1, help[0]);
        /** Returns the owner's actual memory settings. */
        return invocation("memory.settings.read", { ownerKey }, value => result(lines([JSON.stringify(value, null, 2)]), value));
      }
      if (sub[0] === "write") {
        arity(sub, 2, 2, help[1]);
        const payload = parseDomainPayload("memory.settings.write", { ownerKey, settings: parseJsonObject(sub[1], "memory settings") });
        /** Returns the settings saved by the owner-scoped manager. */
        return invocation("memory.settings.write", payload, value => result(lines([`Updated memory settings for ${ownerKey}`]), value));
      }
      throw new Error(`unknown memory settings action: ${sub[0]}`);
    }
    case "search-config": {
      const help = ["operit2 memory <owner> search-config show", "operit2 memory <owner> search-config write <config-json>"];
      const sub = args.slice(1);
      if (wantsHelp(sub)) return { kind: "usage", usage: help };
      if (sub[0] === "show") {
        arity(sub, 1, 1, help[0]);
        /** Returns the owner's actual search configuration. */
        return invocation("memory.searchConfig.read", { ownerKey }, value => result(lines([JSON.stringify(value, null, 2)]), value));
      }
      if (sub[0] === "write") {
        arity(sub, 2, 2, help[1]);
        const payload = parseDomainPayload("memory.searchConfig.write", { ownerKey, config: parseJsonObject(sub[1], "memory search config") });
        /** Returns the search configuration saved by the repository. */
        return invocation("memory.searchConfig.write", payload, value => result(lines([`Updated memory search config for ${ownerKey}`]), value));
      }
      throw new Error(`unknown memory search-config action: ${sub[0]}`);
    }
    default: throw new Error(`unknown memory owner action: ${args[0]}; use memory <owner> help`);
  }
}
/** Parses the shared namespace's library management commands before owner-scoped operations. */
function parseShared(args: readonly string[]): CommandInvocation {
  if (wantsHelp(args)) return { kind: "usage", usage: SHARED_MEMORY_USAGE };
  switch (args[0]) {
    case "list": {
      arity(args, 1, 1, "operit2 memory shared list");
      /** Preserves full shared store records and their original summary format. */
      return invocation("memory.shared.list", {}, stores => result(lines([`Shared memory stores: ${stores.length}`, ...stores.map(
        /** Formats one canonical shared store. */
        store => `- ${store.id} | ${store.name} | created: ${store.createdAt} | updated: ${store.updatedAt}`,
      )]), stores));
    }
    case "create": {
      arity(args, 2, 2, "operit2 memory shared create <name>");
      /** Returns the shared store created by the manager. */
      return invocation("memory.shared.create", { name: args[1] }, store => result(lines([`Created shared memory store ${store.id}`, `Name: ${store.name}`]), store));
    }
    case "rename": {
      arity(args, 3, 3, "operit2 memory shared rename <shared-id> <name>");
      /** Returns the actual renamed shared store. */
      return invocation("memory.shared.rename", { id: args[1], name: args[2] }, store => result(lines([`Renamed shared memory store ${store.id}`, `Name: ${store.name}`]), store));
    }
    case "delete": {
      arity(args, 2, 2, "operit2 memory shared delete <shared-id>");
      /** Preserves the deletion status. Character mounts are detached best-effort by the domain operation. */
      return invocation("memory.shared.delete", { id: args[1] }, value => result(lines([`Deleted shared memory store ${value.sharedId}: ${value.deleted}`]), value));
    }
    default: return parseOwner(`shared:${args[0]}`, args.slice(1), SHARED_MEMORY_USAGE);
  }
}
/** Parses the complete original memory tree and typed owner-scoped extensions. */
export function parseMemoryCommand(args: readonly string[]): CommandInvocation {
  if (wantsHelp(args)) return { kind: "usage", usage: MEMORY_USAGE };
  switch (args[0]) {
    case "shared": return parseShared(args.slice(1));
    default: throw new Error(`unknown memory namespace: ${args[0]}; use memory help`);
  }
}
/** Reports a failed operation explicitly in both human-readable and JSON command modes. */
function failure(family: CommandFamily, code: string, error: unknown): ToolPkg.CoreCommandResult {
  const message = error instanceof Error ? error.message : String(error);
  return { stderr: `${message}\n`, json: { ok: false, command: family, error: { code, message } } };
}
/** Validates the host event, parses all arguments, and invokes one shared domain operation. */
async function execute(family: CommandFamily, parse: (args: readonly string[]) => CommandInvocation, event: ToolPkg.CoreCommandHookEvent): Promise<ToolPkg.CoreCommandResult> {
  let parsed: CommandInvocation;
  try {
    if (event.eventPayload.commandName !== family) throw new Error(`command event ${event.eventPayload.commandName} does not match ${family}`);
    if (!Array.isArray(event.eventPayload.args)) throw new Error("command args must be a string array");
    for (const value of event.eventPayload.args) if (typeof value !== "string") throw new Error("command args must contain only strings");
    parsed = parse(event.eventPayload.args);
  } catch (error) { return failure(family, "invalid_arguments", error); }
  if (parsed.kind === "usage") return result(lines(parsed.usage), { usage: parsed.usage });
  try { return await parsed.execute(); }
  catch (error) { return failure(family, "domain_operation_failed", error); }
}
/** Executes the plugin-owned memory root. */
export async function onMemoryCommand(event: ToolPkg.CoreCommandHookEvent): Promise<ToolPkg.CoreCommandResult> { return execute("memory", parseMemoryCommand, event); }
/** Registers the memory command root, transferred out of the host's built-in dispatcher. */
export function registerDomainCommands(): void {
  ToolPkg.registerCoreCommand({ id: "memory", name: "memory", title: { zh: "Memory", en: "Memory" }, description: { zh: "Manage shared memory, USER.md, items, links, graphs, and settings.", en: "Manage shared memory, USER.md, items, links, graphs, and settings." }, usage: "/memory help", function: onMemoryCommand });
}
