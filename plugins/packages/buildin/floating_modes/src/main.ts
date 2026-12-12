import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";
import { buildStartOptions, defaultFloatingModesConfig, MODE_DESCRIPTIONS, type FloatingMode } from "./core.js";

const CONTROL_ROUTE = "toolpkg:com.operit.floating_modes:ui:control";
const WIDGET_ROUTE = "toolpkg:com.operit.floating_modes:ui:widget";

/** Starts one floating mode through the host chat service. */
async function startMode(mode: FloatingMode): Promise<string> {
  const options = buildStartOptions(defaultFloatingModesConfig(), mode);
  await Tools.Chat.startService(options as never);
  return "Started " + mode + ". If nothing appeared, grant the overlay permission below.";
}

/** Control screen: every floating mode, permission, and stop. Not a settings screen. */
export function control(ctx: ComposeDslContext): ComposeNode {
  const [status, setStatus] = ctx.useState("status", "Pick a floating mode. Overlay modes need the draw-over-apps permission.");
  const colors = ctx.MaterialTheme.colorScheme;
  function run(action: () => Promise<string>): () => Promise<void> {
    return async () => {
      try { setStatus(await action()); }
      catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    };
  }
  const modeButtons = (Object.keys(MODE_DESCRIPTIONS) as FloatingMode[]).map((mode) =>
    ctx.UI.Column({ fillMaxWidth: true, spacing: 4 }, [
      ctx.UI.Button({ fillMaxWidth: true, onClick: run(() => startMode(mode)) },
        ctx.UI.Text({ text: "Start " + mode.replace("_", " "), color: colors.onPrimary })),
      ctx.UI.Text({ text: MODE_DESCRIPTIONS[mode], style: "bodySmall", color: colors.onSurfaceVariant }),
    ]));
  return ctx.UI.ScrollArea({ fillMaxSize: true },
    ctx.UI.Column({ fillMaxWidth: true, padding: 16, spacing: 12 }, [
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
export function widget(ctx: ComposeDslContext): ComposeNode {
  const colors = ctx.MaterialTheme.colorScheme;
  const [status, setStatus] = ctx.useState("widget-status", "Floating chat and screen OCR");
  function run(mode: FloatingMode): () => Promise<void> {
    return async () => {
      try { setStatus(await startMode(mode)); }
      catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    };
  }
  return ctx.UI.Column({ fillMaxSize: true, padding: 12, spacing: 8 }, [
    ctx.UI.Text({ text: "Operit 3", style: "titleMedium", color: colors.onSurface }),
    ctx.UI.Text({ text: status, style: "bodySmall", color: colors.onSurfaceVariant }),
    ctx.UI.Button({ fillMaxWidth: true, onClick: run("ball") },
      ctx.UI.Text({ text: "Floating ball", color: colors.onPrimary })),
    ctx.UI.OutlinedButton({ fillMaxWidth: true, onClick: run("screen_ocr") },
      ctx.UI.Text({ text: "Screen OCR", inheritStyle: true })),
  ]);
}

export function registerToolPkg(): boolean {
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
