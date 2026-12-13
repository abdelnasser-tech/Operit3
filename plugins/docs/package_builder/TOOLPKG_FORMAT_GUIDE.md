# ToolPkg Format Guide

## 1. Introduction

For the current workflow for development, path verification, installation, same-ID updates, and publishing, see the [Plugin Creation Workflow](./PLUGIN_CREATION_WORKFLOW.md). In this guide, package names and directory trees are format examples; the actual APIs are governed by the current version `types/` of the Operit Plugin Development Kit.

**ToolPkg** is the standard format in the Operit project for packaging and distributing tool packages. It allows developers to package multiple related tool scripts, resource files, and UI modules into a single file that is easy to distribute and manage.

### 1.1 What Is a ToolPkg?

- **File format**: a `.toolpkg` file is essentially a standard ZIP archive
- **Core components**: contains a manifest file and related resource files
- **Modular design**: supports organizing multiple functionally related subpackages together
- **Resource management**: can contain binary resources, script files, UI modules, and more
- **Multilingual support**: built-in support for multilingual text

### 1.2 ToolPkg vs. Traditional JS Scripts

| Feature | Traditional JS Script | ToolPkg |
|------|-------------|---------|
| File format | A single `.js` file | ZIP archive (`.toolpkg`) |
| Organization | A single script | Multiple subpackages + resources + UI modules |
| Resource files | Not supported | Supports packaging arbitrary resources |
| UI modules | Not supported | Supports Compose DSL UI |
| Multilingual | Must be implemented manually | Built-in support |
| Version management | No standard | Built-in version fields |

### 1.3 ToolPkg API Version and Cross-Platform Requirements

| Application | ToolPkg API Version | Support Scope |
|------|-----------------|----------|
| Operit2 | `2.0.0`, `2.0.1` | Aimed at multi-platform development; the current SDK types correspond to `2.0.1` |
| Operit2 | `1.0.0`, `1.0.1` | Old-version compatibility loading support is incomplete and needs item-by-item verification |
| Operit1 | `1.0.0`, `1.0.1` | Fully supported; the older API form, mainly aimed at Android |

The ToolPkg API versions supported by Operit2 are `2.0.0` and `2.0.1`; loading support for `1.0.0` and `1.0.1` is incomplete. Operit1 fully supports ToolPkg API `1.0.0` and `1.0.1`, which are mainly aimed at Android and are the older API form.

For a new ToolPkg in Operit2, explicitly declare `"api_version": "2.0.1"`. Accepting a version number, successfully importing a package, and fully supporting that version's interfaces are different things; migrating an old package cannot be done by changing only the version number, and interfaces, paths, and platform behavior still need to be checked.

ToolPkg API `2.0.0` is aimed at multi-platform development, and almost all public interfaces provide cross-platform compatibility through unified host capabilities. For ordinary features, just use the current version's interfaces directly; there is no need to implement them again for each platform. Authors still need to pay attention to cross-platform compatibility: when they encounter a platform-specific interface, they should state its applicable scope clearly, and consider and verify installation, UI, and core functionality on other platforms; a capability specific to one platform must not be treated as an interface available on all platforms.

## 2. ToolPkg File Structure

The internal structure of a typical `.toolpkg` file is as follows:

```
windows_control.toolpkg (ZIP archive)
├── manifest.json                          # Manifest file (required)
├── main.js                                # ToolPkg main entry script (required)
├── main.ts                                # Main entry TypeScript source (recommended)
├── packages/                              # Subpackage script directory
│   └── windows_control.js                 # Subpackage script
├── ui/                                    # UI module directory
│   └── windows_setup/
│       └── index.ui.js                    # UI module script
├── modules/                               # WASM module directory (optional)
│   └── core.wasm                          # Core algorithm module
├── resources/                             # Resource file directory
│   ├── logo.svg                           # Package LOGO (optional, referenced by manifest logo)
│   └── pc_agent/
│       └── operit-pc-agent/              # Directory resource (automatically exported as zip on readResource)
└── i18n/                                  # Internationalization files (optional)
    ├── zh-CN.js
    └── en-US.js
```

### 2.1 Required Files

- **manifest.json** or **manifest.hjson**: the manifest file, defining the package metadata and structure

### 2.2 Optional Directories

