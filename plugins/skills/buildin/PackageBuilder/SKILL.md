---
name: "PackageBuilder"
display_name: "Operit Plugin Development Kit"
description: "Use the type definitions shipped with the current Operit app to look up the user's installed plugins through VFS as needed, and develop, package, install, and test plugin packages; verify the environment and paths through the existing host API."
---

# Operit Plugin Development Kit

This is the plugin development Skill shipped with the current Operit app. Types and documentation come from the built-in resources of the current version; no other versions are fetched from the cloud. The AI looks up plugin references as needed through VFS, reading the packages currently installed by the user.

This kit is a built-in Skill, installed automatically and visible to the AI by default, so the user can ask the agent to build a plugin without enabling it first. The user can hide it in plugin management; the "quickly create your plugin" entry point also explicitly enables this kit.

Its display name is "Operit Plugin Development Kit"; the Skill identifier, directory name, and command parameters remain `PackageBuilder`.

## API versions and cross-platform requirements

Operit2's ToolPkg API supports versions `2.0.0` and `2.0.1`; loading support for `1.0.0` and `1.0.1` is incomplete. Operit1 fully supports ToolPkg API `1.0.0` and `1.0.1`; those two versions are mainly for Android and are the old API form.

When creating a new ToolPkg for Operit2, explicitly declare `"api_version": "2.0.1"` and use this Skill's current version types. Do not treat old-version compatibility loading as full support, and do not claim a migration is complete just by changing an old package's version number.

When creating a new standalone script package, declare `"api_version": "2.0.1"` in the `METADATA` root object as well; JSON/HJSON packages declare it in the metadata root object. Script packages with no declared version are always parsed and executed as `1.0.0` compatible. Explicit declarations of `1.0.0`, `1.0.1`, `2.0.0`, and `2.0.1` are supported; a ToolPkg subpackage uses its owning manifest's version.

ToolPkg API `2.0.0` is for multi-platform development, and almost all public interfaces provide cross-platform compatibility through the unified host capabilities. For ordinary features, just use the current version interfaces directly; there is no need to reimplement for each platform. Authors must still pay attention to cross-platform compatibility: when encountering a platform-specific interface, state its applicable scope clearly, and consider and verify installation, UI, and core features on other platforms; do not treat a capability specific to one platform as an interface available on all platforms.

## Included materials

```text
PackageBuilder/
  SKILL.md
  references/
    PLUGIN_CREATION_WORKFLOW.md
    SCRIPT_DEV_GUIDE.md
    TOOLPKG_FORMAT_GUIDE.md
  types/
    index.d.ts
    core.d.ts
    toolpkg.d.ts
    ...
```

This Skill only carries documentation and the current API type definitions. It does not generate a plugin file index, and it does not copy or extract every toolpkg as examples.

## Looking up installed plugins as needed

Use `Tools.Files.list` or the system file tools to browse the following VFS paths yourself. Check both device scope and space scope, including enabled and disabled installed packages:

- `/operitapp/data/extensions/device/packages/`: plugin files installed on this device.
- `/operitapp/data/extensions/space/packages/`: plugin files installed in the current space.
- `/operitapp/data/cache/toolpkg/`: ToolPkg caches already extracted on demand by the runtime, where you can directly view the manifest, entry points, resources, and bundled source in the existing directories.

The directories may not exist yet. The install directory is the entry point for finding files the user has installed; the cache may be missing or hold stale versions, so do not use it to determine install state or version, and do not guess cache subdirectories from package names. Built-in plugins are not guaranteed to have standalone files in the install directory; only look at caches that actually exist, and do not preload or extract all built-in plugins just to collect examples. Use the operit_editor query commands to check command help and real package state, and choose reference packages as the task requires.

Browse the directories first, then read the files you need; when an installed archive has no readable cache, extract only the selected `.toolpkg` with `Tools.Files.unzip` into a separate temporary directory for reference, without overwriting the install directory or the runtime cache, and without extracting in bulk. An installed build is not guaranteed to include TypeScript source and build configuration; when they are missing, say so explicitly, and do not claim a complete project was found. VFS paths are for file tools; terminal and import paths need to be verified separately.

## Creation steps

1. Read `references/PLUGIN_CREATION_WORKFLOW.md`. Use the operit_editor tool's `args: ["skill", "show", "PackageBuilder"]` (or the system tool `execute_cli_command`) to read the real Skill directory, and determine the `<dev_root>` the user has agreed to use from the terminal host information and actual file access; do not hardcode platform directories, and do not treat a VFS address directly as a terminal or import path.
2. Decide on a stable package id, save the project under `<dev_root>/<package_id>/`, and copy this Skill's `types/` in full to `<dev_root>/types/`. When continuing development, verify the original project and source first; do not claim source was found based on an installed package name.
3. Using the current type definitions, look up the manifest, entry points, and source of actually installed plugins through the VFS entry points above as reference. For script development see `references/SCRIPT_DEV_GUIDE.md`; for ToolPkg manifests, resources, and UI registration see `references/TOOLPKG_FORMAT_GUIDE.md`.
4. Write source in TypeScript and output CommonJS JavaScript, keeping the `.ts` files, `tsconfig.json`, and the final build output. The project references declarations under `../types/v201`; when referencing declarations directly inside `src/`, use `../../types/v201/index.d.ts`.
5. Develop and package using the unified file, network, and terminal host APIs, and confirm the tools and paths are available. The ToolPkg archive root contains the manifest, the build output goes outside the source directory, and it includes source for further development.
6. Call the operit_editor package's `operit_editor` tool to actually execute `package import/enable/list/show/exec` and `log package` through the `args` string array; `args: []` reads command help. This tool connects to `Tools.SoftwareSettings.exec(args)` and returns the actual execution results and errors as-is; it does not accept a natural-language `query` or arbitrary script fragments. Get user confirmation before making changes, and verify each import result, real enabled state, and tool or UI test result one by one.
7. For an update to an ordinary local `.toolpkg` with the same ID, build and verify the new archive first, get update authorization, then run `package import` directly without uninstalling first; install location, configuration, and existing member enabled states are preserved, and newly added subpackages are disabled by default. Built-in, market, and app-bundled packages keep their existing flows; other name collisions and cross-scope updates are still rejected. Verify the new version and rollback result, and test again; on error, stop, do not change the id, do not delete and reinstall automatically, and do not claim success.
8. Deliver the source, build output, install, and test results. Market publishing is a separate step after user confirmation; do not treat local testing as publishing success.

The package-management creation entry point only prepares the Skill and the package and fills the request into a chat draft; development only starts after the user sends it. It does not automatically generate, build, install, or publish plugins.
