# Current-Version Plugin Creation Workflow

This guide applies to developing current Operit script packages and ToolPkgs with the Operit Plugin Development Kit. The interfaces are governed by this Skill's `types/`; in the tutorials, `<dev_root>`, `<artifact_host_path>`, `<package_id>`, `<runtime_package_name>`, and `<tool_name>` are placeholders to be replaced with real values.

## ToolPkg API Version and Cross-Platform Requirements

The ToolPkg API versions supported by Operit2 are `2.0.0` and `2.0.1`; loading support for `1.0.0` and `1.0.1` is incomplete. Operit1 fully supports ToolPkg API `1.0.0` and `1.0.1`, which are mainly aimed at Android and are the older API form.

When creating a new ToolPkg for Operit2, explicitly declare `"api_version": "2.0.1"` in the manifest, and use the current version of `types/` shipped with the Operit Plugin Development Kit. The parser accepting an old version number does not mean the old interface is fully implemented; old packages need each capability they use verified item by item, and compatibility cannot be claimed from a successful import alone. Migrating an old package requires checking interfaces, paths, and platform semantics together; changing only the version number is not enough.

Standalone script packages likewise need to declare `"api_version": "2.0.1"` in the `METADATA` root object (for JSON/HJSON packages, in the metadata root object). A script package with no declaration is parsed and executed by default under `1.0.0` compatibility; explicitly supported versions are `1.0.0`, `1.0.1`, `2.0.0`, and `2.0.1`. ToolPkg subpackages inherit the version of their manifest.

ToolPkg API `2.0.0` is aimed at multi-platform development, and almost all public interfaces provide cross-platform compatibility through unified host capabilities. For ordinary features, just use the current version's interfaces directly; there is no need to implement them again for each platform. Authors still need to pay attention to cross-platform compatibility: when they encounter a platform-specific interface, they should state its applicable scope clearly, and consider and verify installation, UI, and core functionality on other platforms; a capability specific to one platform must not be treated as an interface available on all platforms.

`schema_version` denotes the manifest format version, `api_version` denotes the ToolPkg API contract, and `version` denotes the plugin's own release version; the three must not be confused with one another.

## 1. What the Creation Entry Point Actually Does

The Operit Plugin Development Kit is an automatically installed built-in Skill, hidden from AI by default; the operit_editor platform editor toolkit is enabled by default. "Quickly create your plugin" in package management prepares this kit, makes it visible to AI, and confirms that operit_editor is enabled. Once preparation is complete, the requirement is filled into the chat input box as a chat draft, and collaborative development with AI only begins after the user sends it. This entry point does not automatically generate source code, automatically configure a compiler, or automatically install or publish the finished product.

The operit_editor tool in operit_editor actually calls `Tools.SoftwareSettings.exec(args)`, using the same core command execution entry point as the system tool `execute_cli_command`, returning real command results and propagating execution errors. Pass an `args` CLI string array (a JSON string of an array is also accepted), without the `operit2` executable file name. The natural-language `query` has been removed and will not be converted into an editing action. The core command and the terminal shell are different execution entry points; do not assume the `operit2` command is installed in the terminal.

Example arguments for calling `operit_editor:operit_editor`:

```json
{"args": []}
{"args": ["package", "list"]}
{"args": ["skill", "show", "PackageBuilder"]}
{"args": ["package", "exec", "<runtime_package_name>:<tool_name>", "{}"]}
```

An empty array reads help from the actual execution entry point; to get help for package commands, pass `["package", "help"]`. Read the real state first, get user confirmation before modifying user configuration, starting or stopping packages or MCP, or deleting resources, and re-read the state after execution to verify; a command having been called must not be treated as proof that a modification succeeded.

### How an Installed Skill Updates Its Materials

The current creation preparation flow reuses the Operit Plugin Development Kit if it is already installed, and does not automatically overwrite its attachments. Updating application resources does not synchronously rewrite a Skill the user has already installed.

To use the current version's built-in materials, first check the directory returned by `["skill", "show", "PackageBuilder"]` and back up the user's modifications; after obtaining user confirmation, run:

```json
["skill", "delete", "PackageBuilder"]
["skill", "load", "PackageBuilder"]
["skill", "visible", "PackageBuilder", "true"]
["skill", "show", "PackageBuilder"]
```

Verify the results and the references/types files item by item, do not delete other Skills, and stop and report if any step fails. An existing installation should not be described as having "already been automatically updated to the current materials".

### Consulting Installed Plugins on Demand via VFS

This Skill carries no plugin file index or `examples/` copies. AI should itself list the installation directories on the device and in the current space, and pick reference packages according to the task, without being limited by enabled status:

