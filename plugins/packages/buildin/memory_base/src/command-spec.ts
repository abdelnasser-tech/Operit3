/** Preserves the original root command name while making the plugin parser explicit. */
export type CommandFamily = "memory";

/** Documents the memory root without inventing an alternate command name. */
export const MEMORY_USAGE = [
  "operit2 memory <shared>",
];
/** Documents shared library management and its owner-scoped subtrees. */
export const SHARED_MEMORY_USAGE = [
  "operit2 memory shared <list|create|rename|delete>",
  "operit2 memory shared <shared-id> user <show|write|path>",
  "operit2 memory shared <shared-id> item <list|search|show|create|update|delete|move>",
  "operit2 memory shared <shared-id> graph [offset]",
  "operit2 memory shared <shared-id> link <create|update|delete>",
  "operit2 memory shared <shared-id> settings <show|write>",
  "operit2 memory shared <shared-id> search-config <show|write>",
  "operit2 memory shared <shared-id> export",
  "operit2 memory shared <shared-id> import <SKIP|UPDATE|CREATE_NEW> <json-content|file-path>",
];
/** Documents USER.md operations with the original content argument semantics. */
export const USER_USAGE = [
  "operit2 memory <owner> user show", "operit2 memory <owner> user write <content>", "operit2 memory <owner> user path",
];
/** Documents string item IDs, title lookup, CSV movement, and complete records with quoted JSON identities. */
export const ITEM_USAGE = [
  "operit2 memory <owner> item list [offset]", "operit2 memory <owner> item search <query>", "operit2 memory <owner> item show <title>",
  "operit2 memory <owner> item create <title> <content> [folder] [tags-csv]", "operit2 memory <owner> item create --record <memory-json>",
  "operit2 memory <owner> item update <title> <field> <value>", "operit2 memory <owner> item update <title> --patch <changes-json>", "operit2 memory <owner> item update <title> --record <memory-json>",
  "operit2 memory <owner> item delete <id>", "operit2 memory <owner> item move <ids-csv> <folder>",
];
/** Documents string-addressed relationship mutations without routing to the memory tool. */
export const LINK_USAGE = [
  "operit2 memory <owner> link create <source-title> <target-title> <type> <weight> <description>",
  "operit2 memory <owner> link update <link-id> <field> <value>", "operit2 memory <owner> link update <link-id> --patch <changes-json>",
  "operit2 memory <owner> link delete <link-id>",
];
