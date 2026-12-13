# Script Development Guide

## 1. Introduction

This document aims to provide developers with a comprehensive guide to writing, building, and maintaining automation scripts. **These scripts are intended to serve as powerful tools that are imported into the Operit AI assistant and invoked by AI according to user instructions, greatly extending the application's functional boundaries.** These scripts are based on a powerful framework that provides a series of tools for device control, UI automation, network requests, and file operations.

Scripts are mainly written in **TypeScript** to take advantage of its powerful type system, but native JavaScript (ES6+) can also be used.

## ToolPkg API Version and Cross-Platform Requirements

The ToolPkg API versions supported by Operit2 are `2.0.0` and `2.0.1`; loading support for `1.0.0` and `1.0.1` is incomplete. Operit1 fully supports ToolPkg API `1.0.0` and `1.0.1`, which are mainly aimed at Android and are the older API form.

When creating a plugin in Operit2, explicitly fill in `"api_version": "2.0.1"`: for a ToolPkg it goes in the manifest, and for a standalone script package it goes in the `METADATA` root object (for JSON/HJSON script packages, in the metadata root object). The interfaces are governed by the current version of the types shipped with the Operit Plugin Development Kit. A script package or ToolPkg that omits this field is parsed and executed under the `1.0.0` compatibility contract throughout; explicit declarations of `1.0.0`, `1.0.1`, `2.0.0`, and `2.0.1` are supported, and other versions or non-string values are rejected. Subpackages inside a ToolPkg use the version of their manifest. Changing only the version number does not count as having finished migrating an old Android plugin; the actual interfaces and platform behavior need to be checked.

ToolPkg API `2.0.0` is aimed at multi-platform development, and almost all public interfaces provide cross-platform compatibility through unified host capabilities. For ordinary features, just use the current version's interfaces directly; there is no need to implement them again for each platform. Authors still need to pay attention to cross-platform compatibility: when they encounter a platform-specific interface, they should state its applicable scope clearly, and consider and verify installation, UI, and core functionality on other platforms; a capability specific to one platform must not be treated as an interface available on all platforms.

## 2. Quick Start

**📝 The simplest way: write JavaScript directly**

If you just want to write a script quickly and do not want to configure any environment, you can create a `.js` file directly and write JavaScript code. There is no need to install TypeScript and no need to compile; only a text editor is needed. Refer to the code structure in Chapter 4, "Script Structure", and remove the type annotations.

**The development environment and marketplace publishing are two separate matters:**

*   **Developing in the Operit project**: suitable for modifying the main project, built-in examples, or host capabilities.
*   **Maintaining a standalone plugin project**: suitable for authors who need to maintain source code, build scripts, versions, and Git history over the long term.

Whichever development environment is used, marketplace publishing can choose either to upload the current local package directly, or to reference an asset already uploaded in the author's own GitHub Release.

---

## Publishing to the Plugin Marketplace

Marketplace publishing supports two routes, which correspond to different maintenance approaches:

1. **Publish a local plugin directly**: select the currently built script package or `.toolpkg`, choose "Publish a local plugin directly" on the publishing page, fill in the marketplace details, and submit. This route only requires completing the build and checking of the current package; Operit creates or updates a Release in the `OperitForge` repository under the current GitHub account, to hold that published asset.
2. **Reference a GitHub Release asset**: suitable for authors who maintain a standalone plugin repository over the long term. First build the plugin in your own repository, organize the commits and tag, create a GitHub Release, and upload the final asset; then in Operit select the same local plugin, choose "Reference a GitHub Release asset", fill in the repository link, and select the Release and asset name.

When referencing a Release, Operit downloads the selected asset and compares its SHA-256 with the current local plugin; the marketplace service also confirms that the creator of that Release is the GitHub account currently logged in to Operit. The Release body is the author's own version notes, and does not need an Operit proof, signature text, or other platform-specific content added.

When the user only wants to complete publishing the current version, AI only needs to help build the final package and guide them through using the publishing page. When the standalone repository route is chosen, AI should keep helping maintain the source code, manifest, build scripts, dependency list, `.gitignore`, README, license, commits, and Releases. A public repository can be shared independently, collaborated on, and starred; the marketplace entry is only an additional distribution entry point, and the degree of publicity and the license must be decided by the author.

---

### 2.1. The Current-Version Development Entry Point

