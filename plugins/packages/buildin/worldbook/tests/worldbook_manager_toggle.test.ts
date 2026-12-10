import { test } from "node:test";
import assert from "node:assert/strict";

import { installMockRuntime, clearModule } from "./support/mock_runtime.js";

// The World Book Manager entry toggle rendered as a solid red pill with no
// visible thumb (user report Dec 9, 2026): renderCard set
// checkedThumbColor to colors.primary and checkedTrackColor to
// colors.primaryContainer, and in the AMOLED Red theme both collapse to
// pure red (#FF0000), so thumb and track were the same color. The fix uses
// colors.onPrimary for the thumb and colors.primary for the track, the
// same pairing the standard Switch uses. These tests render the manager
// screen with a mock Compose context, seed one enabled and one disabled
// entry, and assert the entry Switch nodes carry contrasting thumb/track
// colors.

function colorToken(name: string): Record<string, unknown> {
  const token: Record<string, unknown> = { __colorToken: name };
  token.copy = () => colorToken(name);
  return token;
}

function makeModifier(): any {
  const proxy: any = new Proxy(function () {}, {
    get(_target, _prop) {
      return (..._args: unknown[]) => proxy;
    },
    apply() {
      return proxy;
    }
  });
  return proxy;
}

function makeMockUi(): any {
  return new Proxy(
    {},
    {
      get(_target, type: string) {
        return (props: any = {}, children?: any) => ({
          type,
          props: props || {},
          children: Array.isArray(children)
            ? children
            : children == null
              ? []
              : [children]
        });
      }
    }
  );
}

function makeEntry(id: string, name: string, enabled: boolean): Record<string, unknown> {
  return {
    id,
    name,
    enabled,
    always_active: true,
    priority: 50,
    keywords: ["mistake", "error"],
    is_regex: false,
    scan_depth: 0,
    inject_target: "system",
    inject_position: "append",
    insertion_depth: 0,
    character_card_id: ""
  };
}

function collectSwitches(node: any, out: any[]): void {
  if (node == null || typeof node !== "object") return;
  if (node.type === "Switch") out.push(node);
  const children = node.children;
  if (Array.isArray(children)) {
    for (const child of children) collectSwitches(child, out);
  }
  // Some nodes carry nested nodes in props (for example slots).
  if (node.props != null && typeof node.props === "object") {
    for (const value of Object.values(node.props)) {
      if (Array.isArray(value)) {
        for (const child of value) collectSwitches(child, out);
      } else if (value != null && typeof value === "object" && (value as any).type != null) {
        collectSwitches(value, out);
      }
    }
  }
}

function renderManagerScreen(): any {
  installMockRuntime({ rootDirName: "worldbook_manager_toggle_test" });
  // clearModule resolves relative to support/mock_runtime.js, so its path
  // needs one more "../" than the require below, which resolves relative
  // to this test file.
  clearModule("../../dist/ui/worldbook_manager/index.ui.js");
  const Screen = require("../dist/ui/worldbook_manager/index.ui.js").default;

  const state = new Map<string, unknown>();
  state.set("entries", [
    makeEntry("entry_on", "MISTAKE_LOG_ENFORCE", true),
    makeEntry("entry_off", "MISTAKE_LEARNING", false)
  ]);
  state.set("groups", []);
  state.set("expandedGroupIds", ["__ungrouped__"]);
  // The list view shows a loading spinner until the first load completes;
  // seed that here so the seeded entries actually render.
  state.set("hasLoadedOnce", true);
  state.set("loading", false);

  const refs = new Map<string, any>();
  const ctx: any = {
    UI: makeMockUi(),
    Modifier: makeModifier(),
    MaterialTheme: {
      colorScheme: new Proxy(
        {},
        {
          get(_target, name: string) {
            return colorToken(name);
          }
        }
      )
    },
    useState(key: string, initial: unknown) {
      if (!state.has(key)) state.set(key, initial);
      const set = (value: unknown) => {
        state.set(key, typeof value === "function" ? (value as any)(state.get(key)) : value);
      };
      return [state.get(key), set];
    },
    useRef(key: string, initial: unknown) {
      if (!refs.has(key)) refs.set(key, { current: initial });
      return refs.get(key);
    },
    showToast() {},
    openFilePicker: async () => null
  };
  return Screen(ctx);
}

// AMOLED Red theme values (OperitTheme.dart): primary and
// primaryContainer are both pure red, onPrimary is pure white.
const AMOLED_RED: Record<string, string> = {
  primary: "#FF0000",
  primaryContainer: "#FF0000",
  onPrimary: "#FFFFFFFF",
  outline: "#FFA80000",
  surfaceVariant: "#FF000000"
};

function tokenName(color: any): string {
  return String(color?.__colorToken || "");
}

function resolveAmoledRed(color: any): string {
  return AMOLED_RED[tokenName(color)] || "";
}

test("world book entry toggle: on state thumb contrasts with the track", () => {
  const tree = renderManagerScreen();
  const switches: any[] = [];
  collectSwitches(tree, switches);
  const entrySwitches = switches.filter(
    (node) => node.props.checkedThumbColor != null && node.props.checkedTrackColor != null
  );
  assert.equal(entrySwitches.length, 2, `expected 2 entry switches, saw ${entrySwitches.length}`);

  const onSwitch = entrySwitches.find((node) => node.props.checked === true);
  assert.ok(onSwitch, "expected an enabled entry switch");
  assert.equal(tokenName(onSwitch.props.checkedThumbColor), "onPrimary");
  assert.equal(tokenName(onSwitch.props.checkedTrackColor), "primary");
  assert.notEqual(
    tokenName(onSwitch.props.checkedThumbColor),
    tokenName(onSwitch.props.checkedTrackColor),
    "on thumb and track must not use the same theme color"
  );
  // Under AMOLED Red the old primary/primaryContainer pair both resolve
  // to #FF0000, which is exactly the solid-red-pill bug.
  assert.notEqual(
    resolveAmoledRed(onSwitch.props.checkedThumbColor),
    resolveAmoledRed(onSwitch.props.checkedTrackColor),
    "on thumb must stay visible against the track in AMOLED Red"
  );
  assert.equal(resolveAmoledRed(onSwitch.props.checkedThumbColor), "#FFFFFFFF");
  assert.equal(resolveAmoledRed(onSwitch.props.checkedTrackColor), "#FF0000");
});

test("world book entry toggle: off state thumb contrasts with the track", () => {
  const tree = renderManagerScreen();
  const switches: any[] = [];
  collectSwitches(tree, switches);
  const entrySwitches = switches.filter(
    (node) => node.props.checkedThumbColor != null && node.props.checkedTrackColor != null
  );
  const offSwitch = entrySwitches.find((node) => node.props.checked === false);
  assert.ok(offSwitch, "expected a disabled entry switch");
  assert.notEqual(
    tokenName(offSwitch.props.uncheckedThumbColor),
    tokenName(offSwitch.props.uncheckedTrackColor),
    "off thumb and track must not use the same theme color"
  );
  assert.notEqual(
    resolveAmoledRed(offSwitch.props.uncheckedThumbColor),
    resolveAmoledRed(offSwitch.props.uncheckedTrackColor),
    "off thumb must stay visible against the track in AMOLED Red"
  );
});
