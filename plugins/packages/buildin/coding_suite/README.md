# Coding Suite

New installations start with `com.operit.coding_suite` and character cards both
enabled. Existing installations retain their package settings, including an
explicit disable of either package. A successful full Operit1 snapshot import
enables character cards and leaves the Coding Suite state untouched; importing
only model configuration does not change the environment. Activation applies to the
current plugin installation scope, not just one conversation.

Coding Suite runs alongside `com.operit.character_cards`: it no longer
suspends character cards, so character cards, character memory, and plugins
that depend on them (such as Chat Export and World Book) stay usable while
Coding Suite is enabled. Both Coding Suite and character cards add
instructions to the same system prompt, so their instructions can overlap.
Disabling Coding Suite does not change any other plugin's enabled state.

Open **Coding Suite** in the toolbox or plugin sidebar to edit its settings,
inspect failures, or retry failed summaries. Settings cover the prompt and its
position before or after the composed system prompt, per-project prompt
overrides by exact workspace path, current-time injection, project
instructions file path and character cap, verification command, timeout and
failed-verification limit, diff review, file scope allowlist and denylist,
and project memory path, auto-load, retention, summary length, extraction
window, and history limit. Defaults preserve the original behavior. Reset
restores defaults while keeping chat bindings and queued summaries. The
prompt is independent of character-card fields. Verification and file scope
settings are instructions to the model, not a sandbox; tool permissions
remain the enforcement layer.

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
prompt during composition by default, in the same leading position as character
instructions, or appended when the position setting says so; it never adds
another SYSTEM turn. When all coding context is empty, the host
system prompt is unchanged. Saved custom text is preserved.

For each chat request and independent token estimate, the plugin reads the
configured project instructions file, workspace root `AGENTS.md` by default,
through VFS and includes its current content, truncated at the configured
character cap when one is set. A missing file contributes no project
instructions. Read failures are reported through the prompt hook error
mechanism; an inaccessible file is not treated as missing. Nested directory
instructions remain the coding agent's responsibility when it works in those
directories. Send and estimate requests share this composition hook. A
separate send-only hook records the memory destination and, unless disabled
in settings, appends the current UTC time to the model's input for the
message as supplementary information.

The Coding Suite settings screen views and edits that same file per
workspace: known workspaces from chat bindings and prompt overrides, or a
typed workspace path, with the source path, character count, and a clear
truncation warning when the configured cap injects only part of the file.
Saving is conflict-checked against the revision loaded, so a file changed
on disk in between is reported instead of silently overwritten, with reload
and force overwrite as the explicit choices. A missing file can be created
from a template. Dependent packages use the same path through the published
`project.instructions` dependency action with list, read, and save.

## Project timeline

The sole human-readable memory file is `.operit/coding-memory.md` by default,
configurable to another relative path inside the bound workspace. Conversations in the same workspace share it. An unbound
conversation uses the host's actual persistent conversation output directory,
including inherited parent/branch output bindings. A workspace switch changes
the destination for subsequent replies; already queued jobs keep their original
destination.

When the memory file exists and memory is enabled, the main prompt contains its
locator and instructions to search it when past context is relevant. A missing
file contributes no timeline section. Its contents are not automatically loaded
unless auto-load is enabled in settings, in which case the most recent entries
up to the configured character cap are included. The agent can search it with
`rg` or file grep tools either way.

After an assistant reply is persisted, the plugin enqueues its exact timestamp and
selected revision. It extracts the current exchange from at most 12 recent
messages and 24,000 characters by default, both configurable in settings,
without calling a model on the persistence path.
The Host's one-minute clock processes one queued job at a time using the configured
`MEMORY` functional model with token accounting enabled. The summary records
decisions, changed paths, actual checks, outcomes and remaining work in the user's
language. This is separate from conversation context compaction.

Entries contain the source timestamp, conversation ID and revision. Each write
appends. Existing content is only rewritten when a retention limit is set in
settings, in which case oldest entries are pruned after append and the newest
entry is always kept. A completed entry's
receipt in that same file prevents duplicate appends after interrupted queue
checkpointing. Generated summaries are saved before file append, so retrying a
failed append reuses the paid result. A failed job remains visible in settings and
waits for explicit retry. Pending jobs and settings survive a restart; no separate
vector database or recall index is created. The queue is plugin-owned operational
state, not an additional memory corpus.

The writer serializes within the executing Core. Concurrent offline writers on
different devices are governed by the project's existing file sync behavior;
this plugin does not provide distributed append transactions.

## Workspace code index (repo map)

On by default, matching AndroidHarness. When a chat has a workspace bound,
Coding Suite injects a compact project symbol map, files with their class,
function, and type declarations, into the system prompt so the agent
understands codebase structure without extra searches. Symbols are
regex-extracted declarations across Kotlin, Java, Python, JavaScript,
TypeScript, shell, Rust, Dart, Go, C family, Ruby, PHP, Swift, and Lua.
There is no AST and no language server, and the injected section says so.

The index is stored per workspace in Coding Suite data, keyed by relative
path with file size and modification time. It refreshes incrementally on
every prompt compose, so only changed files are re-read, and nothing is
written into the workspace. Settings expose every limit: token budget for
the injected map (2500 by default, about 4 characters per token, tiered
down to major types then file paths), max files indexed (500), max symbols
per file (40), max file characters read (200000), hidden files, ignored
directory names, and extra extensions. Zero means unlimited where noted.
The settings screen shows each stored index with file and symbol counts,
size in bytes, and last update, with rebuild and clear controls.

The Coding Tools subpackage adds `search_symbol` (definitions from the
index, references by text grep, approximate callers and callees, labeled as
text approximations), `repo_map`, `rebuild_repo_map`, and `clear_repo_map`.
Full CodeGraph impact analysis and LSP are not included; they need an
external indexer or language servers in the Linux environment and are a
separate item.

## Git attribution and required checks

The Git Tools subpackage adds git_status, git_commit, git_merge,
run_delivery_checks, and required_checks_status. Agent commits made
through git_commit carry an attribution trailer, on by default, format
editable in settings with {agent} replaced by the agent name setting
(default Operit 3 Agent). The trailer is appended exactly once. User
commits are never rewritten. Merge commits through git_merge and amend
only add the trailer when the setting or an explicit per-call choice
says so, both default off, and a trailered merge forces a merge commit.
Shell git commands in a terminal are not intercepted. The workspace
argument may be a workspace id, its primary folder path, or a repository
path inside that folder, resolved against the host workspace list
because host workspace exec takes an id.

Required commit checks are off by default. When enabled, check commands
configured per workspace (exact workspace entry replaces the default list,
one command per line, no count limit) run before delivery through
run_delivery_checks and before a subagent handoff completes. Every run
records the exact command, exit status, timeout state, and full output.
Failure or timeout blocks delivery and handoff, holds queued subagent
steering, and can only be overridden explicitly by the user with a
recorded reason. Timeout defaults to 300 seconds per command, 0 means no
timeout; a timed out command may keep running because the host cannot
kill it, and the record says so. When checks are off or none are
configured, the recorded state is not_configured, never silently skipped.