- **packages/**: stores the JavaScript script files for subpackages
- **ui/**: stores script files for UI modules
- **modules/**: stores WASM core algorithm modules
- **resources/**: stores arbitrary resource files (images, archives, configuration files, and so on)
- **i18n/**: stores internationalization-related files

## 3. The Manifest File

The manifest file is the core of a ToolPkg, defining all of the package's metadata and structure. Two formats are supported:

- **manifest.json**: standard JSON format
- **manifest.hjson**: HJSON format (supports comments and more lenient syntax)

### 3.1 Complete Example

```json
{
  "schema_version": 1,
  "api_version": "2.0.1",
  "toolpkg_id": "com.operit.windows_bundle",
  "version": "0.2.0",
  "author": ["Operit Team", "Alice"],
  "main": "main.js",
  "display_name": {
    "zh": "Windows Toolkit",
    "en": "Windows Bundle"
  },
  "description": {
    "zh": "Windows one-click setup and control toolkit",
    "en": "Windows one-click setup and control bundle"
  },
  "logo": "package_logo",
  "subpackages": [
    {
      "id": "windows_control",
      "entry": "packages/windows_control.js",
      "enabled_by_default": false,
      "display_name": {
        "zh": "Windows Control",
        "en": "Windows Control"
      },
      "description": {
        "zh": "Control Windows through Operit PC Agent",
        "en": "Control Windows via Operit PC Agent"
      }
    }
  ],
  "resources": [
    {
      "key": "package_logo",
      "path": "resources/logo.svg",
      "mime": "image/svg+xml"
    },
    {
      "key": "pc_agent_zip",
      "path": "resources/pc_agent/operit-pc-agent.zip",
      "mime": "application/zip"
    }
  ],
  "wasm_modules": [
    {
      "id": "core",
      "path": "modules/core.wasm",
      "exports": ["isPrime", "nthPrime"],
      "source_language": "assemblyscript",
      "abi": "scalar"
    }
  ],
  "workflow_templates": [
    {
      "id": "quick_chat_workflow",
      "display_name": {
        "zh": "Quick Chat Workflow",
        "en": "Quick Chat Workflow"
      },
      "description": {
        "zh": "After manual triggering, automatically starts a chat and sends a guide message.",
        "en": "Starts a chat and sends a guidance message after a manual trigger."
      },
      "resource_key": "demo_workflow_template"
    }
  ],
  "workspace_templates": [
    {
      "id": "quick_start_workspace",
      "display_name": {
        "zh": "Quick Start Workspace",
        "en": "Quick Start Workspace"
      },
      "description": {
        "zh": "Minimal workspace template containing .operit/config.json.",
        "en": "A minimal workspace template containing .operit/config.json."
      },
      "resource_key": "demo_workspace_template",
      "project_type": "template_try"
    }
  ]
}
```

### 3.2 Field Descriptions

#### 3.2.1 Top-Level Fields

| Field | Type | Required | Description |
|------|------|------|------|
| `schema_version` | number | Yes | The manifest format version, currently `1`; it is not the ToolPkg API version |
| `api_version` | string | No | The ToolPkg API contract version. For a new package in Operit2, explicitly fill in `2.0.1`; when omitted, it is loaded under the old `1.0.0` contract, enabling the corresponding adapter and runtime dependencies. Compatibility loading support for `1.0.0` and `1.0.1` is incomplete |
| `toolpkg_id` | string | Yes | The package's unique identifier; the reverse-domain format is recommended (such as `com.operit.windows_bundle`) |
| `version` | string | No | The plugin's own release version; semantic versioning is recommended (such as `0.2.0`); declared separately from `api_version` and `schema_version` |
| `author` | string \| string[] | No | Author information, supporting a single author string or an array of author strings |
| `main` | string | Yes | The ToolPkg main entry script path (relative to the ZIP root directory), used to execute the registration function |
| `display_name` | LocalizedText | No | The package display name, supporting multiple languages |
| `description` | LocalizedText | No | The package description, supporting multiple languages |
| `logo` | string | No | The `resources[].key` corresponding to the package LOGO; the rules are in "Package LOGO" at the end of 3.2.7 |
| `subpackages` | array | No | The subpackage list; each subpackage is an independent tool set |
| `resources` | array | No | The resource file list, which can be files of any type |
| `wasm_modules` | array | No | The WASM core algorithm module list |
| `workflow_templates` | array | No | The workflow template list registered with the host "Workflow" entry point |
| `workspace_templates` | array | No | The workspace template list registered with the host "Workspace Creation" entry point |

#### 3.2.2 The LocalizedText Type

`LocalizedText` supports two formats:

**Format 1: Simple string**
```json
"display_name": "Windows Bundle"
```

**Format 2: Multilingual object**
```json
"display_name": {
  "zh": "Windows Toolkit",
  "zh-CN": "Windows Toolkit",
  "en": "Windows Bundle",
  "en-US": "Windows Bundle",
  "default": "Windows Bundle"
}
```

Language code priority:
1. Full language tag (such as `zh-CN`, `en-US`)
2. Language code (such as `zh`, `en`)
3. The `default` key
4. Any value in the object

#### 3.2.3 Subpackages

A subpackage is the core functional unit of a ToolPkg; each subpackage contains a set of related tools.

```json
{
  "id": "windows_control",
  "entry": "packages/windows_control.js",
  "enabled_by_default": false,
  "display_name": {
    "zh": "Windows Control",
    "en": "Windows Control"
  },
  "description": {
    "zh": "Control Windows through Operit PC Agent",
    "en": "Control Windows via Operit PC Agent"
  }
}
```

| Field | Type | Required | Description |
|------|------|------|------|
| `id` | string | Yes | The subpackage's unique identifier, which must be unique within the container |
| `entry` | string | Yes | The subpackage script's entry file path (relative to the ZIP root directory) |
| `enabled_by_default` | boolean | No | Whether it is enabled by default; defaults to `false` |
| `display_name` | LocalizedText | No | The subpackage's display name |
| `description` | LocalizedText | No | The subpackage's description |

**Subpackage script format**:
- A subpackage script must be a standard JavaScript file
- It must contain a `METADATA` comment block (see [SCRIPT_DEV_GUIDE.md](./SCRIPT_DEV_GUIDE.md))
- The tools defined in the script are registered in the `<subpackage_id>:<tool_name>` format

#### 3.2.4 WASM Modules

`wasm_modules` is used to declare the core algorithm modules inside a plugin. It is recommended that they be compiled from AssemblyScript into `.wasm`; the plugin author entry point writes `src/main.ts`, then calls the WASM through a typed facade in the same directory; at packaging time, the `main.js` used for host execution is generated.

```json
{
  "id": "core",
  "path": "modules/core.wasm",
  "exports": ["isPrime", "nthPrime"],
  "source_language": "assemblyscript",
  "abi": "scalar"
}
```

| Field | Type | Required | Description |
|------|------|------|------|
| `id` | string | Yes | The module ID, which must be unique within the container |
| `path` | string | Yes | The `.wasm` file path (relative to the directory where the manifest is located) |
| `exports` | string[] | Yes | The exported function names exposed to the JS bridge |
| `source_language` | string | Yes | The source language marker; for an AssemblyScript module write `assemblyscript` |
| `abi` | string | Yes | The calling convention marker; currently write `scalar` |

Recommended structure:

```text
my_toolpkg/
├── manifest.json
├── package.json
├── src/
│   ├── main.ts
│   └── wasm/
│       ├── core.ts
│       └── core.as.ts
├── build/
│   └── main.js
└── modules/
    └── core.wasm
```

AssemblyScript core module example `src/wasm/core.as.ts`:

```ts
export function isPrime(n: i32): i32 {
  if (n < 2) return 0;
  if (n === 2) return 1;
  if (n % 2 === 0) return 0;
  for (let divisor: i32 = 3; divisor <= n / divisor; divisor += 2) {
    if (n % divisor === 0) return 0;
  }
  return 1;
}
```

Compilation example:

```bash
npx asc src/wasm/core.as.ts --outFile modules/core.wasm --optimize
```

Current integration scope:

- The `manifest` validates the module ID, `.wasm` path, export names, `source_language`, and `abi`.
- During publish protection, every package entry other than the manifest enters the protection format, including `main.js`, subpackage scripts, assets/resources, and `.wasm`.
- The JS runtime still takes `main.js` and the existing `exports` as the plugin's external interface; `main.js` can be generated by a TS build.
- `ToolPkg.wasm.call(moduleId, exportName, args)` is connected to the native WASM runtime; the current ABI supports `i32`, `i64`, `f32`, and `f64` scalar parameters and return values.
- `i64` results are returned as strings; when passing an `i64` from JS, using a string is recommended, to avoid losing precision beyond the JS safe integer.

TS facade example `src/wasm/core.ts`:

```ts
export async function isPrime(n: number): Promise<boolean> {
  const result = await ToolPkg.wasm.call("core", "isPrime", [{ type: "i32", value: n }]);
  if (typeof result !== "number") {
    throw new Error("core.isPrime returned a non-number result");
  }
  return result === 1;
}
```

Main entry example `src/main.ts`:

```ts
import { isPrime } from "./wasm/core";

export async function run(params: { n: number }) {
  return { is_prime: await isPrime(params.n) };
}
```

#### 3.2.5 Main Script Registration

A ToolPkg's UI modules and lifecycle hooks are no longer written in the `manifest`; instead, they are declared by the `main` script through registration functions.

`main.js` example:

```javascript
const toolboxUI = require("./ui/windows_setup/index.ui.js").default;

function registerToolPkg() {
  ToolPkg.registerToolboxUiModule({
    id: "windows_setup",
    runtime: "compose_dsl",
    screen: toolboxUI,
    params: {},
    title: {
      zh: "Windows one-click setup",
      en: "Windows Quick Setup"
    }
  });

  ToolPkg.registerUiRoute({
    id: "windows_dashboard",
    route: "toolpkg:com.example.windows_bundle:ui:windows_dashboard",
    runtime: "compose_dsl",
    screen: toolboxUI,
    title: {
      zh: "Windows Panel",
      en: "Windows Dashboard"
    }
  });

  ToolPkg.registerNavigationEntry({
    id: "windows_dashboard_toolbox",
    route: "toolpkg:com.example.windows_bundle:ui:windows_dashboard",
    surface: "toolbox",
    title: {
      zh: "Windows Panel",
      en: "Windows Dashboard"
    }
  });

  ToolPkg.registerNavigationEntry({
    id: "windows_refresh_action",
    surface: "app_bar",
    icon: "Refresh",
    title: {
      zh: "Refresh Windows info",
      en: "Refresh Windows information"
    },
    action: refreshWindowsDashboard
  });

  ToolPkg.registerDesktopWidget({
    id: "windows_dashboard_widget",
    route: "toolpkg:com.example.windows_bundle:ui:windows_dashboard",
    render: "toolpkg:com.example.windows_bundle:ui:windows_dashboard_widget",
    title: {
      zh: "Windows panel widget",
      en: "Windows Widget"
    },
    subtitle: {
      zh: "Click to open panel",
      en: "Tap to open dashboard"
    }
  });

  ToolPkg.registerAppLifecycleHook({
    id: "windows_app_create",
    event: "application_on_create",
    function: onApplicationCreate
  });

  ToolPkg.registerMessageProcessingPlugin({
    id: "windows_message_processing",
    function: onMessageProcessing
  });

  ToolPkg.registerXmlRenderPlugin({
    id: "windows_xml_status",
    tag: "windows_status",
    function: onXmlRender
  });

  ToolPkg.registerInputMenuTogglePlugin({
    id: "windows_input_menu_toggle",
    function: onInputMenuToggle
  });

  return true;
}

function onApplicationCreate() {
  return { ok: true };
}

function onMessageProcessing(params) {
  return { matched: false };
}

function onXmlRender(params) {
  if (params.tagName !== "windows_status") {
    return { handled: false };
  }
  return { handled: true, text: "Windows status ready" };
}

function onInputMenuToggle(params) {
  if (params.action === "create") {
    return {
      toggles: [
        {
          id: "windows_mode",
          title: "Windows Mode",
          description: "Enable Windows mode",
          isChecked: false
        }
      ]
    };
  }
  if (params.action === "toggle" && params.toggleId === "windows_mode") {
    return { ok: true };
  }
  return { ok: false };
}

exports.registerToolPkg = registerToolPkg;
exports.onApplicationCreate = onApplicationCreate;
exports.onMessageProcessing = onMessageProcessing;
exports.onXmlRender = onXmlRender;
exports.onInputMenuToggle = onInputMenuToggle;
```

Each ToolPkg's `registerToolPkg()` is executed in a separate temporary JavaScript engine, and registration state is not shared across packages. Main script registration must complete within 60 seconds; synchronous infinite loops and async registrations that exceed the time limit are both terminated, the loading error is attributed to the current package, and scanning then continues with the other packages. During registration, calling `ToolPkg.readResource(...)` and `ToolPkg.wasm.call(...)` is forbidden; a call throws an exception immediately; module loading can still use `require/import`.

Registration item fields:

| Registration Function | Field | Required | Description |
|------|------|------|------|
| `ToolPkg.registerToolboxUiModule` | `id` | Yes | The UI module's unique identifier |
| `ToolPkg.registerToolboxUiModule` | `runtime` | No | The runtime type; defaults to `compose_dsl` |
| `ToolPkg.registerToolboxUiModule` | `screen` | Yes | The UI module function (passing it after `import/require ... default` is recommended) |
| `ToolPkg.registerToolboxUiModule` | `params` | No | The UI module initialization parameter object |
| `ToolPkg.registerToolboxUiModule` | `title` | No | The module title (supports `LocalizedText`) |
| `ToolPkg.registerUiRoute` | `id` | Yes | The UI route's unique identifier |
| `ToolPkg.registerUiRoute` | `route` / `routeId` | No | A stable route ID; when not filled in, the host generates it automatically as `toolpkg:<toolpkg_id>:ui:<id>` |
| `ToolPkg.registerUiRoute` | `runtime` | No | The runtime type; defaults to `compose_dsl` |
| `ToolPkg.registerUiRoute` | `screen` | Yes | The UI module function |
| `ToolPkg.registerUiRoute` | `params` | No | The UI module initialization parameter object |
| `ToolPkg.registerUiRoute` | `title` | No | The route title (supports `LocalizedText`) |
| `ToolPkg.registerNavigationEntry` | `id` | Yes | The navigation entry's unique identifier |
| `ToolPkg.registerNavigationEntry` | `route` | Fill in at least one of `route` and `action` | A registered route ID |
| `ToolPkg.registerNavigationEntry` | `surface` | Yes | The mount surface; currently supports `toolbox`, `main_sidebar_plugins`, `app_bar` |
| `ToolPkg.registerNavigationEntry` | `title` | No | The navigation entry title (supports `LocalizedText`) |
| `ToolPkg.registerNavigationEntry` | `icon` | No | The icon name |
| `ToolPkg.registerNavigationEntry` | `order` | No | The sort value within the same surface; smaller values come first |
| `ToolPkg.registerDesktopWidget` | `id` | Yes | The widget's unique identifier |
| `ToolPkg.registerDesktopWidget` | `route` / `routeId` | Yes | A registered route ID |
| `ToolPkg.registerDesktopWidget` | `render` / `renderRouteId` | No | The UI route used for the widget's rendering; defaults to `route` |
| `ToolPkg.registerDesktopWidget` | `title` | No | The widget title (supports `LocalizedText`) |
| `ToolPkg.registerDesktopWidget` | `subtitle` | No | The widget subtitle (supports `LocalizedText`) |
| `ToolPkg.registerDesktopWidget` | `description` | No | The widget configuration description (supports `LocalizedText`) |
| `ToolPkg.registerDesktopWidget` | `icon` | No | The icon name, for use in scenarios such as the host configuration page |
| `ToolPkg.registerDesktopWidget` | `order` | No | The sort value; smaller values come first |
| `ToolPkg.registerAppLifecycleHook` | `id` | Yes | The lifecycle hook's unique identifier |
| `ToolPkg.registerAppLifecycleHook` | `event` | Yes | The lifecycle event name (see the full list below) |
| `ToolPkg.registerAppLifecycleHook` | `function` | Yes | A function reference (arrow functions are supported) |
| `ToolPkg.registerMessageProcessingPlugin` | `id` | Yes | The message processing plugin's unique identifier |
| `ToolPkg.registerMessageProcessingPlugin` | `function` | Yes | A function reference (arrow functions are supported) |
| `ToolPkg.registerXmlRenderPlugin` | `id` | Yes | The XML rendering plugin's unique identifier |
| `ToolPkg.registerXmlRenderPlugin` | `tag` | Yes | The target XML tag name |
| `ToolPkg.registerXmlRenderPlugin` | `function` | Yes | A function reference (arrow functions are supported) |
| `ToolPkg.registerInputMenuTogglePlugin` | `id` | Yes | The input menu toggle plugin's unique identifier |
| `ToolPkg.registerInputMenuTogglePlugin` | `function` | Yes | A function reference (arrow functions are supported) |
| `ToolPkg.registerCoreCommand` | `id` | Yes | The slash command's unique identifier |
| `ToolPkg.registerCoreCommand` | `name` | Yes | The command name (without `/`, and must not contain whitespace) |
| `ToolPkg.registerCoreCommand` | `title` / `description` | Yes | The command title and description (supports `LocalizedText`) |
| `ToolPkg.registerCoreCommand` | `usage` | Yes | The command usage description, such as `/goal <objective>`; display still follows `usage` |
| `ToolPkg.registerCoreCommand` | `args` | No | A structured parameter declaration array, for command completion; omitting it or leaving it empty means a traditional command, and the host continues to parse `usage`. Each item contains `name` (the parameter name), `required` (whether it is required, defaulting to `true`), and `options` (an optional literal list). Example: `args: [{ name: "objective", required: true, options: ["set", "edit", "pause"] }]`. If `args` and `usage` are inconsistent, consumers prefer `args` |
| `ToolPkg.registerCoreCommand` | `function` | Yes | A function reference (arrow functions are supported) |

> **A function reference must come from a module export**: the `function` in the table above (and the `function` registered by `registerCoreCommand` and similar registrations) must be passed an **already exported function**, either an export of the current entry module (first do `exports.onX = onX`, then pass `onX`), or an export of a module brought in with `require(...)`. Passing a local function that has not been exported, or an inline arrow function, directly reports `requires an exported ToolPkg function reference`. Arrow functions themselves are usable, but they likewise must be exported first and then passed in.

The `event` values supported by `ToolPkg.registerAppLifecycleHook`:

- `application_on_create`
- `application_on_foreground`
- `application_on_background`
- `application_on_low_memory`
- `application_on_trim_memory`
- `application_on_terminate`
- `activity_on_create`
- `activity_on_start`
- `activity_on_resume`
- `activity_on_pause`
- `activity_on_stop`
- `activity_on_destroy`

Application-level foreground/background is judged uniformly by the host; plugins only use `registerAppLifecycleHook` above:

| Event | Product Meaning |
| --- | --- |
| `application_on_create` | The current runtime is initialized; replayed when a plugin is enabled later |
| `application_on_foreground` | The main UI is shown: on desktop the window is shown and not minimized, on mobile the scene is visible, on Web the tab is visible |
| `application_on_background` | The main UI is put away: on desktop minimized/hidden/closed while the process keeps running, on mobile moved to the background, on Web the tab is hidden |
| `application_on_terminate` | A normal termination the runtime has a chance to report; not guaranteed when the system force-kills it |

Losing focus, the input method, system popups, being covered by another window, and plugin helper windows do not change application-level foreground/background.
When registration is activated, events are replayed in the order of creation, current foreground, or current background; an expired foreground state is not replayed; a repeated state is not notified repeatedly.
While the host has not yet reported a visible state, foreground/background is not guessed. `detached` only means the Flutter view is detached, not that the runtime has terminated.
Android `activity_*` still expresses Activity facts; cross-platform product behavior should use `application_*`.
Ordinary plugins do not need to also subscribe to the raw lifecycle broadcasts of `registerHostEventHook`, and do not need to judge separately by system.

**Compose DSL runtime**:
- Use JavaScript to write declarative UI
- Provide rich UI components (Column, Row, Button, TextField, and more)
- Support state management and event handling
- Can call tools and access resources

#### 3.2.6 Execution Contexts, Module Instances, and IPC

The ToolPkg runtime is divided into four kinds of contexts by execution source:

| Context | Typical Entry Point | Purpose | Instance Boundary |
|------|------|------|------|
| `main` | The package entry script pointed to by `manifest.main` | The ToolPkg's package-level logic: registering hooks, executing hooks, registering/processing package-level IPC, carrying package-level in-memory state | The same ToolPkg container shares one package-level JS engine, with an internal context key of the form `toolpkg_main:<toolpkg_id>` |
| `ui` | The Compose DSL screen / action handler of a `*.ui.js` file | Rendering the UI, responding to clicks, reading UI state | Each UI route, widget, and XML render instance has its own JS engine |
| `sandbox` | Standalone tool scripts, subpackage tool scripts, debugging scripts | Executing one-off tool logic; can call the owning ToolPkg's `main` via IPC | Managed by the tool script execution chain |
| `provider` | The AI provider handler registered by `ToolPkg.registerAiProvider(...)` | Handling a custom AI provider's authorization, model list, connection test, message sending, token estimation, usage, and check-in (see `docs/model-catalog.md`) | Each ToolPkg provider uses an independent JS engine, with an internal context key of the form `toolpkg_provider:<toolpkg_id>:<provider_id>` |

`manifest.main` points to the ToolPkg's package-level entry script, and this entry script runs in the `main` context. `main` is suited to carrying in-memory state that needs to be shared across UI and subpackage tools, such as the current session state, background task handles, caches, and IPC handlers.

`ToolPkg.ipc`'s `meta.currentRuntime` uses these literals:

- `main`: the ToolPkg package-level main context.
- `ui`: the Compose DSL UI context.
- `sandbox`: the standalone tool script, subpackage tool script, and debugging script context.
- `provider`: the custom AI provider context.

With the `tsconfig` configuration of the current example project, ES `import` / `export` syntax can be used normally in TypeScript source code; after compilation, synchronous scripts output CommonJS form, and the runtime loads modules via `require`.

When directly `import`ing / `require`ing a shared module, the runtime creates a module instance inside the current execution context. That is, when the ToolPkg main context and each UI context each import the same file, they get their own copy of the instance; module top-level variables are not automatically shared across contexts.

This is not an error, and it is not unusable. Modules without in-memory state, such as pure functions, constants, type helpers, and i18n text parsing, are suitable for direct import:

```javascript
const { resolveText } = require("./shared/i18n.js");
```

But modules with in-memory state need special attention:

```javascript
// shared/counter.js
let count = 0;

exports.inc = function () {
  count += 1;
  return count;
};
```

When the ToolPkg main context imports it once and `ui/panel/index.ui.js` imports it again, `count` exists in two copies. A value increased by clicking a button in the UI does not automatically change the copy in ToolPkg main.

To share state or invoke capabilities across contexts, explicitly use `ToolPkg.ipc`:

```javascript
// Top level of the script manifest.main points to
let enabled = false;

ToolPkg.ipc.on("demo.get_state", async function () {
  return { enabled };
});

ToolPkg.ipc.on("demo.set_enabled", async function (payload) {
  enabled = payload.enabled === true;
  return { enabled };
});

function registerToolPkg() {
  return true;
}

exports.registerToolPkg = registerToolPkg;
```

```javascript
// ui/panel/index.ui.js
async function loadState() {
  const state = await ToolPkg.ipc.call("demo.get_state");
  return state.enabled;
}

async function setEnabled(enabled) {
  await ToolPkg.ipc.call("demo.set_enabled", { enabled });
}
```

To call a specific runtime instance, you can pass a third argument:

```javascript
await ToolPkg.ipc.call(
  "demo.refresh_panel",
  { reason: "settings_changed" },
  { targetRuntime: "ui", targetContextKey: panelContextKey }
);
```

The basic semantics of `ToolPkg.ipc`:

- `ToolPkg.ipc.on(channel, handler)` registers a channel handler in the current context.
- `ToolPkg.ipc.call(channel, payload)` keeps its original semantics: a non-main context calls the same package's ToolPkg main; the main context calls a local handler.
- `ToolPkg.ipc.call(channel, payload, options)` can specify `targetRuntime` / `targetContextKey` to call a target runtime instance.
- `payload` and return values should use JSON-serializable data: strings, numbers, booleans, arrays, plain objects, and `null`.
- Objects are transferred by data copy, and do not retain reference identity, prototypes, method closures, or class instances.
- A call to a channel already registered in the same context goes directly into the local handler.
- When specifying a `ui`, `provider`, or `sandbox` target, an explicit `targetContextKey` must be provided; if the target does not exist, it fails directly with an error.

Decision criteria:

- Read-only constants, pure functions, text parsing: import directly.
- In-memory state, caches, current session state, and background task handles that need to be shared: put them in the ToolPkg main logic, and access them through `ToolPkg.ipc`.
- UI state that only serves the current UI display: put it in `ctx.useState` / `ctx.useMemo`.

#### 3.2.7 Resources

Resource files can be files of any type, such as images, archives, configuration files, and so on.

```json
{
  "key": "pc_agent_zip",
  "path": "resources/pc_agent/operit-pc-agent.zip",
  "mime": "application/zip"
}
```

Declaring a directory resource is also supported:

```json
{
  "key": "pc_agent_zip",
  "path": "resources/pc_agent/operit-pc-agent",
  "mime": "inode/directory"
}
```

| Field | Type | Required | Description |
|------|------|------|------|
| `key` | string | Yes | The resource's unique key, used to reference it in code |
| `path` | string | Yes | The resource file's path inside the ZIP package |
| `mime` | string | No | The resource's MIME type |

**Accessing resources**:
- In a subpackage script: access via the PackageManager API
- In a UI module: access via `ToolPkg.readResource(key)`

Directory resource notes:
- When `mime` is a directory type (such as `inode/directory`, `vnd.android.document/directory`), `ToolPkg.readResource(key)` first compresses that directory into a zip, then returns the temporary file path of that zip.
- If no `outputFileName` is explicitly passed, a directory resource automatically gets a `.zip` suffix appended by default.

**Package LOGO**:
- The top-level `logo` fills in the `key` of a **file** resource in `resources` (case-insensitive); it cannot be a directory resource.
- SVG, PNG, JPEG, and WebP are supported, identified by `mime` or file extension. Referencing a non-existent key, a directory resource, or another format causes package loading to fail.
- The LOGO is displayed in the host's extension list. When publishing to the marketplace, the publishing page reads the file pointed to by `manifest.logo` and uploads it as a separate Release asset together with the plugin package, with the file name `<plugin package asset name without extension>.logo.<svg|png|jpg|webp>`, and a single file no larger than 512 KiB.
- A package with no declared `logo` can still be published; the publishing page prompts to add one before submitting. Officially, every plugin is recommended to provide a LOGO.

#### 3.2.8 Workflow Templates

A ToolPkg can now register workflow templates directly through the `manifest`. After registration, the template appears in the host's current "Workflow -> Create from Template" entry point, and is also shown in the package management details popup.

Example:

```json
{
  "workflow_templates": [
    {
      "id": "quick_chat_workflow",
      "display_name": {
        "zh": "Quick Chat Workflow",
        "en": "Quick Chat Workflow"
      },
      "description": {
        "zh": "After manual triggering, automatically starts a chat and sends a guide message.",
        "en": "Starts a chat and sends a guidance message after a manual trigger."
      },
      "resource_key": "demo_workflow_template"
    }
  ]
}
```

Field descriptions:

| Field | Type | Required | Description |
|------|------|------|------|
| `id` | string | Yes | The template's unique identifier, which must be unique within the current ToolPkg |
| `display_name` | LocalizedText | No | The template display name |
| `description` | LocalizedText | No | The template description |
| `resource_key` | string | Yes | Points to a file resource in `resources` |

Requirements:
- `resource_key` must reference a file resource, not a directory resource
- The file content must be a `Workflow` JSON that the host can deserialize
- Nodes are recommended to keep `__type`, so they stay aligned stably with the host's current `kotlinx.serialization` structure

Import behavior:
- On host import, the workflow `id` is regenerated
- Execution statistics fields are reset
- After a successful import, it is stored as a formal `Workflow`

#### 3.2.9 Workspace Templates

A ToolPkg can also register workspace templates through the `manifest`. After registration, the template appears in the host's current "Workspace -> Create Default" entry point, and is also shown in the package management details popup.

Example:

```json
{
  "resources": [
    {
      "key": "demo_workspace_template",
      "path": "resources/workspaces/quick_start",
      "mime": "inode/directory"
    }
  ],
  "workspace_templates": [
    {
      "id": "quick_start_workspace",
      "display_name": {
        "zh": "Quick Start Workspace",
        "en": "Quick Start Workspace"
      },
      "description": {
        "zh": "Minimal workspace template containing .operit/config.json.",
        "en": "A minimal workspace template containing .operit/config.json."
      },
      "resource_key": "demo_workspace_template",
      "project_type": "template_try"
    }
  ]
}
```

Field descriptions:

| Field | Type | Required | Description |
|------|------|------|------|
| `id` | string | Yes | The template's unique identifier, which must be unique within the current ToolPkg |
| `display_name` | LocalizedText | No | The template display name |
| `description` | LocalizedText | No | The template description |
| `resource_key` | string | Yes | Points to a directory resource in `resources` |
| `project_type` | string | No | The project type label passed to the host UI for display |

Requirements:
- `resource_key` must reference a directory resource; a common `mime` can be written as `inode/directory` or `application/x-directory`
- The directory contents must contain `.operit/config.json`
- On host import, the whole directory is copied to the current chat's workspace directory

Recommended directory structure:

```text
resources/
  workspaces/
    quick_start/
      .operit/
        config.json
      README.md
      src/
        ...
```

For a reference implementation, find currently installed plugins via the VFS entry points provided in the [Plugin Creation Workflow](./PLUGIN_CREATION_WORKFLOW.md). Choose a package that actually declares `workflow_templates`, `workspace_templates`, or directory resources, and read its manifest and bundled source code; when there is no corresponding installed package, follow the format in this guide and the current type definitions.

## 4. Creating a ToolPkg

### 4.1 Manual Creation

**Step 1: Prepare the file structure**

```bash
my_toolpkg/
├── manifest.json
├── packages/
│   └── my_tool.js
├── ui/
│   └── my_ui/
│       └── index.ui.js
└── resources/
    └── icon.png
```

**Step 2: Write manifest.json**

Write the manifest file by referring to the example in Section 3.

**Step 3: Write the subpackage scripts**

Subpackage scripts must contain a `METADATA` block; see [SCRIPT_DEV_GUIDE.md](./SCRIPT_DEV_GUIDE.md).

**Step 4: Create a ToolPkg archive with the correct root directory**

Create a ZIP-format `.toolpkg` finished product through the unified file tool. The following parameters are verified VFS addresses, not unmapped terminal or local machine paths:

```typescript
// Both paths must be verified VFS addresses; the output stays outside the source.
await Tools.Files.zip(sourceVfsPath, artifactVfsPath, false);
```

The third argument, `false`, means the source directory itself is not kept as a top-level directory, ensuring that `manifest.json` or `manifest.hjson` is at the archive root directory. The archive contains the JavaScript, UI, and resources referenced by the manifest, while also keeping the TypeScript source code, tsconfig, and necessary development notes. The output file goes outside the source directory; check the finished product's extension and contents.

### 4.2 Built-in Resource Synchronization for the Main Repository

The following applies only to contributing to the main Operit repository; it is not a command shipped with the Skill after installation. Source code is located in `plugins/packages/buildin/` and `plugins/packages/external/`; the resource synchronization script is `plugins/tools/sync_plugin_packages.py`.

In the project's already configured Python virtual environment, run from the repository root:

```bash
# View the plan, do not write resources
python plugins/tools/sync_plugin_packages.py --source runtime --dry-run --no-hot-reload

# Build and sync built-in and external resources
python plugins/tools/sync_plugin_packages.py --source runtime --no-hot-reload
```

The synchronization script generates the current SDK types, processes source code according to each package's build contract, and updates `core/crates/runtime/application/assets/plugins/buildin/` and `external/`. This step serves application resource building; it is not the same as installing a plugin into a running application. Standalone plugin projects generate their finished products according to their own build contracts, then install them with `package import`.

## 5. Subpackage Script Development

### 5.1 Basic Structure

A subpackage script must follow the standard script format, containing a `METADATA` block:

```javascript
/* METADATA
{
    "name": "windows_control",
    "api_version": "2.0.1",
    "description": {
        "zh": "Control a Windows computer through Operit PC Agent over HTTP",
        "en": "Control a Windows PC through Operit PC Agent over HTTP"
    },
    "enabledByDefault": false,
    "env": [
        {
            "name": "WINDOWS_AGENT_BASE_URL",
            "description": {
                "zh": "Operit PC Agent address",
                "en": "Operit PC Agent URL"
            },
            "required": true
        }
    ],
    "tools": [
        {
            "name": "windows_exec",
            "description": {
                "zh": "Execute a command on Windows",
                "en": "Execute commands on Windows"
            },
            "parameters": [
                {
                    "name": "command",
                    "description": {
                        "zh": "Command to execute",
                        "en": "Command to execute"
                    },
                    "type": "string",
                    "required": true
                }
            ]
        }
    ]
}
*/

