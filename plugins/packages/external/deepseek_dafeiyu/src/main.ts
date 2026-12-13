import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";

export const PACKAGE = "com.operit.deepseek_dafeiyu";
export const PET_ROUTE = `toolpkg:${PACKAGE}:ui:pet`;
export const SETTINGS_ROUTE = `toolpkg:${PACKAGE}:ui:settings`;
const WINDOW = "dafeiyu";
export interface Settings {
  width: number;
  x: number;
  y: number;
  animated: boolean;
  walk: boolean;
  clickThrough: boolean;
}
export const DEFAULTS: Settings = { width: 208, x: 100, y: 100, animated: true, walk: false, clickThrough: false };
type Sprites = Record<string, string>;
type Action = "idle" | "happy" | "eat" | "walk" | "talk";
// All five source clips contain 241 frames at 24 fps. Keep this in sync with
// resources/animation-info.json when replacing clips.
export const ACTION_DURATION_MS = 10042;
let configuration: Promise<{ settings: Settings }> | undefined;
let resources: Promise<Sprites> | undefined;

export function validateSettings(value: Settings): Settings {
  for (const key of ["width", "x", "y"] as const) {
    if (!Number.isFinite(value[key])) throw new Error(`${key} must be a finite number`);
  }
  if (value.width < 128 || value.width > 320) throw new Error("Desktop pet width must be between 128 and 320");
  if (Math.abs(value.x) > 100000 || Math.abs(value.y) > 100000) throw new Error("Position out of range");
  for (const key of ["animated", "walk", "clickThrough"] as const) {
    if (typeof value[key] !== "boolean") throw new Error(`${key} must be a boolean`);
  }
  return { width: Math.round(value.width), x: Math.round(value.x), y: Math.round(value.y),
    animated: value.animated, walk: value.walk, clickThrough: value.clickThrough };
}
function config(): Promise<{ settings: Settings }> {
  return configuration ??= PluginConfig.use("dafeiyu", { settings: { ...DEFAULTS } });
}
async function sprites(): Promise<Sprites> {
  if (!resources) {
    resources = Promise.all(["idle", "happy", "eat", "walk", "talk", "still"].map(async key =>
      [key, await ToolPkg.readResource(`dafeiyu_${key}`)] as const))
      .then(entries => Object.fromEntries(entries));
    resources.catch(() => { resources = undefined; });
  }
  return resources;
}
function dimensions(settings: Settings): ToolPkg.FloatingWindowOptions {
  return { x: settings.x, y: settings.y, width: settings.width,
    height: Math.ceil(settings.width * 352 / 272) + 44,
    alwaysOnTop: true, clickThrough: settings.clickThrough, focusable: false, draggable: true };
}

/** Explicit user action; permission requests have their own button in settings. */
export async function openPet(settings: Settings): Promise<ToolPkg.FloatingWindowInfo> {
  settings = validateSettings(settings);
  const caps = await ToolPkg.ui.floatingWindows.capabilities();
  if (!caps.supported) throw new Error("Current window host is not ready yet");
  if (!caps.permissionGranted) throw new Error("Tap Request system overlay permission first, grant it, then come back and retry");
  const images = await sprites();
  const current = await ToolPkg.ui.floatingWindows.list();
  if (current.some(window => window.id === WINDOW)) {
    const result = await applyPetSettings(settings);
    await ToolPkg.ui.floatingWindows.show(WINDOW);
    return result;
  }
  return ToolPkg.ui.floatingWindows.open({ id: WINDOW, route: PET_ROUTE,
    state: { settings: { ...settings }, sprites: images }, options: dimensions(settings) });
}

/** Updates the live session and preserves its dragged position and animation state. */
export async function applyPetSettings(settings: Settings): Promise<ToolPkg.FloatingWindowInfo> {
  const checked = validateSettings(settings);
  const { x, y, ...options } = dimensions(checked);
  return ToolPkg.ui.floatingWindows.update(WINDOW, options, { settings: { ...checked } });
}