| VFS Path | Purpose |
| --- | --- |
| `/operitapp/data/extensions/device/packages/` | Script and ToolPkg archives installed on this device |
| `/operitapp/data/extensions/space/packages/` | Script and ToolPkg archives installed in the current space |
| `/operitapp/data/cache/toolpkg/` | On-demand extracted cache already present at runtime, convenient for reading manifests, entry points, and source code directly |

Use `Tools.Files.list(path)`, `Tools.Files.read(path)`, or the system file tools to browse as needed, and continue checking other entry points if a directory does not exist. Cache directory names should be listed in practice, not worked out by inference; the cache may be missing or stale, so it must be checked against the installed files and must not be used to judge installation or enabled status. `package list` only lists standalone script packages and cannot replace looking at the two installation directories; for other commands, first read the actual help from `args: []`.

Built-in plugins are not guaranteed to have standalone installation files; you can consult the runtime cache that actually exists, but do not bulk-load plugins for reference examples. If you genuinely need to look at a particular installed `.toolpkg` and there is no readable cache, use `Tools.Files.unzip(source, destination)` to extract only that archive into a separate temporary directory; do not overwrite installation files or the runtime cache, and do not extract all packages to prepare or update this Skill. Adopt an interface only after reading the actual manifest, source code, and build configuration; an installed finished product may not include source code for further development, and should not be called a complete project.

When an old version of the Skill is explicitly updated, the examples previously copied inside the Skill are removed along with the replaced directory; installed plugins are still read from the VFS entry points above.

## 2. Determining the Real Development Directory

1. Call `execute_cli_command` with the argument array `["skill", "show", "PackageBuilder"]`, and read the Skill's real directory and attachment locations.
2. Look at the system tool `get_terminal_info`; inside scripts this corresponds to `Tools.System.terminal.info()`. Use the correct shell syntax based on the `terminalType` and available terminal information returned by the host. This interface does not return a download directory or a development directory.
3. In the terminal session you have selected, query the actual working directory and tool versions, and determine a writable directory the user agrees to use, recorded as `<dev_root>`. Confirm that the locations of the source code, type directory, and finished product can all be accessed through the relevant file tools. If a path or tool is unavailable, report the specific reason and stop; do not guess a directory or switch to a different execution entry point.
4. `Tools.Files` accepts VFS paths; the terminal and `package import` each need a path readable by their own host. VFS paths, terminal paths, and FileSystemHost paths cannot be assumed to point to the same file merely because the strings are identical. Check the real file contents and path mapping before using them.

Do not write the download directory of some platform, an application's private directory, or a developer's computer directory as a path fixed for all users. `["package", "dir"]` returns the installation storage directory, not the source development directory; `host paths` and `host capabilities` are currently not exposed through the core command.

Organize the development directory as follows:

```text
<dev_root>/
  types/                 # Copied in full from the installed PackageBuilder/types
  <package_id>/
    package.json         # TypeScript dev dependencies and build commands
    tsconfig.json
    src/
    dist/
    manifest.json        # ToolPkg manifest; not needed for single-file script packages
  artifacts/             # Finished product sits outside the source directory so packaging does not include itself
```

Once a package id is determined, keep it unchanged. When continuing development, locate the original source code first; an installed finished product cannot be treated as a complete source project. Confirm whether the package's `.ts` files, `tsconfig.json`, resources, and `dist/` are complete, explain what is missing, and do not claim out of thin air that a project has been restored.

## 3. Writing and Building

- Copy the Skill's `types/` in full; do not download another version of the declarations from an old repository or from the cloud. The project references the declarations via `../types/v201`; the triple-slash reference inside `src/` is `../../types/v201/index.d.ts`.
- TypeScript outputs readable CommonJS JavaScript. For Compose UI, keep the `ctx.UI.*` UI declarations and callbacks, and let the runtime perform Compose compilation and caching; deliver files for the user to edit directly, and do not generate Compose internal precompiled artifacts. Run the build command already declared by the project in the actual shell, and check the exit code, timeout status, and real output files. If no compiler is available, state that the environment is not ready.
- Use `Tools.Network`, `Tools.Files`, `Tools.System.terminal`, and their host APIs for network, file, and terminal operations. Do not use platform branches to implement a second plugin runtime chain. The existence of declaration files does not mean the current host has implemented every capability.
- A single-file script package keeps its `METADATA` and exported functions; a ToolPkg places its manifest in the archive root directory, and includes the compiled entry point, subpackages, UI, resources, and source code for further development according to the manifest paths.
- Use the file tool `Tools.Files.zip(sourceVfsPath, artifactVfsPath, false)` to create an archive without the outer directory. The finished product has the `.toolpkg` extension, and the manifest must be at the ZIP root directory. Verify that the finished product exists and is complete, and that `<artifact_host_path>` is readable by the runtime host.

## 4. First Installation and Testing