/// <reference path="../../types/v201/index.d.ts" />

const WindowsControl = (function () {
    async function wrap(func, params) {
        try {
            const result = await func(params);
            complete(result);
        } catch (error) {
            complete({ success: false, message: error.message });
        }
    }

    async function windows_exec(params) {
        const { command } = params;
        // Implementation logic...
        return { success: true, output: "..." };
    }

    return {
        windows_exec: (params) => wrap(windows_exec, params),
    };
})();

exports.windows_exec = WindowsControl.windows_exec;
```

### 5.2 Multilingual Support

All text fields in a subpackage script's `METADATA` support multiple languages:

- `description`: the package description
- `tools[].description`: tool descriptions
- `tools[].parameters[].description`: parameter descriptions
- `env[].description`: environment variable descriptions

### 5.3 Environment Variables

A subpackage can declare the environment variables it needs:

```json
"env": [
    {
        "name": "API_KEY",
        "description": { "zh": "API Key", "en": "API Key" },
        "required": true
    },
    {
        "name": "TIMEOUT",
        "description": { "zh": "Timeout", "en": "Timeout" },
        "required": false,
        "defaultValue": "30000"
    }
]
```

### 5.4 Java / Kotlin Bridge Return Values and Automatic Type Conversion

This section only applies to a host that already provides the Java Bridge; it does not mean every host has Java or Android classes.

If a subpackage uses the `Java.type(...)` / `Java.xxx.yyy` bridge, the most important thing to remember is:

- **The bridge automatically normalizes many Java types into commonly used JS structures.**

Especially for the following return values, do not write them using the Java container APIs any more:

| Java / Kotlin Return Value | How It Is Actually Used on the JS Side |
|------|------|
| `List` / `Set` / other `Iterable` | Use as an ordinary array: `length`, indexing, `map/filter` |
| Java arrays / `JSONArray` | Use as an ordinary array |
| `Map` / `JSONObject` | Use as an ordinary object |
| `String` / `char` | Use as a string |
| A `CharSequence` value returned by a Java method | Can be used as a string |
| `Enum` / `Class<?>` | Use as a string |
| Ordinary Java / Kotlin objects | Use as a Java instance proxy; methods can still be called and fields read/written |

A typical mistake:

```javascript
const items = someJavaApi.listSomething();