Starting from "Quickly create your plugin" in package management, the application prepares the Operit Plugin Development Kit and operit_editor, and fills the requirement into a chat draft. After the user sends the draft, AI collaborates with the user on development; it is not the button automatically generating or installing a finished product.

First read the [Current-Version Plugin Creation Workflow](./PLUGIN_CREATION_WORKFLOW.md). Read the real Skill directory via `["skill", "show", "PackageBuilder"]`, check the terminal host and writable file locations, and determine `<dev_root>`. All platforms use the existing host APIs; do not pin the work to the download directory of a particular platform.

A standalone plugin project goes in `<dev_root>/<package_id>/`; copy the Skill's `types/` in full to `<dev_root>/types/`. When contributing to the main Operit project, script source code is located in `plugins/packages/buildin/` or `plugins/packages/external/`; do not treat the example copies inside the Skill as packages the application has already installed.

### 2.2. TypeScript Project Configuration

After confirming that the current terminal has a usable Node.js, package manager, and TypeScript compiler, declare the development dependencies and build command in the package project. Installing development dependencies only affects the project build; it does not inject Node.js modules into QuickJS.

```json
{
  "private": true,
  "scripts": {
    "build": "tsc -p tsconfig.json"
  },
  "devDependencies": {
    "typescript": "^5.0.0"
  }
}
```

The `tsconfig.json` example applies to the following structure: `<dev_root>/types/` and `<dev_root>/<package_id>/src/`. For a ToolPkg, the main, subpackage, UI, and other compilation entry points go under `src/` as the project requires, and the manifest paths correspond to the artifacts in `dist/`.

```json
{
  "compilerOptions": {
    "target": "es2020",
    "module": "commonjs",
    "lib": ["es2020"],
    "rootDir": "src",
    "outDir": "dist",
    "moduleResolution": "node",
    "strict": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "typeRoots": ["../types"]
  },
  "include": ["src/**/*.ts", "../types/v201/**/*.d.ts"],
  "exclude": ["node_modules", "dist"]
}
```

- CommonJS corresponds to the current runtime module loading method; do not treat the Node.js used at build time as the script execution host.
- `lib` does not bring in the browser DOM; the global `Tools`, `console`, and other declarations are provided by the types shipped with the Skill.
- `include` brings in the complete platform declarations. The relative path for the triple-slash reference inside `src/` is `../../types/v201/index.d.ts`.
- After confirming that a real compiler is available, run the build command declared by the project, for example `npm run build`. Check the exit code and the `dist/` files; do not claim the build succeeded merely because the command was submitted.

### 2.3. Installing and Executing the First Package

Write `METADATA` and the exported functions in `<dev_root>/<package_id>/src/my_new_script.ts` as described in Chapter 4, and build to get `dist/my_new_script.js`. A single-file JS package is imported directly as its compiled finished product; a ToolPkg is imported after being packaged according to the format guide.

The following are argument arrays for the system tool `execute_cli_command`; the paths must be replaced with the real finished-product paths readable by the current runtime FileSystemHost:

```json
["package", "import", "<artifact_host_path>"]
["package", "enable", "MyNewScript"]
["package", "list"]
["package", "show", "MyNewScript"]
["package", "exec", "MyNewScript:hello_world", "{\"name\":\"World\"}"]
["log", "package"]
```