/** Animated assets play in the host image decoder, without per-frame JS traffic. */
export function pet(ctx: ComposeDslContext): ComposeNode {
  const [settings] = ctx.useState<Settings>("settings", DEFAULTS);
  const [images] = ctx.useState<Sprites>("sprites", {});
  const [action, setAction] = ctx.useState<{ name: Action; sequence: number }>("action", { name: "idle", sequence: 0 });
  const sequence = ctx.useRef("actionSequence", 0);
  const [bubble, setBubble] = ctx.useState("bubble", "Tap to wave, double-tap to feed, long-press to chatter");
  ctx.useEffect("actionReset", () => {
    const timer = setTimeout(() => { setAction({ name: "idle", sequence: action.sequence }); setBubble(""); },
      action.name === "idle" ? 3200 : ACTION_DURATION_MS);
    return () => clearTimeout(timer);
  }, [action.name, action.sequence]);

  function interact(name: Action, text: string): void {
    setAction({ name, sequence: ++sequence.current });
    setBubble(text);
  }

  const gesture = ctx.Modifier
    .tapGestures({ onTap: () => interact("happy", "Hello! Let us have a great day!"),
      onDoubleTap: () => interact("eat", "Rice! Another bowl!"),
      onLongPress: () => interact("talk", "Not a big fat fish, a big blue whale! Settings are in the toolbox.") });
  const animation = !settings.animated ? "still" : action.name !== "idle" ? action.name : settings.walk ? "walk" : "idle";
  return ctx.UI.Column({ fillMaxSize: true, spacing: 0 }, [
    ctx.UI.Box({ height: 44, fillMaxWidth: true, contentAlignment: "center" }, bubble ? [
      ctx.UI.Box({ padding: 7, backgroundColor: "#F0F5FF" }, [
        ctx.UI.Text({ text: bubble, fontSize: 11, color: "#344878", maxLines: 2 }),
      ]),
    ] : []),
    ctx.UI.Image({ key: "dafeiyu-sprite", uri: images[animation] ?? "", fillMaxWidth: true, weight: 1,
      animationKey: `${animation}:${action.sequence}`,
      contentScale: "fit", contentDescription: "Big Fat Fish: drag to move, tap to wave, double-tap to feed, long-press to chatter", modifier: gesture }),
  ]);
}