items.size(); // Do not write it this way
items.get(0); // Do not write it this way

items.length; // Correct
items[0];     // Correct
```

Conversely, when JS passes values to Java / Kotlin, an automatic adaptation pass also happens:

- A JS array can automatically convert to a Java array / `Collection` / `JSONArray`
- A plain object can automatically convert to a `Map` / `JSONObject`
- A plain object or a `Java.implement(...)` result can automatically convert to an interface proxy when the target is an interface
- A Java instance proxy is automatically restored to the original Java object

Additional recommendations:

- The table above describes the normalization result for **Java/Kotlin method return values**; if you yourself do `new Java.java.lang.StringBuilder()` or `new Java.java.util.ArrayList()`, what you get is still a Java instance proxy.
- For a Java instance proxy, the `obj.method()` syntactic sugar is recommended by default; the runtime prioritizes interpreting instance members as methods.
- `obj.call('method', ...)` is still usable, but mainly for the rare cases of field/method name conflicts or debugging scenarios.
- JS callbacks from `Java.implement(...)` return to the QuickJS runtime thread for execution; this is not the same as actually moving JS logic onto a Java child thread.

For the calling signatures, see the Skill's `types/v201/java-bridge.d.ts`. The Java/Kotlin Bridge requires the corresponding host support; it is not a cross-platform file, network, or terminal interface.

## 6. UI Module Development

### 6.1 Introduction to Compose DSL

Compose DSL is a JavaScript-based declarative UI framework, inspired by Jetpack Compose.

UI modules are distributed as ordinary, readable CommonJS JavaScript, keeping `ctx.UI.*` declarations, business functions, and event callbacks. TypeScript only needs to be converted into this JS; Compose compilation and caching are the runtime's responsibility. Do not use Compose internal precompiled artifacts as plugin examples or as the entry point for user editing; after users modify the JS, repackage and import it following the plugin update flow.

**Features**:
- Declarative syntax
- Component-based design
- State management
- Event handling

### 6.2 Basic Example

```javascript
/// <reference path="../../types/v201/index.d.ts" />