Each line below is one `args` argument array for the operit_editor tool, and can also be used with the system tool `execute_cli_command`:

```json
["package", "list"]
["package", "import", "<artifact_host_path>"]
["package", "enable", "<package_id>"]
["package", "list"]
["package", "show", "<runtime_package_name>"]
["package", "exec", "<runtime_package_name>:<tool_name>", "{}"]
["log", "package"]
```

- The import result gives `packageName`, `packageFormat`, and `storedPath`. Confirm the identity from the actual parsing result; do not guess the package id from the file name.
- A ToolPkg container id is different from the name of an executable subpackage. Read the actual tool names from `package list` and `package show`; a package that only registers UI, hooks, or providers may not have an executable tool.
- After enabling, re-read the real `enabled` status in `package list`; do not treat the wording of the enable command itself or its request parameters as proof of status.
- `package exec` activates the corresponding tool package and executes the exported tool. Fill in the JSON parameters according to that tool's declaration, and check the returned content; UI, hooks, and providers must be verified in their corresponding application scenarios.
- When debugging a small snippet, write it as a standalone test package with `METADATA` and exported functions, and test it by following the import, enable, execute, and log-viewing flow. operit_editor provides no tool for running a script directly.
- If an error occurs at any step, stop and locate the cause. Do not claim installation, enabling, or testing succeeded merely because "the command was called".

## 5. Modifications and Updates Under the Same ID

An ordinary local external `.toolpkg` can be updated in place by running `package import` again with the same `toolpkg_id`. After the new archive passes full validation, it replaces the old archive, keeping the installation location, configuration, and the enabled status of the existing container and subpackages; newly added subpackages are disabled by default. Updating is still a modification operation that requires the user's explicit authorization:

1. Complete the new version's build and archive verification, keep the original package id, and retain the source code and the old version's finished product in the development directory.
2. Use `package list` and `package show` to check that the target is an installed ordinary local ToolPkg, record the installation location, the real names and enabled status of the container and subpackages, and obtain authorization for the update.
3. Call `["package", "import", "<artifact_host_path>"]` directly, without uninstalling first. If the import fails, check the rollback result for the old archive and installation status, keep the error, and stop; if recovery fails, that too must be reported truthfully, and you must not automatically change the id or perform a delete-and-reinstall.
4. Read the list and package details again to confirm the new version, the original installation location, the configuration, and the enabled status of the existing members; newly added subpackages remain disabled, and are enabled separately by the user when needed.
5. Test the tools, UI, and hooks again. A single successful import or function execution cannot replace verification in the corresponding scenarios.

In-place updating does not take over built-in, marketplace, or app-bundled packages; those continue to use their existing built-in customization, marketplace update, or app-bundled installation flows. Name collisions with other containers, standalone packages, or subpackages are still rejected; if the fixed installation scope declared by the new archive conflicts with the existing installation location, that is also rejected, and the scope is not relocated through an update. Standalone JS, TS, and HJSON packages do not gain same-name overwrite capability from this.

An explicit `package delete` of an ordinary local installation still deletes the installation and its configuration; in-place updating does not call uninstall. Rolling back the archive and installation status does not undo side effects of the plugin's own registration code. The creation entry point still only prepares a draft requirement for a new build; continuing development requires locating the original project explicitly, and you must not claim that a one-click continue-development or merge-development feature already exists.

## 6. Publishing and Delivery

After local installation, execution, and UI testing are complete, the user can select an installed local plugin on the Artifact Marketplace publishing page, and fill in its details and version:

- Publish a local plugin directly: the page processes the current finished product, saves the Release asset in the OperitForge repository under the current GitHub account, and registers the marketplace entry.
- Reference a GitHub Release asset: select a Release and asset from your own repository; the page checks the selected asset against the current local finished product, and submits the registration.
- For a ToolPkg, the in-package LOGO (the file pointed to by `manifest.logo`) is written under both routes as a second Release asset in the same Release, with the file name `<plugin package asset name without extension>.logo.<extension>`, and a single file no larger than 512 KiB; under the reference route it is only written after the SHA-256 check passes. The publish request itself does not carry LOGO data.
- A ToolPkg with no declared `logo` can be published, but the page will prompt in the form and pop up the manifest syntax when submitting, letting the user choose to go back and add one or continue. Script packages have no LOGO mechanism and are not checked. For the syntax, see "Package LOGO" at the end of section 3.2.7 in the [ToolPkg Format Guide](./TOOLPKG_FORMAT_GUIDE.md).

Publishing requires login, user confirmation, and a real service response; it is not an action the creation entry point completes automatically. At delivery, list separately the source directory, finished product path, package id, installation and enabled status, the tests performed and their results, and the publishing status. Any step that was not tested or published must be marked clearly.
