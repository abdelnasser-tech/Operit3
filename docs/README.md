# Documentation

Read the corresponding topic as needed. For the build entry, see [BUILDING](../BUILDING.md). For plugin development, see [Plugin Docs](../plugins/docs/README.md). For platform integration, see [Host Docs](../hosts/README.md).

## Architecture

| Topic | Content |
| --- | --- |
| [CoreNode, Space, and Binding](core-node-space-binding-architecture.md) | Nodes, spaces, execution location, and cross-device resume |
| [Link and access boundaries](link-access-architecture.md) | Call / Watch / Push, authentication, and transport responsibilities |
| [Routing and distribution](device-net-routing-distribution.md) | Link measurement, weighted routing, and shared Watch |
| [Edge](edge-architecture.md) | Restricted device membership, configuration, and service boundaries |
| [Permissions and AI capability](permission-access-architecture.md) | System permissions, AI modes, tool approval, and workspace checks |

Source structure follows the [Core domain structure](../core/crates/README.md) and [crate boundaries](../core/CRATE_BOUNDARIES.md).

## Data and storage

| Topic | Content |
| --- | --- |
| [Transaction sync and migration](transaction-sync-contract.md) | Design draft: criteria, definitions, case expectations, and details |
| [Transaction model](transaction-model.md) | Unified types, transaction operations, migration equivalence, and higher-order transactions |
| [Persistent sync](sync-architecture.md) | Receiving, replay, atomic commit, log query, and memory boundaries |
| [Workspace file sync](workspace-file-sync.md) | Sync scope, scanning, conflicts, and offline copies |
| [VFS mounts](vfs-mounts.md) | Directories outside the workspace and document trees |
| [Attachment lifecycle](chat-attachment-locations.md) | Source nodes, temporary files, and streaming import |
| [Plugin storage](plugin-storage.md) | Preferences, object storage, and dataset transactions |
| [Data rescue](data-rescue.md) | Backup, restore, and repair tools |
| [Daily chat backups](chat-backups.md) | Cross-platform backup directory selection, automatic chat backup, and retention rules |

## Plugins and interface

| Topic | Content |
| --- | --- |
| [ToolPkg runtime](toolpkg-runtime.md) | Installation ownership, automatic routing, resources, timeouts, and XML registration |
| [Chat send API](chat-send-api.md) | Submission, control, and response streams |
| [Theme templates](theme-v1-contract.md) | ToolPkg declarations, validation, and client configuration |
| [Theme Studio protocol](theme-studio-protocol-v1.md) | Preview handshake, frame receipts, and export |
| [WebView rendering and zoom](webview-rendering.md) | Compositing, zoom, input mapping, and native view boundaries |
| [TTS providers](tts-providers.md) | Protocol catalog, voices, and audio processing |

The Compose execution model and binary protocol are maintained in [Compose runtime](../core/crates/plugin/sdk/src/toolpkg/compose/README.md).

## Operation and maintenance

| Topic | Content |
| --- | --- |
| [CLI network control](cli-network-control.md) | Pairing, roles, members, and approval commands |
| [CLI workspaces](cli-workspaces.md) | Independent workspace IDs, directory mounts, chat bindings, and native path entries |
| [TUI headless management](tui-headless-management.md) | Configuration panel and background daemon |
| [Versions and releases](release-versioning.md) | Versions, channels, artifacts, and updates |
| [App updates and app management](application-updates-and-package-tools.md) | App/CLI shared updates, native installation state, and per-platform capability |
| [Log levels](logging-levels.md) | Log levels, depth, and viewing entries |
| [GitHub OAuth](github-oauth-broker.md) | Login transactions, callbacks, and credential ownership |
| [Remote announcements](remote-announcements.md) | Announcement sources and display |
| [Android Root](android-root-shell.md) | Authorization, execution modes, and command lifecycle |
| [Android module operation](android-module-architecture.md) | Module app entry, catalog building, shared Core/Dart, and Android Host installation chain |
| [Android scheduled events](android-host-event-schedules.md) | Scheduling, handover, and failure diagnostics |

## Bridging and performance

- [JavaScript / Rust bridge](performance/javascript-rust-bridge.md)
- [Rust / Dart shared binary](rust-dart-shared-buffer-design.md)
- [Plugin send preparation](performance/plugin-send-preparation.md)

## Whitepapers

- [Chinese (PDF)](Operit2技术白皮书.pdf)
- [English](Operit2-Technical-Whitepaper.pdf)

Documentation maintains stable usage, protocols, and architecture boundaries. Fix processes, stage progress, single benchmark runs, and test-pass lists stay in commit or review records. Repeatable check entries go in the corresponding topic documentation.