function Screen(ctx) {
    // State management
    const [url, setUrl] = ctx.useState('url', '');
    const [token, setToken] = ctx.useState('token', '');

    // Event handling
    async function handleConnect() {
        const result = await ctx.callTool('windows_control:windows_test_connection', {
            base_url: url,
            token: token
        });

        if (result.success) {
            await ctx.showToast('Connection succeeded!');
        } else {
            await ctx.showToast('Connection failed: ' + result.error);
        }
    }

    // UI layout
    return ctx.UI.Column({ padding: 16 }, [
        ctx.UI.Text({ text: 'Windows Agent settings', fontSize: 20, bold: true }),
        ctx.UI.Spacer({ height: 16 }),

        ctx.UI.TextField({
            value: url,
            onValueChange: setUrl,
            label: 'Agent address',
            placeholder: 'http://192.168.1.8:58321'
        }),
        ctx.UI.Spacer({ height: 8 }),

        ctx.UI.TextField({
            value: token,
            onValueChange: setToken,
            label: 'Token',
            placeholder: 'Enter Token'
        }),
        ctx.UI.Spacer({ height: 16 }),

        ctx.UI.Button({
            text: 'Test connection',
            onClick: handleConnect
        })
    ]);
}

exports.default = Screen;
```

### 6.3 Available Components

#### Layout Components
- `Column`: vertical layout
- `Row`: horizontal layout
- `Box`: container
- `Spacer`: spacing
- `LazyColumn`: scrollable list

#### Basic Components
- `Text`: text
- `TextField`: text input field
- `Button`: button
- `IconButton`: icon button
- `Switch`: switch
- `Checkbox`: checkbox
- `Card`: card
- `Icon`: icon
- `AiChat`: an embeddable AI chat control without a workspace
- `AdaptiveSidePanel`: an adaptive side control with a draggable split pane on wide screens and an overlay on phones

#### Host Mounting and Embedding

`surface: "app_bar"` renders a navigation entry as an icon button in the host top bar. An entry can declare `action` to execute a main script function, or declare `route` to open a registered page.

`AdaptiveSidePanel` uses `content` as the main content and `side` as the sidebar content; `open` and `onOpenChanged` are managed by plugin state. `AiChat` provides the message list and input area of the current main chat runtime, without a workspace.

```javascript
function Screen(ctx) {
    const [sideOpen, setSideOpen] = ctx.useState('sideOpen', true);

    return ctx.UI.AdaptiveSidePanel({
        open: sideOpen,
        onOpenChanged: setSideOpen,
        side: ctx.UI.Column({ padding: 16 }, [
            ctx.UI.Text({ text: 'Plugin side panel' })
        ])
    }, ctx.UI.AiChat());
}

