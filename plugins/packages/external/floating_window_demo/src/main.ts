import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";

const CONTROL_ROUTE = "toolpkg:com.operit.floating_window_demo:ui:control";
const PET_ROUTE = "toolpkg:com.operit.floating_window_demo:ui:pet";

/** A live, transparent route; its state survives hide/show and window updates. */
export function pet(ctx: ComposeDslContext): ComposeNode {
  const [count, setCount] = ctx.useState("count", 0);
  const position = ctx.useRef("position", 100);
  return ctx.UI.Column({ spacing: 8, padding: 8 }, [
    ctx.UI.Text({ text: count % 2 ? "😸" : "🐱", fontSize: 64 }),
    ctx.UI.Button({ text: `Pet ${count}`, onClick: () => setCount(count + 1) }),
    ctx.UI.Button({ text: "Move right", onClick: async () => {
      position.current += 20;
      await ToolPkg.ui.floatingWindows.update("pet", { x: position.current });
    } }),
    ctx.UI.Button({ text: "Close", onClick: async () => { await ToolPkg.ui.floatingWindows.close("pet"); } }),
  ]);
}

/** Explicit permission control and basic lifecycle examples for every host. */
export function control(ctx: ComposeDslContext): ComposeNode {
  const [status, setStatus] = ctx.useState("status", "Query current platform capabilities first");
  function run(action: () => Promise<unknown>): () => Promise<void> {
    return async () => {
      try { setStatus(JSON.stringify(await action()) ?? "Done"); }
      catch (error) { setStatus(String(error)); }
    };
  }
  return ctx.UI.Column({ padding: 16, spacing: 12 }, [
    ctx.UI.Text({ text: "General overlay example", style: "headlineSmall" }),
    ctx.UI.Text({ text: status }),
    ctx.UI.Button({ text: "Query capabilities", onClick: run(() => ToolPkg.ui.floatingWindows.capabilities()) }),
    ctx.UI.Button({ text: "Request overlay permission", onClick: run(() => ToolPkg.ui.floatingWindows.requestPermission()) }),
    ctx.UI.Button({ text: "Create desktop pet", onClick: run(() => ToolPkg.ui.floatingWindows.open({
      id: "pet", route: PET_ROUTE, options: { x: 100, y: 100, width: 200, height: 280 },
    })) }),
    ctx.UI.Button({ text: "Hide", onClick: run(() => ToolPkg.ui.floatingWindows.hide("pet")) }),
    ctx.UI.Button({ text: "Show", onClick: run(() => ToolPkg.ui.floatingWindows.show("pet")) }),
    ctx.UI.Button({ text: "Close", onClick: run(() => ToolPkg.ui.floatingWindows.close("pet")) }),
  ]);
}

export function registerToolPkg(): boolean {
  ToolPkg.registerUiRoute({ id: "control", route: CONTROL_ROUTE, runtime: "compose_dsl", screen: control,
    title: { zh: "悬浮窗示例", en: "Floating Window Demo", ru: "Демонстрация плавающего окна" } });
  ToolPkg.registerUiRoute({ id: "pet", route: PET_ROUTE, runtime: "compose_dsl", screen: pet,
    title: { zh: "桌宠", en: "Pet", ru: "Питомец" } });
  ToolPkg.registerNavigationEntry({ id: "control", route: CONTROL_ROUTE, surface: "toolbox",
    title: { zh: "悬浮窗示例", en: "Floating Window Demo", ru: "Демонстрация плавающего окна" }, icon: "PictureInPicture" });
  return true;
}