The names and exported functions come from the example in Chapter 4. In a real project, use the names returned by the import result and `package show`. Check the real enabled status in `package list` and the content returned by execution. Standalone scripts still reject re-import under the same name; for an ordinary local `.toolpkg`, same-ID updates are done by completing an explicitly authorized import and verification as described in [Creation Workflow, Section 5](./PLUGIN_CREATION_WORKFLOW.md#5-modifications-and-updates-under-the-same-id).

## 3. Core Concepts

Before you start writing scripts, it is very important to understand the following core concepts:

### 3.1. Script Metadata (METADATA)

Every script file must begin with a `/* METADATA ... */` comment block. This block defines the script's name, description, category, and most importantly, the tools it provides. **This metadata block is the only way Operit AI understands and invokes the functionality you write. AI parses the information in `METADATA` and presents it to the large language model (LLM) as available "tools", making it possible to execute complex scripts through natural-language instructions.**

**Example:** (a sketch of the metadata structure; for the actual plugin implementation, consult the currently installed packages via the VFS paths in the creation workflow)

```typescript
/*
METADATA
{
    "name": "Automatic_bilibili_assistant",
    "api_version": "2.0.1",
    "display_name": {
        "zh": "Bilibili smart assistant",
        "en": "Bilibili Assistant"
    },
    "description": "Advanced Bilibili smart assistant that interacts with the Bilibili app through UI automation...",
    "author": ["Operit Team"],
    "category": "UI_AUTOMATION",
    "env": ["BILIBILI_SESSDATA"],
    "tools": [
        {
            "name": "search_video",
            "description": "Search video content on Bilibili",
            "parameters": [
                {
                    "name": "keyword",
                    "description": "Search keywords",
                    "type": "string",
                    "required": true
                },
                // ... more parameters
            ]
        },
        // ... more tools
    ]
}
*/
```

-   `name`: the script's unique identifier.
-   `api_version`: the script package API contract version. For a new script package, fill in `"2.0.1"`; when omitted it defaults to `"1.0.0"` and enables the v1 compatibility adapter. Do not confuse it with the plugin's own release version.
-   `display_name`: (optional, recommended) the name used for display in the UI. It does not affect the script ID; the script ID is still determined by `name`. It supports a string or a multilingual object (see 3.1.2).
-   `description`: a detailed description of the script's functionality.
-   `author`: (optional) author information, supporting a single string or an array of strings.
-   `category`: (optional) the script category, used for grouping and retrieval in the tool list. When not filled in or empty, the system automatically categorizes it as `Other` (see 3.1.3).
-   `env`: (optional) an array of strings declaring the names of the environment variables the script/package depends on at runtime, for example various API keys. The application displays corresponding input items in the "Environment Configuration" UI based on the keys listed here, and checks before activating the package whether those variables have already been configured.
-   `tools`: an array defining all the tools (functions) the script exposes for external calls.
    -   `name`: the tool's function name.
    -   `description`: a description of the tool's functionality.
    -   `parameters`: the list of parameters the tool accepts; each parameter should define `name`, `description`, `type`, and `required`.
    -   `advice`: (optional) marks a tool as "advice/instructions only" (such as usage_advice / workflow_guide).
        -   When `advice: true`, the tool does not require a same-named function implementation in the script.
        -   Applies to pure advice/rule-description scenarios; at runtime the "tool does not exist" check is skipped.

### 3.1.1. Dynamic Tool Sets: `states`

When the same script needs to expose different tool sets under different device capabilities/permission levels (or the same-named tool needs different descriptions/parameter constraints), you can use the `states` field in `METADATA`.

`states` is an array, and each element is a "state". The system evaluates each state's `condition` in order according to the runtime capabilities, and selects and activates the first state whose condition is `true`.

#### State Structure

-   `id`: the state ID (string), used on the script side to identify the current state.
-   `condition`: a condition expression (string), using a "JS-like" boolean expression syntax.
-   `inheritTools`: whether to inherit the top-level `tools` (boolean).
-   `excludeTools`: a list of tool names to exclude from the inherited tools (string array).
-   `tools`: the list of tools additionally provided by this state (same element structure as `tools`). If a tool has the same name as an inherited tool, it overrides that definition.

#### Selection Rules

-   If `states` is empty: use the top-level `tools`.
-   If `states` is non-empty: look from top to bottom for the first state whose `condition` is satisfied.
    -   If no match is found: fall back to the top-level `tools`.

#### Merging Rules

-   When `inheritTools=true`: start from the top-level `tools` as the base.
-   First apply `excludeTools` to remove the specified tools.
-   Then merge in the state's `tools` (same name overrides, different name adds).

#### Condition Syntax (Summary)

-   Literals: `true` / `false` / `null`
-   Logic: `!` / `&&` / `||`
-   Comparison: `==` / `!=` / `>` / `>=` / `<` / `<=`
-   Membership test: `in` (example: `android.permission_level in ['ADMIN','ROOT']`)
-   Parentheses: `(...)`
-   Array literals: `[...]`

#### Available Capability Keys (Built In)

-   `platform.name`: the name of the current platform (such as `windows` / `linux` / `android` / `macos`)
-   `platform.windows`: whether the current platform is Windows (boolean)
-   `platform.linux`: whether the current platform is Linux (boolean)
-   `platform.android`: whether the current platform is Android (boolean)
-   `platform.macos`: whether the current platform is macOS (boolean)
-   `platform.ios`: whether the current platform is iOS (boolean)
-   `ui.virtual_display`: whether virtual screen capability is available (boolean)
-   `android.permission_level`: the permission level (enum, participating in comparisons as a string)
-   `android.shizuku_available`: whether Shizuku is available (boolean)
-   `ui.shower_display`: whether the Shower virtual screen is available (boolean)

#### Getting the Current State on the Script Side

At runtime, the global function `getState(): string` is provided to the script environment, returning the `id` of the currently active state.

#### Getting the Current Language on the Script Side

At runtime, the global function `getLang(): string` is provided to the script environment, returning the language code currently in use (such as `zh` / `en`). If the language is unavailable, it returns `en`.

### 3.1.2. Bilingual/Multilingual Text Fields (LocalizedText)

In `METADATA`, the following text fields all support two forms, a "single-language string" or a "multilingual object":

-   Package level: `display_name`
-   Package level: `description`
-   Tool level: `tools[].description`
-   Parameter level: `tools[].parameters[].description`
-   Environment variables (when using the object form of env declarations): `env[].description`

#### The Two Forms

1) **Single language (string)**