exports.default = Screen;
```

#### Progress Components
- `LinearProgressIndicator`: linear progress bar
- `CircularProgressIndicator`: circular progress bar

### 6.4 Context API

UI modules access various features through the `ctx` object:

#### State Management
```javascript
const [value, setValue] = ctx.useState('key', initialValue);
const memoValue = ctx.useMemo('key', () => computeValue(), [deps]);
```

#### Tool Calls
```javascript
const result = await ctx.callTool('package:tool_name', { param: value });
```

#### Environment Variables
```javascript
const apiKey = ctx.getEnv('API_KEY');
await ctx.setEnv('API_KEY', 'new_value');
await ctx.setEnvs({ API_KEY: 'value1', TOKEN: 'value2' });
```

#### Resource Access
```javascript
const filePath = await ToolPkg.readResource('resource_key');
```

#### Package Management
```javascript
const isImported = await ctx.isPackageImported('package_name');
await ctx.importPackage('package_name');
await ctx.removePackage('package_name');
await ctx.usePackage('package_name');
const packages = await ctx.listImportedPackages();
```

#### Tool Name Resolution
```javascript
const toolName = await ctx.resolveToolName({
    packageName: 'my_package',
    subpackageId: 'my_subpackage',
    toolName: 'my_tool',
    preferImported: true
});
```

#### UI Interaction
```javascript
await ctx.showToast('Message content');
const routes = ctx.listRoutes?.() ?? [];
const hostRoutes = ctx.getHostRoutes?.() ?? [];
await ctx.navigate('native.settings', {});
ctx.reportError(error);
```

`ctx.navigate(route, args?)` now triggers a real route navigation.
`ctx.listRoutes()` returns the list of currently navigable routes (including fields such as `routeId` and `runtime`).
`ctx.getHostRoutes()` returns only the host's Native routes, making it easy for a plugin to explicitly discover the available native pages.
The Native route ID naming rule is: `native.<Screen object name in snake_case>`, for example `Screen.Toolbox -> native.toolbox`.

#### File Selection

`ctx.openFilePicker(options?)` only uses `picker` to specify the selection source. When no `picker` is passed, the document picker opens.

```javascript
const images = await ctx.openFilePicker({
    picker: 'photo',
    allowMultiple: true
});
```

- `document`: accepts any file, and supports `allowMultiple`.
- `photo`, `video`, `media`: restricted to images, videos, and images plus videos respectively, and support `allowMultiple`.

This API uses the file pickers of each platform on Android, iOS, Linux, macOS, Windows, Web, and OpenHarmony through Flutter `file_selector`. Options that do not apply to that `picker` fail directly with an error. The result provides a platform file path or a browser object URL.

#### File Saving

`ctx.saveFile(options)` hands UTF-8 text to the host's cross-platform file saving service, and the user chooses the location in the system save dialog.

```javascript
const saved = await ctx.saveFile({
    suggestedName: 'character.json',
    content: characterJson,
    mimeType: 'application/json',
    extensions: ['json']
});
if (saved.cancelled) return;
```

`suggestedName` is a file name and cannot contain a directory; `extensions` are written without the dot. Only after the file has been saved successfully does it return `cancelled: false`. If the user cancels, it returns `cancelled: true` and `path: null`; if saving fails, the Promise is rejected directly. The plugin does not need to get or write to the target VFS path.

Compatibility notes:

- `ToolPkg.registerToolboxUiModule(...)` is still retained.
- The host internally maps it automatically to:
  - Registering a `compose_dsl` UI route
  - Automatically mounting a `toolbox` navigation entry
- The old interface does not automatically create a main sidebar plugin entry; if a main sidebar plugin entry is needed, additionally call `ToolPkg.registerNavigationEntry(...)` and use `surface: "main_sidebar_plugins"`.

#### Other
```javascript
const locale = getLang(); // 'zh' or 'en'
const text = ctx.formatTemplate('Hello {name}!', { name: 'World' });
const packageName = ctx.getCurrentPackageName();
const toolPkgId = ctx.getCurrentToolPkgId();
const moduleId = ctx.getCurrentUiModuleId();
const spec = ctx.getModuleSpec();
```

## 7. Resource File Management

### 7.1 Adding Resources

Declare resources in `manifest.json`:

```json
"resources": [
    {
        "key": "icon",
        "path": "resources/icon.png",
        "mime": "image/png"
    },
    {
        "key": "config",
        "path": "resources/config.json",
        "mime": "application/json"
    }
]
```

### 7.2 Accessing Resources

**In a UI module**:
```javascript
const iconPath = await ToolPkg.readResource('icon');
// iconPath is the resource file temporary path on the device
```

If `icon` corresponds to a directory resource, the return value is the zip file path temporarily generated at runtime.

**In a subpackage script**: check the `ToolPkg` interfaces allowed in that execution context in this Skill's `types/v201/toolpkg.d.ts`; do not assume all contexts share the main entry point's global state.

## 8. Deployment and Distribution

### 8.1 Built-in Packages

When contributing to the main project, generate the resources in `core/crates/runtime/application/assets/plugins/buildin/` and `external/` through the synchronization script in Section 4.2. The application build embeds these resources; built-in resource synchronization is not a runtime installation command.

### 8.2 External Packages

Users can select "Import Package" in package management and choose a finished product file. AI or a script can execute it through the current core command:

```json
["package", "import", "<artifact_host_path>"]
["package", "enable", "<package_id>"]
["package", "list"]
```

The path must actually be readable by the current runtime's FileSystemHost; do not specify an application private directory or a storage directory of a particular platform. Check the import result, the real enabled status, and the corresponding application scenario. An ordinary local external `.toolpkg` can be updated by directly re-importing it under the same ID; for the flow, see [Plugin Creation Workflow, Section 5](./PLUGIN_CREATION_WORKFLOW.md#5-modifications-and-updates-under-the-same-id).

An update keeps the original configuration, installation location, and enabled status of existing members, with newly added subpackages disabled by default. Name conflicts with other containers, standalone packages, or subpackages are still rejected; when a fixed installation scope conflicts with an existing scope, it cannot be updated. Built-in, marketplace, and app-bundled packages continue to use their own existing flows. A normal update does not first run `package delete`; explicit uninstallation still deletes an ordinary local installation's configuration under the existing rules.

### 8.3 Version Management

Semantic version numbers are recommended:
- `MAJOR.MINOR.PATCH` (such as `1.2.3`)
- MAJOR: incompatible API changes
- MINOR: backward-compatible feature additions
- PATCH: backward-compatible bug fixes

## 9. Best Practices

### 9.1 Naming Conventions

- **toolpkg_id**: use the reverse-domain format, such as `com.operit.windows_bundle`
- **subpackage id**: use lowercase letters and underscores, such as `windows_control`
- **resource key**: use lowercase letters and underscores, such as `pc_agent_zip`
- **ui_module id**: use lowercase letters and underscores, such as `windows_setup`

### 9.2 File Organization

```
my_toolpkg/
├── manifest.json              # Manifest file
├── packages/                  # Subpackage directory
│   ├── tool1.js
│   └── tool2.js
├── ui/                        # UI module directory
│   ├── setup/
│   │   └── index.ui.js
│   └── dashboard/
│       └── index.ui.js
├── resources/                 # Resource directory
│   ├── images/
│   │   └── icon.png
│   └── data/
│       └── config.json
└── i18n/                      # Internationalization directory (optional)
    ├── zh-CN.js
    └── en-US.js
