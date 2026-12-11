# Memory Base

One shared memory library for every chat, independent of characters.

The package owns memory in one ToolPkg (`com.operit.memory_base`). It loads,
stores, and serves memory whether the Characters package
(`com.operit.character_cards`) is enabled or not. Turning Characters off
removes character cards, groups, and chat bindings, but Memory stays: the
sidebar entry, the memory screens, the memory service, the memory jobs, and
recall all live here.

## The shared library

There is exactly one memory library for every chat. Its owner key is
`shared:global` and its store id is `global`, named `Memory`. Characters do
not own memories: when Characters is on, each character reads and writes the
same shared library (plus any extra shared libraries it mounts). Creating or
deleting a character never creates or deletes memory.

Memory records live in the package space directory
(`runtime/plugin_data/space/com.operit.memory_base`): `memory.sqlite` for
records, `stores.preferences.json` for the shared libraries,
`meta.preferences.json` for global preferences and recall settings, and
`owners/<encoded>/USER.md` for the per-owner user document. No other package
writes these files.

## First installation and migration from Characters

First install writes a metadata marker (`state` in `meta.preferences.json`)
with the global preferences and default recall settings, then creates the
global store and owner. Reopening an installed package writes nothing.

Upgrading from a build where memory lived in Characters runs a one-time,
idempotent migration at first open
(`src/storage/migrate-space.ts`): it copies `memory.sqlite`,
`stores.preferences.json`, `meta.preferences.json`, and the `owners/`
directory from the `com.operit.character_cards` space directory into this
package's space directory, then merges per-character owners into the shared
global library. It skips when there is nothing to migrate (fresh install) or
when the target already exists (already migrated), verifies every copied file,
never deletes the source files, and fails loudly instead of silently losing
records. The old character_cards files remain as a stale backup and must not
be written again.

## Characters-on behavior

When Characters is on, this package connects to it through a participant
source (`src/participant-source.ts`) that calls only the public character_cards
API over `ToolPkg.callDependency`. Character participants resolve to their
mounts; model-only chats and unresolvable participants degrade to the shared
global library instead of failing. Memory jobs, recall, and the memory tools
all work in both modes. character_cards keeps its own storage for cards,
groups, tags, and chat bindings, and forwards its `memory.*` operations here.

## Tools, commands, and APIs

The `memory` runtime subpackage exposes 12 tools: `query_memory`,
`get_memory_owner_key`, `create_memory`, `get_memory_by_title`,
`update_memory`, `delete_memory`, `move_memory`, `query_memory_links`,
`create_memory_link`, `update_memory_link`, `delete_memory_link`, and
`update_user_preferences`. The Core command is `operit2 memory`, with
`shared` list/create/rename/delete and the `user`, `item`, `link`, `graph`,
`export`, `import`, `settings`, and `search-config` subtrees. Typed public
APIs are declared in `src/api.ts` and registered in `src/public-api.ts`;
`memory.query` is the recall entry other packages call.

## Layout

- `src/model.ts`, `src/validation.ts`, `src/canonical.ts`, memory-only
  model, validators, and the repository interfaces.
- `src/storage/`, the transaction layer (`database.ts`), the memory
  database (`memory.ts`, `memory-repository.ts`), the first-install marker
  (`initialization.ts`), the one-time space migration (`migrate-space.ts`),
  and the global-library migration (`migrate-global-memory.ts`).
- `src/memory-jobs/`, automatic extraction, rebuilds, and the interval.
- `src/memory-recall.ts`, the prompt-input hook that injects relevant
  memories, including for model-only chats.
- `src/runtime-tools/`, the 12 memory tools and their typed IPC contract.
- `src/ui/`, the memory screens: library, attachment, status, and the
  chat-input memory menu.
- `src/commands.ts`, `src/public-api.ts`, `src/host.ts`, `src/main.ts`,
  registration: commands, APIs, routes, sidebar entry, IPC channels, and
  the service lifecycle.

## Tests

Run `node --test tests/*.test.mjs` from this package. The suite covers the
memory tools, recall (including model-only chats), memory jobs, the public
query API, the database, persistence, and initialization. The vector search
tests need the USearch WASM module, built by `node scripts/build-wasm.mjs`
(the repository Python environment and Emscripten); without it those tests
fail to load the module, which is an environment limit, not a product
failure. Run `node scripts/check.mjs` for the strict TypeScript, architecture,
and routing checks.
