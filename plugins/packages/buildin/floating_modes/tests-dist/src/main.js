"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.control = control;
exports.widget = widget;
exports.registerToolPkg = registerToolPkg;
const core_js_1 = require("./core.js");
const CONTROL_ROUTE = "toolpkg:com.operit.floating_modes:ui:control";
const WIDGET_ROUTE = "toolpkg:com.operit.floating_modes:ui:widget";
/** Starts one floating mode through the host chat service. */
async function startMode(mode) {
    const options = (0, core_js_1.buildStartOptions)((0, core_js_1.defaultFloatingModesConfig)(), mode);
    await Tools.Chat.startService(options);
    return "Started " + mode + ". If nothing appeared, grant the overlay permission below.";
}
/** Control screen: every floating mode, permission, and stop. Not a settings screen. */
function control(ctx) {
    const [status, setStatus] = ctx.useState("status", "Pick a floating mode. Overlay modes need the draw-over-apps permission.");
    const colors = ctx.MaterialTheme.colorScheme;
    function run(action) {
        return async () => {
            try {
                setStatus(await action());
            }
            catch (error) {
                setStatus(error instanceof Error ? error.message : String(error));
            }
        };
    }
    const modeButtons = Object.keys(core_js_1.MODE_DESCRIPTIONS).map((mode) => ctx.UI.Column({ fillMaxWidth: true, spacing: 4 }, [
        ctx.UI.Button({ fillMaxWidth: true, onClick: run(() => startMode(mode)) }, ctx.UI.Text({ text: "Start " + mode.replace("_", " "), color: colors.onPrimary })),
        ctx.UI.Text({ text: core_js_1.MODE_DESCRIPTIONS[mode], style: "bodySmall", color: colors.onSurfaceVariant }),
    ]));
    return ctx.UI.ScrollArea({ fillMaxSize: true }, ctx.UI.Column({ fillMaxWidth: true, padding: 16, spacing: 12 }, [
        ctx.UI.Text({ text: "Floating Modes", style: "headlineSmall", color: colors.onSurface }),
        ctx.UI.Text({ text: status, style: "bodyMedium", color: colors.onSurfaceVariant }),
        ...modeButtons,
        ctx.UI.OutlinedButton({ fillMaxWidth: true, onClick: run(async () => {
                const capabilities = await ToolPkg.ui.floatingWindows.capabilities();
                return "Capabilities: " + JSON.stringify(capabilities);
            }) }, ctx.UI.Text({ text: "Check overlay capability", inheritStyle: true })),
        ctx.UI.OutlinedButton({ fillMaxWidth: true, onClick: run(async () => {
                const granted = await ToolPkg.ui.floatingWindows.requestPermission();
                return "Overlay permission granted now: " + String(granted) + ". Check capability again after changing it.";
            }) }, ctx.UI.Text({ text: "Grant overlay permission", inheritStyle: true })),
        ctx.UI.OutlinedButton({ fillMaxWidth: true, onClick: run(async () => {
                await Tools.Chat.stopService();
                return "Floating chat service stopped.";
            }) }, ctx.UI.Text({ text: "Stop floating service", inheritStyle: true })),
    ]));
}
/** Home screen widget render: summary plus the two daily modes. */
function widget(ctx) {
    const colors = ctx.MaterialTheme.colorScheme;
    const [status, setStatus] = ctx.useState("widget-status", "Floating chat and screen OCR");
    function run(mode) {
        return async () => {
            try {
                setStatus(await startMode(mode));
            }
            catch (error) {
                setStatus(error instanceof Error ? error.message : String(error));
            }
        };
    }
    return ctx.UI.Column({ fillMaxSize: true, padding: 12, spacing: 8 }, [
        ctx.UI.Text({ text: "Operit 3", style: "titleMedium", color: colors.onSurface }),
        ctx.UI.Text({ text: status, style: "bodySmall", color: colors.onSurfaceVariant }),
        ctx.UI.Button({ fillMaxWidth: true, onClick: run("ball") }, ctx.UI.Text({ text: "Floating ball", color: colors.onPrimary })),
        ctx.UI.OutlinedButton({ fillMaxWidth: true, onClick: run("screen_ocr") }, ctx.UI.Text({ text: "Screen OCR", inheritStyle: true })),
    ]);
}
function registerToolPkg() {
    const title = { zh: "悬浮模式", en: "Floating Modes" };
    ToolPkg.registerUiRoute({ id: "control", route: CONTROL_ROUTE, runtime: "compose_dsl", screen: control, title });
    ToolPkg.registerUiRoute({ id: "widget", route: WIDGET_ROUTE, runtime: "compose_dsl", screen: widget, title });
    ToolPkg.registerNavigationEntry({ id: "floating-modes-control", route: CONTROL_ROUTE, surface: "toolbox", title, icon: "PictureInPicture", order: 195 });
    ToolPkg.registerDesktopWidget({
        id: "floating_modes_home",
        route: CONTROL_ROUTE,
        render: WIDGET_ROUTE,
        title: { zh: "Operit 3", en: "Operit 3" },
        subtitle: { zh: "悬浮聊天与屏幕 OCR", en: "Floating chat and screen OCR" },
        description: {
            zh: "从桌面启动悬浮聊天球或屏幕 OCR。",
            en: "Start the floating chat ball or screen OCR from the home screen.",
        },
        icon: Icons.Widgets,
        order: 20,
    });
    return true;
}
