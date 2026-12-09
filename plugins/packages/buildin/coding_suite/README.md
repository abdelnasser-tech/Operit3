# Coding Suite

Enable `com.operit.coding_suite` in plugin management to use the coding environment.
It is installed as a built-in plugin but disabled by default so ordinary character
conversations keep their existing configuration. Activation applies to the current
plugin installation scope, not just one conversation.

Coding Suite runs alongside `com.operit.character_cards`: it no longer
suspends character cards, so character cards, character memory, and plugins
that depend on them (such as Chat Export and World Book) stay usable while
Coding Suite is enabled. Both Coding Suite and character cards add
instructions to the same system prompt, so their instructions can overlap.
Disabling Coding Suite does not change any other plugin's enabled state.

Open **Coding Suite** in the toolbox or plugin sidebar to edit its plain prompt,
enable/disable background memory, inspect failures, or retry failed summaries.
The prompt is independent of character-card fields.

The editable default prompt introduces the Operit agent and guides it to inspect
existing code, solve the task's root cause, and preserve user edits. Implementation
and verification share the user's requested scope: choose the smallest check that
directly establishes the required behavior, use existing relevant tests, and stop
when those checks pass. A failed scratch test is diagnosed before changing product
behavior. Hypothetical scenarios do not justify new compatibility promises, larger
test suites, repeated demonstrations, or additional execution environments.
It can be cleared. Package usage is described by the host system prompt;
platform and path guidance belongs to the terminal package's advice.
Workspace instructions and the optional timeline locator
are separate dynamic sections. Coding context is prepended to the existing system
prompt during composition, in the same leading position as character instructions;
it never adds another SYSTEM turn. When all coding context is empty, the host
system prompt is unchanged. Saved custom text is preserved.

For each chat request and independent token estimate, the plugin reads the current
workspace root `AGENTS.md` through VFS and includes its current content. A missing
file contributes no project instructions. Read failures are reported through the
prompt hook error mechanism; an inaccessible file is not treated as missing.
Nested directory instructions remain the coding agent's responsibility when it
works in those directories. The plugin reads the exact `AGENTS.md` filename.
Send and estimate requests share this composition hook. A separate send-only hook
records the memory destination and appends the current UTC time to the model's
input for the message as supplementary information.

## Project timeline

The sole human-readable memory file is `.operit/coding-memory.md`, relative to the
bound workspace. Conversations in the same workspace share it. An unbound
conversation uses the host's actual persistent conversation output directory,
including inherited parent/branch output bindings. A workspace switch changes
the destination for subsequent replies; already queued jobs keep their original
destination.

When the memory file exists and memory is enabled, the main prompt contains its
locator and instructions to search it when past context is relevant. A missing
file contributes no timeline section. Its contents are never automatically recalled or loaded
into the foreground request. The agent can search it with `rg` or file grep tools.

After an assistant reply is persisted, the plugin enqueues its exact timestamp and
selected revision. It extracts the current exchange from at most 12 recent
messages and 24,000 characters, without calling a model on the persistence path.
The Host's one-minute clock processes one queued job at a time using the configured
`MEMORY` functional model with token accounting enabled. The summary records
decisions, changed paths, actual checks, outcomes and remaining work in the user's
language. This is separate from conversation context compaction.

Entries contain the source timestamp, conversation ID and revision. Each write
appends; existing content is never rewritten or compacted. A completed entry's
receipt in that same file prevents duplicate appends after interrupted queue
checkpointing. Generated summaries are saved before file append, so retrying a
failed append reuses the paid result. A failed job remains visible in settings and
waits for explicit retry. Pending jobs and settings survive a restart; no separate
vector database or recall index is created. The queue is plugin-owned operational
state, not an additional memory corpus.

The writer serializes within the executing Core. Concurrent offline writers on
different devices are governed by the project's existing file sync behavior;
this plugin does not provide distributed append transactions.