```json
"description": "A short description"
```

2) **Bilingual/multilingual (object)**

```json
"description": {
  "zh": "Chinese description",
  "en": "English description",
  "default": "Fallback description"
}
```

#### Language Key Selection and Fallback

At runtime, the choice is made according to the system language, with roughly this priority:

-   First match the full language tag (such as `zh-CN`, `en-US`, including case variants)
-   Then match the language code (such as `zh`, `en`)
-   Then fall back to `default`
-   If still no match, fall back to any one value in the object

#### Example (Package/Tool/Parameter/Environment Variable Bilingual at the Same Time)

```typescript
/*
METADATA
{
  "name": "MyBilingualPackage",
  "api_version": "2.0.1",
  "category": "Utility",
  "display_name": {
    "zh": "Bilingual example package",
    "en": "Bilingual Demo Package",
    "default": "Bilingual Demo Package"
  },
  "description": {
    "zh": "Demonstrates bilingual metadata",
    "en": "Bilingual metadata demo",
    "default": "Bilingual metadata demo"
  },
  "env": [
    {
      "name": "MY_API_KEY",
      "description": {
        "zh": "Key used to access an API",
        "en": "API key for accessing a service",
        "default": "API key"
      },
      "required": true
    }
  ],
  "tools": [
    {
      "name": "hello",
      "description": {
        "zh": "Greet a specified person",
        "en": "Say hello to someone",
        "default": "Say hello"
      },
      "parameters": [
        {
          "name": "name",
          "description": {
            "zh": "Name of the person to greet",
            "en": "Name to greet",
            "default": "Name"
          },
          "type": "string",
          "required": true
        }
      ]
    }
  ]
}
*/
```

### 3.1.3. The `category` Field Specification

`category` is an **optional field** of string type, used for script categorization display and retrieval. It is recommended to reuse categories already used in currently installed plugins directly, to avoid creating new categories that duplicate existing meanings.

```json
"category": "Utility"
```

When `category` is missing, an empty string, or contains only whitespace characters, it is automatically categorized during the parsing stage as:

```json
"category": "Other"
```

Reference category values (actual usage is governed by installed plugins):

-   `Automatic`
-   `Chat`
-   `Development`
-   `Draw`
-   `File`
-   `Life`
-   `Map`
-   `Media`
-   `Memory`
-   `Network`
-   `Search`
-   `System`
-   `Utility`
-   `Workflow`
-   `Other` (the system default fallback category)

### 3.3. Using Built-in Tools (Tools)

The platform provides a global `Tools` object containing all APIs for interacting with the underlying system. These APIs are grouped into different namespaces:

-   `Tools.System`: system-level operations, such as `sleep()`, `startApp()`, `stopApp()`.
-   `Tools.UI`: UI automation operations, such as `getPageInfo()`, `pressKey()`, `swipe()`, `setText()`.
-   `Tools.Files`: file system operations, such as `read()`, `write()`, `list()`.
-   `Tools.Network`: network requests, such as `httpGet()`, `httpPost()`.
-   `UINode`: a class for representing and operating on UI elements.

All of these tool functions are **asynchronous** and must be called with `await`.

**Example:**
```typescript
// Wait 3 seconds
await Tools.System.sleep(3000);

// Get current page info
const pageInfo = await Tools.UI.getPageInfo();

// Swipe on the screen
await Tools.UI.swipe(540, 1800, 540, 900);
```