```

### 9.3 Multilingual Support

- All user-facing text should provide multilingual versions
- Provide at least Chinese (`zh`) and English (`en`)
- Use the `default` key as the default text

### 9.4 Resource Optimization

- Compress images and other resource files
- Avoid including unnecessary files
- Use suitable MIME types

### 9.5 Error Handling

- Use `try-catch` in subpackage scripts to catch errors
- Use `ctx.reportError()` in UI modules to report errors
- Provide clear error messages

### 9.6 Testing

- Test all subpackage scripts before packaging
- Test the various interaction scenarios of UI modules
- Verify that resource files can be accessed correctly
- Test multilingual switching

## 10. Troubleshooting

### 10.1 Common Problems

**Problem 1: A package cannot be imported**
- Check whether the `manifest.json` format is correct
- Confirm whether `toolpkg_id` is unique
- Verify that the ZIP file structure is correct

**Problem 2: A subpackage cannot be loaded**
- Check whether the `entry` path is correct
- Confirm that the script file contains a valid `METADATA`
- Check the application logs for detailed error information

**Problem 3: A resource cannot be accessed**
- Check whether the resource `key` is correct
- Confirm that the resource `path` exists in the ZIP
- Verify that the resource file is not corrupted

**Problem 4: A UI module is not displayed**
- Check whether `main.js` exports `registerToolPkg`
- Check whether `ToolPkg.registerToolboxUiModule(...)` was called
- Confirm that the `runtime` type is correct
- Confirm that `screen` is passed an imported module function (for example `const ui = require(...).default`)
- Verify that the UI script syntax is correct

**Problem 5: Registering a command/hook reports `requires an exported ToolPkg function reference`**
- Cause: the handler function passed to `function` was not exported from the module (a local function that was not exported, or an inline arrow function, was passed).
- Fix: export the handler function first, then pass in that exported reference:
  ```javascript
  function onHello(event) { return { stdout: "hi" }; }
  exports.onHello = onHello;
  ToolPkg.registerCoreCommand({ id: "hello", name: "hello", function: onHello });
  ```
- Arrow functions likewise must be exported first (`exports.onHello = (event) => { ... }`) and then passed in.

### 10.2 Debugging Tips

1. Verify that the archive root directory contains the manifest, and that every entry, resource, and module file in the manifest exists. Parse the JSON/HJSON and check the API version; do not mistakenly pack the outer directory into the archive.
2. After importing, look at the actual results of `package show` and `package list`, and check the tool names against the real enabled status.
3. Use `["log", "package"]`, `["log", "show"]`, and `["log", "path"]` to view the current runtime logs; do not rely on a log command from a particular platform.
4. Isolate uncertain tool logic into a minimal test package, and verify it through the formal import and execution entry points. Keep the original error in the logs; do not claim success by guessing a string.

### 10.3 Same-ID Iterative Testing

An ordinary local external `.toolpkg` can be updated in place using the same `package import` command; this does not provide arbitrary same-name package overwriting or generic hot updating. For the complete steps, see the [Current-Version Plugin Creation Workflow](./PLUGIN_CREATION_WORKFLOW.md#5-modifications-and-updates-under-the-same-id):

1. Complete the new finished product's build and archive verification, and save the source code and the old finished products that need to be kept.
2. Check the existing installation location, and the names and enabled status of the container and subpackages, and obtain update authorization.
3. Run `package import` directly, and check the new version's import result; if it fails, check the old version's rollback result, keep the error, and do not automatically delete and reinstall.
4. Confirm that the original configuration, installation location, and existing member status are kept, that newly added subpackages are still disabled, and then test again in the corresponding application scenarios.

A ToolPkg involves main, subpackage, UI, hook, provider, and other contexts; executing a single function once cannot replace installation and scenario verification. If an error occurs at any step, stop and locate it; do not change the package id or automatically run another installation flow.

## 11. Consulting Installed Plugins on Demand

This kit does not copy plugin examples or maintain an archive file index. AI lists the plugins the user has installed itself from `/operitapp/data/extensions/device/packages/` and `/operitapp/data/extensions/space/packages/`, and reads the ToolPkg caches already present in `/operitapp/data/cache/toolpkg/` as needed. A cache may not exist or may be stale, so it should be checked against the actual installed files and must not be treated as a complete installation list.

When an archive needs to be viewed and there is no readable cache, extract only the selected `.toolpkg` into a separate temporary directory; do not overwrite the runtime cache or bulk-extract other packages. Determine the build method from the manifest, `package.json`, and source code actually bundled with the selected plugin; when a finished product does not bundle source code, state that clearly, and do not treat it as a complete development project. For the complete steps, see the [Plugin Creation Workflow](./PLUGIN_CREATION_WORKFLOW.md).

## 12. References

The installed Skill can be read directly:

- [Current-Version Plugin Creation Workflow](./PLUGIN_CREATION_WORKFLOW.md): environment verification, first installation, same-ID updates, testing, and publishing.
- [Script Development Guide](./SCRIPT_DEV_GUIDE.md): metadata, tool interfaces, and TypeScript project configuration.
- The Skill's `types/v201/toolpkg.d.ts`, `types/v201/compose-dsl.d.ts`, and other `types/v201/*.d.ts`: the current public interfaces.

When contributing to the main project, the corresponding Rust source code is located at:

- `core/crates/command/core/src/commands/package.rs`: package commands.
- `core/crates/tool/services/src/tools/packTool/RuntimePackageManager.rs`: runtime package management.
- `core/crates/plugin/sdk/src/toolpkg/ToolPkgParser.rs`: ToolPkg parsing.
- `core/crates/runtime/application/build.rs`: resource embedding for built-in packages and Skill attachments.

## 13. Changelog

### v1.0.0 (2024-02-14)
- Initial version
- Support for subpackages, UI modules, and resource files
- Multilingual support
- Provides the Compose DSL UI framework


## Desktop Widgets and General Floating Windows

`ToolPkg.registerDesktopWidget` is the desktop widget registration interface. Desktop pets and other real-time floating tools use the separate `ToolPkg.ui.floatingWindows` window control interface, with content reusing already registered Compose UI routes. For methods, platform capabilities, permissions, and lifecycle, see [General Floating Windows](../FLOATING_WINDOWS.md).

The tool approval UI can use `ToolPkg.registerToolPermissionHook({ id, function })` to listen for
`requests_changed` and read `event.eventPayload.requests` directly; it can also use
`ToolPkg.toolPermissions.list()`, which is independent of the UI, to query the current pending approval requests.
When the user clicks, call `ToolPkg.toolPermissions.respond(chatId, requestId, result)`,
where `result` is `allow`, `deny`, or `allow_session`; a continuing approval takes effect within the current runtime run scope.
An approval plugin must be enabled and have registered that hook. Chat cards and plugins share requests, and after the first successful handling they are removed in sync,
with cancellation and timeout notified the same way. For the complete contract, see [Tool Approval Presentation Interface](../TOOL_PERMISSIONS.md).
