import type { Card, Group, Store, Tag } from "../src/model";
import type {
  CharacterRecord, GroupRecord, StoreRecord, TagRecord,
  DomainInput, DomainOutput,
} from "../src/api";
import type { CharacterRepository } from "../src/canonical";

type Equal<A, B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
type Assert<T extends true> = T;

/** Prevents repository-only dispatch from accepting runtime-owned conversation configuration. */
export type RepositoryConfigurationBoundary = Assert<Equal<
  Extract<Parameters<typeof import("../src/operations").executeDomain>[0], "chat.configuration.resolve">,
  never
>>;

/** Keeps the Files write declaration identical to the executor payload, including its diff envelope. */
export type FileWriteResultContract = Assert<Equal<
  Awaited<ReturnType<typeof Tools.Files.write>>,
  import("../../../../types/v201/tool-types").ToolResultMap["write_file"]
>>;

/** Preserves complete plugin domain records across its editor and public API models. */
export type PluginRecordContracts = [
  Assert<Equal<Card, CharacterRecord>>, Assert<Equal<Group, GroupRecord>>, Assert<Equal<Tag, TagRecord>>,
  Assert<Equal<Store, StoreRecord>>,
];

/** Checks provider signatures against the actual generic ToolPkg SDK rather than a dedicated host. */
export function verifyRegistryTypes(
  registry: ToolPkg.Registry,
  command: ToolPkg.CoreCommandHandler,
  api: (event: ToolPkg.PublicApiEvent<DomainInput<"character.create">>) => Promise<DomainOutput<"character.create">>,
): void {
  registry.registerCoreCommand({ id: "test-contract", name: "test-contract", title: "Contract", description: "Type-only provider contract", usage: "test-contract", function: command });
  registry.registerApi<DomainInput<"character.create">, DomainOutput<"character.create">>({ name: "character.create", function: api });
}

/** Pins current file-repository and published API identifier types without requiring legacy numeric compatibility. Memory record and link identifiers live in Memory Base now; this package pins only the forwarded domain payload shapes. */
export type FileRepositoryIdentifierContracts = [
  Assert<Equal<DomainInput<"memory.move">["ids"], string[]>>,
  Assert<Equal<DomainInput<"memory.link.update">["linkId"], string>>,
];

/** The list API exposes viewport geometry and optional natural row sizing; content invalidation belongs to the engine. */
export type LazyItemOptionContract = Assert<Equal<
  keyof import("../../../../types/v201/compose-dsl").ComposeLazyItemOptions,
  "key" | "itemCount" | "itemExtent" | "initialItemCount" | "variableExtent"
>>;

/** Natural row sizing remains optional so fixed-extent lists retain their existing contract. */
export type LazyItemVariableExtentContract = Assert<Equal<
  Pick<import("../../../../types/v201/compose-dsl").ComposeLazyItemOptions, "variableExtent">,
  { variableExtent?: boolean }
>>;