### 3.4. Java/Kotlin Class Bridging (Java Bridge)

The Java/Kotlin Bridge is a specialized capability that requires the corresponding host implementation to support it; the type declarations do not mean every platform can call Java or Android classes. For cross-platform plugins, file, network, and terminal operations should use the unified `Tools` and host APIs, and the Java Bridge should not be used to replace those abstractions. The examples below only describe the calling contract on a host that already provides the Java Bridge.

This capability is suitable for:

-   Directly accessing Android SDK classes (such as `android.os.Build`, `android.os.SystemClock`).
-   Calling classes and singleton objects exposed by the host application.
-   Implementing Java interface callbacks in scripts (such as `Runnable`, `Callable`, listeners).

#### 3.4.1. Plugin Entry Point and Host Boundary

Plugins use the `Java` / `Kotlin` APIs; `Kotlin` is a synonym alias for `Java`.
Parameters and return values are passed through structured host bindings, and plugins should not call internal `__operitNativeJava*` functions,
nor do they need to encode parameter JSON, parse result text, or manage object handles.
Only capabilities the host explicitly implements can execute; unimplemented operations fail directly with an error.

#### 3.4.2. Common Capabilities of the High-Level API

-   Getting a class:
    -   Syntactic sugar (recommended): `Java.java.lang.StringBuilder`, `Java.android.os.Build.VERSION`, `Java.android.app.AlertDialog.Builder`
    -   Compatible form: `Java.type("java.lang.StringBuilder")`
    -   Aliases: `Java.use(...)` / `Java.importClass(...)`
-   Package-chain access: `Java.java.lang.System.currentTimeMillis()`
-   Static calls: `Java.callStatic(className, methodName, ...args)`
-   Async suspend calls: `Java.callSuspend(className, methodName, ...args)` (returns a Promise)
-   Constructing instances: `Java.newInstance(className, ...args)` or `new Java.java.util.ArrayList()`
-   Implementing interfaces:
    -   `Java.implement(interfaceNameOrNames, impl)` (supports a string interface name or a `Java.xxx` class proxy)
    -   `Java.proxy(interfaceNameOrNames, impl)` (an alias for `implement`)
    -   **Syntactic sugar**: when a Java/Kotlin method parameter is an interface type, you can pass a JS function/object directly, and the bridge automatically infers the interface and creates a proxy (no explicit `implement` needed)
-   Lifecycle management:
    -   Java instance handles and JS interface callbacks are both managed automatically by the runtime, with no need to manually release script-side callback markers

#### 3.4.3. Handle and Lifecycle Recommendations

Java complex objects crossing the bridge are wrapped as "instance proxies" (internally handle handles). Recommendations:

-   Callback markers produced by `Java.implement` / `Java.proxy` no longer need to be released manually; when the corresponding Java proxy is GC'd, the runtime automatically unregisters the current JS callback.
-   Handle unbinding for Java instance proxies is handled automatically by the runtime; business scripts no longer expose `obj.release()` / `Java.release(...)` / `Java.releaseAll()`.
-   The runtime attempts to unbind the corresponding handle after a proxy object is GC'd, and also cleans up remaining handles when the engine is destroyed; the timing of GC itself remains non-deterministic.
-   For Java Bridge instances, the `obj.methodName()` dynamic syntactic sugar is recommended by default; the runtime prioritizes interpreting instance members as methods, to keep this form usable as much as possible.
-   `obj.call('methodName', ...)` can still be used for the rare cases of field/method name conflicts, or when explicitly calling while debugging bridge issues.
-   JS callbacks from `Java.implement(...)` / `Java.proxy(...)` are dispatched back to the QuickJS runtime thread for execution, rather than being executed directly on the Java caller's thread; do not treat this as a genuine multithreading execution model on the JS side.
-   "Java return values are normalized" and "explicitly constructing Java objects" are two different things: for example, a `JSONArray` / `JSONObject` / `Map` / `List` returned by a Java method is used on the JS side as an array or plain object; but the result of explicit construction such as `new Java.java.lang.StringBuilder()` or `new Java.java.util.ArrayList()` is still itself a Java instance proxy.

#### 3.4.4. Example: Package-Chain Syntax + Callback

```typescript
const Thread = Java.java.lang.Thread;
const Runnable = Java.java.lang.Runnable;

let runCount = 0;
const runnable = Java.implement(Runnable, () => {
    runCount += 1;
});

const worker = new Thread(runnable);
worker.start();
worker.join(2000);
console.log("runCount=", runCount);
```

