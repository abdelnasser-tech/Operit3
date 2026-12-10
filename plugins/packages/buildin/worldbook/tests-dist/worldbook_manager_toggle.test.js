"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const mock_runtime_js_1 = require("./support/mock_runtime.js");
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
function colorToken(name) {
    const token = { __colorToken: name };
    token.copy = () => colorToken(name);
    return token;
}
function makeModifier() {
    const proxy = new Proxy(function () { }, {
        get(_target, _prop) {
            return (..._args) => proxy;
        },
        apply() {
            return proxy;
        }
    });
    return proxy;
}
function makeMockUi() {
    return new Proxy({}, {
        get(_target, type) {
            return (props = {}, children) => ({
                type,
                props: props || {},
                children: Array.isArray(children)
                    ? children
                    : children == null
                        ? []
                        : [children]
            });
        }
    });
}
function makeEntry(id, name, enabled) {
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
function collectSwitches(node, out) {
    if (node == null || typeof node !== "object")
        return;
    if (node.type === "Switch")
        out.push(node);
    const children = node.children;
    if (Array.isArray(children)) {
        for (const child of children)
            collectSwitches(child, out);
    }
    // Some nodes carry nested nodes in props (for example slots).
    if (node.props != null && typeof node.props === "object") {
        for (const value of Object.values(node.props)) {
            if (Array.isArray(value)) {
                for (const child of value)
                    collectSwitches(child, out);
            }
            else if (value != null && typeof value === "object" && value.type != null) {
                collectSwitches(value, out);
            }
        }
    }
}
function renderManagerScreen() {
    (0, mock_runtime_js_1.installMockRuntime)({ rootDirName: "worldbook_manager_toggle_test" });
    // clearModule resolves relative to support/mock_runtime.js, so its path
    // needs one more "../" than the require below, which resolves relative
    // to this test file.
    (0, mock_runtime_js_1.clearModule)("../../dist/ui/worldbook_manager/index.ui.js");
    const Screen = require("../dist/ui/worldbook_manager/index.ui.js").default;
    const state = new Map();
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
    const refs = new Map();
    const ctx = {
        UI: makeMockUi(),
        Modifier: makeModifier(),
        MaterialTheme: {
            colorScheme: new Proxy({}, {
                get(_target, name) {
                    return colorToken(name);
                }
            })
        },
        useState(key, initial) {
            if (!state.has(key))
                state.set(key, initial);
            const set = (value) => {
                state.set(key, typeof value === "function" ? value(state.get(key)) : value);
            };
            return [state.get(key), set];
        },
        useRef(key, initial) {
            if (!refs.has(key))
                refs.set(key, { current: initial });
            return refs.get(key);
        },
        showToast() { },
        openFilePicker: async () => null
    };
    return Screen(ctx);
}
// AMOLED Red theme values (OperitTheme.dart): primary and
// primaryContainer are both pure red, onPrimary is pure white.
const AMOLED_RED = {
    primary: "#FF0000",
    primaryContainer: "#FF0000",
    onPrimary: "#FFFFFFFF",
    outline: "#FFA80000",
    surfaceVariant: "#FF000000"
};
function tokenName(color) {
    return String(color?.__colorToken || "");
}
function resolveAmoledRed(color) {
    return AMOLED_RED[tokenName(color)] || "";
}
(0, node_test_1.test)("world book entry toggle: on state thumb contrasts with the track", () => {
    const tree = renderManagerScreen();
    const switches = [];
    collectSwitches(tree, switches);
    const entrySwitches = switches.filter((node) => node.props.checkedThumbColor != null && node.props.checkedTrackColor != null);
    strict_1.default.equal(entrySwitches.length, 2, `expected 2 entry switches, saw ${entrySwitches.length}`);
    const onSwitch = entrySwitches.find((node) => node.props.checked === true);
    strict_1.default.ok(onSwitch, "expected an enabled entry switch");
    strict_1.default.equal(tokenName(onSwitch.props.checkedThumbColor), "onPrimary");
    strict_1.default.equal(tokenName(onSwitch.props.checkedTrackColor), "primary");
    strict_1.default.notEqual(tokenName(onSwitch.props.checkedThumbColor), tokenName(onSwitch.props.checkedTrackColor), "on thumb and track must not use the same theme color");
    // Under AMOLED Red the old primary/primaryContainer pair both resolve
    // to #FF0000, which is exactly the solid-red-pill bug.
    strict_1.default.notEqual(resolveAmoledRed(onSwitch.props.checkedThumbColor), resolveAmoledRed(onSwitch.props.checkedTrackColor), "on thumb must stay visible against the track in AMOLED Red");
    strict_1.default.equal(resolveAmoledRed(onSwitch.props.checkedThumbColor), "#FFFFFFFF");
    strict_1.default.equal(resolveAmoledRed(onSwitch.props.checkedTrackColor), "#FF0000");
});
(0, node_test_1.test)("world book entry toggle: off state thumb contrasts with the track", () => {
    const tree = renderManagerScreen();
    const switches = [];
    collectSwitches(tree, switches);
    const entrySwitches = switches.filter((node) => node.props.checkedThumbColor != null && node.props.checkedTrackColor != null);
    const offSwitch = entrySwitches.find((node) => node.props.checked === false);
    strict_1.default.ok(offSwitch, "expected a disabled entry switch");
    strict_1.default.notEqual(tokenName(offSwitch.props.uncheckedThumbColor), tokenName(offSwitch.props.uncheckedTrackColor), "off thumb and track must not use the same theme color");
    strict_1.default.notEqual(resolveAmoledRed(offSwitch.props.uncheckedThumbColor), resolveAmoledRed(offSwitch.props.uncheckedTrackColor), "off thumb must stay visible against the track in AMOLED Red");
});