export function settingsPage(ctx: ComposeDslContext): ComposeNode {
  const [width, setWidth] = ctx.useState("layoutWidth", 0);
  const measure = ctx.Modifier.onSizeChanged(size => {
    if (size.width !== width) setWidth(size.width);
  });
  const [settings, setSettings] = ctx.useState<Settings>("settings", { ...DEFAULTS });
  const [previewImages, setPreviewImages] = ctx.useState<Sprites>("previewImages", {});
  const [previewAction, setPreviewAction] = ctx.useState<Action>("previewAction", "idle");
  const previewSequence = ctx.useRef("previewSequence", 0);
  const [previewVersion, setPreviewVersion] = ctx.useState("previewVersion", 0);
  const [status, setStatus] = ctx.useState("status", "Reading settings...");
  const [busy, setBusy] = ctx.useState("busy", false);
  const [ready, setReady] = ctx.useState("ready", false);
  const [scope, setScope] = ctx.useState("scope", "");
  const changes = ctx.useRef("changes", { latest: { ...DEFAULTS }, dirty: false, running: false,
    disposed: false, timer: undefined as ReturnType<typeof setTimeout> | undefined });
  ctx.useEffect("releaseSettings", () => () => {
    changes.current.disposed = true;
    clearTimeout(changes.current.timer);
  }, []);
  async function flushChanges(): Promise<void> {
    const pending = changes.current;
    if (pending.running || pending.disposed) return;
    pending.running = true;
    try {
      while (pending.dirty && !pending.disposed) {
        pending.dirty = false;
        const checked = validateSettings(pending.latest), store = await config();
        store.settings = checked;
        await PluginConfig.flush(store);
        const opened = (await ToolPkg.ui.floatingWindows.list()).some(window => window.id === WINDOW);
        if (opened) await applyPetSettings(checked);
        if (!pending.dirty && !pending.disposed) setStatus(opened ? "Settings saved and applied live" : "Settings saved; applies after opening");
      }
    } catch (error) { if (!pending.disposed) setStatus(String(error)); }
    finally { pending.running = false; }
  }
  function changeSettings(next: Settings, debounce = false): void {
    const checked = validateSettings(next);
    if (checked.walk !== changes.current.latest.walk || checked.animated !== changes.current.latest.animated) {
      setPreviewAction(checked.walk ? "walk" : "idle");
      setPreviewVersion(++previewSequence.current);
    }
    changes.current.latest = checked;
    changes.current.dirty = true;
    setSettings(checked);
    clearTimeout(changes.current.timer);
    if (debounce) changes.current.timer = setTimeout(() => { void flushChanges(); }, 80);
    else void flushChanges();
  }
  const { UI } = ctx;
  async function describe(): Promise<void> {
    const caps = await ToolPkg.ui.floatingWindows.capabilities();
    setScope(caps.scope === "system" ? "System overlay - can show above other apps" :
      caps.scope === "application" ? "In-app overlay - hidden after leaving Operit" : "Current host unavailable");
    setStatus(caps.permissionGranted ? "Ready. Open Big Fat Fish and try dragging it." : "System overlay permission is needed; grant it and come back.");
  }
  async function action(work: () => Promise<unknown>, success: string): Promise<void> {
    if (busy) return;
    setBusy(true);
    try { await work(); if (success) setStatus(success); }
    catch (error) { setStatus(String(error)); }
    finally { setBusy(false); }
  }
  const toggle = (title: string, detail: string, key: "animated" | "walk" | "clickThrough") =>
    UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
      UI.Column({ weight: 1, spacing: 3 }, [UI.Text({ text: title, style: "titleMedium" }),
        UI.Text({ text: detail, style: "bodySmall", color: ctx.MaterialTheme.colorScheme.onSurfaceVariant })]),
      UI.Switch({ checked: settings[key], enabled: !busy && ready,
        onCheckedChange: value => changeSettings({ ...changes.current.latest, [key]: value }) }),
    ]);
  /** Initializes persisted settings and preview assets without changing in-progress edits on resize. */
  async function load(): Promise<void> {
    try {
      const saved = validateSettings((await config()).settings);
      changes.current.latest = saved;
      setSettings(saved);
      setPreviewImages(await sprites());
      setPreviewAction(saved.walk ? "walk" : "idle");
      await describe(); setReady(true);
    } catch (error) { setStatus(String(error)); }
  }
  const sections: ComposeNode[] = [
    UI.Text({ text: "Big Fat Fish Desktop Pet", style: "headlineMedium" }),
    UI.Text({ text: "Let this little blue whale that eats plain rice live on your desktop.", style: "bodyLarge" }),
    UI.Card({ fillMaxWidth: true }, [UI.Column({ padding: 16, spacing: 8, horizontalAlignment: "center" }, [
      ...(previewImages.idle ? [UI.Image({ uri: previewImages[settings.animated ? previewAction : "still"],
        animationKey: `preview:${previewAction}:${previewVersion}`, height: 190, contentScale: "fit",
        contentDescription: "Big Fat Fish native action animation preview" })] : []),
      UI.FlowRow({ spacing: 8 }, ([ ["idle", "Idle"], ["happy", "Wave"], ["eat", "Eat"],
        ["walk", "Step"], ["talk", "Chatter"] ] as [Action, string][]).map(([name, label]) =>
        UI.TextButton({ text: label, enabled: ready && settings.animated, onClick: () => {
          setPreviewAction(name); setPreviewVersion(++previewSequence.current);
        } }))),
      UI.Text({ text: scope, style: "labelLarge" }),
      UI.Text({ text: status, style: "bodyMedium" }),
    ])]),
    UI.FlowRow({ spacing: 8 }, [
      UI.Button({ text: "Save and open / apply settings", enabled: ready && !busy, onClick: () => action(async () => {
        const checked = validateSettings(settings), store = await config();
        store.settings = checked; await PluginConfig.flush(store);
        await openPet(checked);
      }, "Settings saved; Big Fat Fish is open") }),
      UI.Button({ text: "Request system overlay permission", enabled: !busy,
        onClick: () => action(async () => { await ToolPkg.ui.floatingWindows.requestPermission(); await describe(); }, "") }),
      UI.TextButton({ text: "Refresh status", enabled: !busy, onClick: () => action(describe, "") }),
    ]),
    UI.Card({ fillMaxWidth: true }, [UI.Column({ padding: 16, spacing: 16 }, [
      UI.Text({ text: "Appearance and interaction", style: "titleLarge" }),
      UI.Text({ text: `Size - ${settings.width} logical pixels` }),
      UI.Slider({ value: settings.width, min: 128, max: 320, divisions: 12, enabled: ready && !busy,
        onValueChange: value => changeSettings({ ...changes.current.latest, width: Math.round(value) }, true) }),
      toggle("Play animations", "Blinking and head turns, waving, eating from a bowl and chatter mouth shapes; off shows a static image.", "animated"),
      toggle("Walking display", "Play in-place stepping while idle; position can still be dragged freely.", "walk"),
      toggle("Mouse / touch pass-through", "Whole-window input passes through Big Fat Fish. Pass-through can be turned off directly on this settings page.", "clickThrough"),
      UI.Text({ text: "Tap to wave - double-tap to feed - hold to drag - long-press to chatter", style: "bodySmall" }),
      UI.Text({ text: "Chatter includes mouth and expression animation with preset lines in the bubble.", style: "bodySmall" }),
    ])]),
    UI.FlowRow({ spacing: 8 }, [
      UI.Button({ text: "Hide", enabled: !busy, onClick: () => action(() => ToolPkg.ui.floatingWindows.hide(WINDOW), "Hidden") }),
      UI.Button({ text: "Show", enabled: !busy, onClick: () => action(() => ToolPkg.ui.floatingWindows.show(WINDOW), "Shown") }),
      UI.Button({ text: "Close", enabled: !busy, onClick: () => action(() => ToolPkg.ui.floatingWindows.close(WINDOW), "Closed") }),
      UI.TextButton({ text: "Restore default settings", enabled: !busy, onClick: () => changeSettings({ ...DEFAULTS }) }),
    ]),
    UI.Text({ text: "DeepSeek community fan work, not an official plugin. Action assets: github.com/PC2005-cloud/dsh-pet, open-source use allowed, commercial use prohibited; the character follows CC BY-NC-SA 4.0. Full source and licensing in THIRD_PARTY_NOTICES.md.", style: "bodySmall" }),
  ];
  const [title, subtitle, preview, openActions, appearance, windowActions, attribution] = sections;
  return UI.LazyColumn({ padding: 20, spacing: 16, fillMaxSize: true, modifier: measure, onLoad: load }, [
    title, subtitle,
    width >= 900
      ? UI.Row({ key: "pet-panes", fillMaxWidth: true, spacing: 20, verticalAlignment: "start" }, [
        UI.Column({ weight: 1, spacing: 16 }, [preview, openActions]),
        UI.Column({ weight: 1, spacing: 16 }, [appearance, windowActions]),
      ])
      : UI.Column({ key: "pet-panes", fillMaxWidth: true, spacing: 16 }, [preview, openActions, appearance, windowActions]),
    attribution,
  ]);
}

export function registerToolPkg(): boolean {
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, runtime: "compose_dsl", screen: settingsPage,
    title: { zh: "大肥鱼桌宠", en: "Dafeiyu Pet", ru: "Питомец Дафэйюй" } });
  ToolPkg.registerUiRoute({ id: "pet", route: PET_ROUTE, runtime: "compose_dsl", screen: pet,
    title: { zh: "大肥鱼", en: "Dafeiyu", ru: "Дафэйюй" } });
  ToolPkg.registerNavigationEntry({ id: "settings", route: SETTINGS_ROUTE, surface: "toolbox", icon: "SmartToy",
    title: { zh: "大肥鱼桌宠", en: "Dafeiyu Pet", ru: "Питомец Дафэйюй" } });
  return true;
}