#### 3.4.5. Example: Android Classes and Inner Classes

```typescript
const Build = Java.android.os.Build;
const Version = Java.android.os.Build.VERSION;
const AlertDialogBuilder = Java.android.app.AlertDialog.Builder;

console.log("brand=", String(Build.BRAND || ""));
console.log("sdk=", Number(Version.SDK_INT));
```

#### 3.4.6. Structured Parameters and Results

The high-level API is responsible for passing structured parameters, propagating host exceptions, and wrapping object handles. For example,
the application context compatibility object of the current runtime can directly call methods that have already been implemented:

```typescript
const context = Java.getApplicationContext();
console.log(context.toString());
```

A returned string keeps the meaning of the application data itself, and is not parsed into an error object based on its content.
Static fields should explicitly use `getStatic` / `setStatic`, and nested classes should use their full class name;
there is no guessing of another member call form by catching a field error.

For TypeScript development, reference `types/v201/index.d.ts` to get type hints for `Java` and `Kotlin`.

#### 3.4.7. Example: suspend Calls (callback / Promise)

`callSuspend` is used to call Kotlin `suspend` methods, and always returns a `Promise`.

```typescript
const EnhancedAIService = Java.com.ai.assistance.operit.api.chat.EnhancedAIService;

// Promise form
const service = await EnhancedAIService.callSuspend(
    "getAIServiceForFunction",
    ctx,
    FunctionType.CHAT
);
```

## 4. Writing Your First Script (TypeScript)

Using TypeScript to write scripts is recommended, so you can make full use of the type definitions provided in the `types/` directory and get a better development experience.

### Step 1: Create a `.ts` File

Create a new `.ts` file in the script directory of your choice, for example `my_new_script.ts`.

### Step 2: Add Metadata

Add a `METADATA` block at the top of the file, defining your script and tools.

```typescript
/*
METADATA
{
    "name": "MyNewScript",
    "api_version": "2.0.1",
    "description": "A new script for demonstrating script development.",
    "category": "Utility",
    "tools": [
        {
            "name": "hello_world",
            "description": "Greet a specified person.",
            "parameters": [
                {
                    "name": "name",
                    "description": "Name of the person to greet",
                    "type": "string",
                    "required": true
                }
            ]
        }
    ]
}
*/
```

### Step 3: Write the Main Logic

The exported names must match `METADATA.tools[].name`. Return the real tool result directly; execution errors are recorded by the current runtime, so do not convert a failure into a successful return.

```typescript
/// <reference path="../../types/v201/index.d.ts" />

/** Greets the named user after a host-backed sleep operation. */
async function hello_world(
    params: { name: string }
): Promise<{ success: boolean; message: string }> {
    await Tools.System.sleep(500);
    return {
        success: true,
        message: `Hello, ${params.name}! Welcome to the script.`,
    };
}

exports.hello_world = hello_world;
```

### Step 4: Using Types

-   Add `/// <reference path="../../types/v201/index.d.ts" />` at the top of the file so the TypeScript compiler and your IDE (such as VS Code) can find the global type definitions.
-   The `.d.ts` files under the `types/` directory define in detail the signatures and return types of all available tools. For the Java Bridge, the signatures are governed by the declarations shipped with the Skill; check the current host capabilities before calling.

## 5. Consulting Installed Plugins

This kit only carries the current version's types and documentation, and does not maintain a plugin file index or example copies. Reference implementations are found by AI itself through VFS: first list `/operitapp/data/extensions/device/packages/` and `/operitapp/data/extensions/space/packages/`, then look as needed at the caches actually present in `/operitapp/data/cache/toolpkg/`.

A single-file package can be read directly as a script; for a ToolPkg, first read the manifest, entry point, and bundled source code in the existing cache that has been checked against the installed version. When there is no readable cache, extract only the installed archive you need to consult into a separate temporary directory. If a directory does not exist, or a package does not carry `.ts`, `package.json`, or `tsconfig.json`, state that clearly; do not assume some example is already installed, and do not bulk-extract plugins.

For the specific consultation steps and path meanings, see the [Plugin Creation Workflow](./PLUGIN_CREATION_WORKFLOW.md). Determine the project structure, API version, and build commands only after reading the selected package's real configuration; API signatures are always governed by this Skill's current version `types/`.

## 6. UI Automation in Detail

UI automation is provided by the current host; the capabilities exposed by different hosts have a defined scope. Do not treat an Android page structure or application identifier as a universal cross-platform value; check the actual tools and returned results before calling.

UI automation is at the core of many scripts.

### The `UINode` Object

The page structure returned by `Tools.UI.getPageInfo()` is a `UINode` object tree. Each `UINode` represents a UI element on the screen, and you can use it to:
-   Find child elements (`findById`, `findByText`, `findByClass`, `findAllBy...`)
-   Get element attributes (`text`, `contentDesc`, `bounds`, `resourceId`)
-   Perform operations (`click()`)

### Finding Elements

Finding elements is the first step of automation.

```typescript
// Get the current page root node
const page = await UINode.getCurrentPage();

// 1. Find by resource ID (most stable)
const searchBox = page.findById('com.example:id/search_box');

// 2. Find by text content
const loginButton = page.findByText("Log in");

// 3. Find by class name
const allTextViews = page.findAllByClass('TextView');

// 4. Find by content description (contentDescription)
const backButton = page.findByContentDesc("Back");
```

### Interacting with Elements

After finding an element, you can operate on it.

```typescript
if (loginButton) {
    await loginButton.click();
    await Tools.System.sleep(2000); // Wait for page navigation
}
```

## 7. Debugging

- Narrow uncertain logic down into a standalone test package with `METADATA` and exported functions, and verify its real behavior via `package import/enable/list/show/exec`.
- The operit_editor tool in operit_editor actually executes the core command specified by `args`; `args: []` reads the actual command help. It does not provide a feature to run arbitrary script snippets directly; do not invent a tool name for it.
- Look at the actual logs from `["log", "package"]` and `["log", "show"]`, and keep the original failure information. After a tool call fails, stop and locate the cause; do not switch to a different execution chain.
- UI, hook, and provider registration need to be installed and tested in the application's corresponding scenarios; you cannot claim those capabilities have passed testing merely by executing one exported function.
- Build, install, enable, execute, and publish are verified separately, and at delivery state clearly which steps have been verified.

## 8. Compiling and Packaging

Compile TypeScript into readable CommonJS JavaScript according to the project configuration in Section 2. A single-file package keeps its metadata and exported functions; a ToolPkg collects its entry point, subpackages, UI, resources, and source code according to the manifest. For Compose UI, the delivered JS keeps its `ctx.UI.*` declarations and callbacks, and the runtime handles Compose compilation and caching. Users can edit the JS pointed to by the manifest directly, then repackage and import it following the update flow; there is no need to generate Compose internal precompiled artifacts.

`Tools.Files.zip(sourceVfsPath, artifactVfsPath, false)` can generate a ToolPkg archive without the outer directory. The finished product goes outside the source directory, has the `.toolpkg` extension, and the manifest is at the archive root directory. For packaging details, see the [ToolPkg Format Guide](./TOOLPKG_FORMAT_GUIDE.md).

## 9. Installation, Updating, and Testing

Use the first-installation and same-ID update steps in the [Current-Version Plugin Creation Workflow](./PLUGIN_CREATION_WORKFLOW.md). Core command argument arrays do not include `operit2`; scripts can call `Tools.SoftwareSettings.exec(args)`, and AI can call the system tool `execute_cli_command` directly.

`package import` accepts a finished product file, not a source directory. An ordinary local external `.toolpkg` can be updated by directly re-importing it under the same ID, keeping the original configuration, installation location, and enabled status of existing members, with newly added subpackages disabled by default; other name conflicts and fixed installation-scope conflicts are still rejected. Built-in, marketplace, and app-bundled packages continue to use their own existing flows, and standalone scripts do not gain same-name overwrite support from this.

Before updating, complete the build, record the installation status, and obtain update authorization; import the new finished product directly, without uninstalling first. Check the new version and the corresponding scenarios; if it fails, check the rollback result for the old archive and installation status, keep the error, and stop. Explicit uninstallation still deletes an ordinary local installation's configuration under the existing rules. Do not explain away source synchronization, command echo, or the completion of a single tool call as a successful hot update.

## 10. Editor Assistance

You can use the editor's TypeScript hints and project build tasks. The editor is responsible for local source code and build checks; real plugin behavior must be tested inside the current Operit runtime. The repository has no generic ADB script execution or one-click flashing flow, so do not configure VS Code tasks pointing at tools that do not exist.
