import type { ComposeDslContext, ComposeNode } from "../../../../../types/v200/compose-dsl";
import { callAdmin } from "../admin.js";
import type { Mode, ModeContext } from "../mode.js";
import type { Settings } from "../api.js";

const emotions: Record<string, string> = { crying: "Crying", like_you: "Love you", happy: "Happy", surprised: "Surprised", miss_you: "Miss you", speechless: "Speechless", angry: "Angry", confused: "Confused", sad: "Sad" };

/** Recreates the role-bound Operit1 settings with native cards and direct manipulation. */
export default function screen(ctx: ComposeDslContext): ComposeNode {
  const [context, setContext] = ctx.useState<ModeContext | null>("context", null);
  const current = ctx.useRef<ModeContext | null>("current", null);
  const saves = ctx.useRef<Promise<void>>("saves", Promise.resolve());
  const revision = ctx.useRef("revision", 0);
  const [status, setStatus] = ctx.useState("status", "");
  const [error, setError] = ctx.useState("error", "");
  const [page, setPage] = ctx.useState("page", "settings");
  const [category, setCategory] = ctx.useState("category", "happy");
  const [imageUrl, setImageUrl] = ctx.useState("imageUrl", "");
  const [previews, setPreviews] = ctx.useState<Record<string, string[]>>("previews", {});
  const colors = ctx.MaterialTheme.colorScheme;

  /** Loads the current character binding through the authoritative settings channel. */
  async function load(): Promise<void> {
    try { const value = await callAdmin({ action: "mode.get" }); current.current = value; setContext(value); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
  }

  /** Saves complete edits in order while preserving immediate local form interaction. */
  function update(changes: Partial<Mode>, settings: Partial<Settings> = {}): void {
    const previous = current.current;
    if (previous === null) throw new Error("Waifu settings are not loaded");
    const mode = { ...previous.mode, ...changes, settings: { ...previous.mode.settings, ...settings } };
    const next = { ...previous, mode };
    current.current = next; setContext(next); setError(""); setStatus("Saving...");
    const version = ++revision.current;
    saves.current = saves.current.then(async () => {
      await callAdmin({ action: "mode.set", selection: next.target.selection, mode });
      if (version === revision.current) setStatus("Auto-saved");
    }).catch(failure => { setStatus(""); setError(failure instanceof Error ? failure.message : String(failure)); });
  }

  /** Resolves image previews through packaged resources without exposing resource identifiers. */
  async function showEmojis(): Promise<void> {
    if (current.current === null) return;
    try { setPreviews(await callAdmin({ action: "emoji.previews", emojis: current.current.mode.settings.emojis })); setPage("emojis"); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
  }

  /** Replaces one category while keeping the same role-bound image configuration. */
  async function imagesChanged(images: string[]): Promise<void> {
    if (current.current === null) return;
    const emojis = { ...current.current.mode.settings.emojis };
    if (images.length === 0) delete emojis[category]; else emojis[category] = images;
    update({}, { emojis });
    setPreviews(await callAdmin({ action: "emoji.previews", emojis }));
  }

  /** Imports selected image files into plugin-owned durable Host storage. */
  async function importImages(): Promise<void> {
    try {
      const picked = await ctx.openFilePicker({ picker: "image", allowMultiple: true, mimeTypes: ["image/*"] });
      if (picked.cancelled) return;
      const files = picked.files.map(file => {
        if (file.name === undefined) throw new Error("The file picker returned no image file name");
        return { path: file.path, name: file.name };
      });
      const paths = await callAdmin({ action: "emoji.import", files });
      const existing = current.current!.mode.settings.emojis[category];
      await imagesChanged(existing === undefined ? paths : [...existing, ...paths]);
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
  }

  /** Creates a Material settings card with a consistent icon, title and body. */
  function card(icon: string, title: string, children: ComposeNode[], highlight = false): ComposeNode {
    return ctx.UI.Card({ fillMaxWidth: true, containerColor: highlight ? colors.secondaryContainer : colors.surfaceContainerLow, shape: { cornerRadius: 16 } },
      ctx.UI.Column({ padding: 16, spacing: 12, fillMaxWidth: true }, [
        ctx.UI.Row({ spacing: 12, verticalAlignment: "center" }, [ctx.UI.Icon({ name: icon, size: 22, tint: colors.primary }), ctx.UI.Text({ text: title, style: "titleMedium" })]), ...children,
      ]));
  }

  /** Renders explanatory text using the theme's secondary foreground. */
  function description(text: string): ComposeNode { return ctx.UI.Text({ text, style: "bodyMedium", color: colors.onSurfaceVariant }); }

  /** Renders a full-width native switch with its original explanatory copy. */
  function toggle(title: string, text: string, checked: boolean, onCheckedChange: (value: boolean) => void, enabled = true): ComposeNode {
    return ctx.UI.Row({ fillMaxWidth: true, horizontalArrangement: "spaceBetween", verticalAlignment: "center", spacing: 16 }, [
      ctx.UI.Column({ weight: 1, spacing: 4 }, [ctx.UI.Text({ text: title, style: "titleMedium" }), description(text)]),
      ctx.UI.Switch({ checked, onCheckedChange, enabled }),
    ]);
  }

  if (context === null) return ctx.UI.Column({ fillMaxSize: true, padding: 24, spacing: 16, onLoad: load }, [description("Reading Waifu settings for the current character..."), ctx.UI.Text({ text: error, color: colors.error })]);
  const { mode, target } = context, settings = mode.settings;
  const feedback = [ctx.UI.Text({ text: error, color: colors.error }), description(status)];

  if (page === "emojis") {
    const images = settings.emojis[category];
    const sources = images === undefined ? [] : images;
    const previewImages = previews[category];
    return ctx.UI.LazyColumn({ fillMaxSize: true, padding: 16, spacing: 12 }, [
      ctx.UI.Row({ spacing: 8, verticalAlignment: "center" }, [ctx.UI.IconButton({ icon: "ArrowBack", onClick: () => setPage("settings") }), ctx.UI.Text({ text: "Manage custom emoji packs", style: "headlineSmall" })]),
      description(`Manage emoji images for "${target.name}". The AI picks images from the matching category by emotion.`),
      ctx.UI.FlowRow({ spacing: 8, fillMaxWidth: true }, Object.entries(emotions).map(([key, title]) => (key === category ? ctx.UI.Button : ctx.UI.OutlinedButton)({ text: title, onClick: () => setCategory(key) }))),
      card("EmojiEmotions", `${emotions[category]} - ${sources.length} images`, [
        ctx.UI.Button({ text: "Import images from device", onClick: importImages }),
        ctx.UI.TextField({ label: "Image URL", value: imageUrl, onValueChange: setImageUrl, singleLine: true, fillMaxWidth: true }),
        ctx.UI.Button({ text: "Add image URL", enabled: imageUrl.trim() !== "", onClick: async () => {
          try {
            const url = imageUrl.trim();
            if (!/^https?:\/\/[^\s<>]+$/u.test(url)) throw new Error("Enter an HTTP or HTTPS image URL");
            await imagesChanged([...sources, url]); setImageUrl("");
          } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
        } }),
      ]),
      ctx.UI.FlowRow({ spacing: 12, fillMaxWidth: true }, sources.map((_source, index) => ctx.UI.Card({ width: 140 }, ctx.UI.Column({ padding: 8, spacing: 4 }, [
        ctx.UI.Image({ uri: previewImages![index], width: 124, height: 124, contentScale: "fit", contentDescription: `${emotions[category]} emoji ${index + 1}` }),
        ctx.UI.TextButton({ text: "Remove", onClick: () => imagesChanged(sources.filter((_image, position) => position !== index)) }),
      ])))), ...feedback,
    ]);
  }

  return ctx.UI.LazyColumn({ fillMaxSize: true, padding: 16, spacing: 12 }, [
    card("Face", "Waifu Mode", [description("Split AI replies into sentence bubbles with typing rhythm and emoji packs for a more natural conversation.")], true),
    card("Link", "Bound to character card", [ctx.UI.Text({ text: target.name, style: "titleMedium", color: colors.primary }), description("Settings follow the current character card or group and apply in ordinary chat.")], true),
    card("ChatBubbleOutline", "Chat mode", [toggle("Enable Waifu Mode", "AI replies are sent by sentence, each sentence as its own bubble.", mode.enabled, enabled => update({ enabled }))]),
    card("Forum", "Merged sending", [toggle("Merge consecutive messages", "When short messages are sent consecutively, they merge into one message for the AI after a pause; continuous sending waits at most 15 seconds.", mode.mergeSend, mergeSend => update({ mergeSend })),
      ...(mode.mergeSend ? [description(`Send after waiting ${(mode.mergeDelayMs / 1000).toFixed(1)} seconds`), ctx.UI.Slider({ min: 500, max: 10000, divisions: 95, value: mode.mergeDelayMs, label: `${mode.mergeDelayMs} ms`, onValueChange: value => update({ mergeDelayMs: Math.round(value) }) })] : []),
    ]),
    card("Speed", "Typing speed", [description(`About ${(1000 / settings.charDelayMs).toFixed(1)} characters per second`),
      ctx.UI.Row({ verticalAlignment: "center", spacing: 8 }, [description("Fast"), ctx.UI.Slider({ weight: 1, min: 200, max: 1000, divisions: 40, value: settings.charDelayMs, label: `${settings.charDelayMs} ms`, onValueChange: value => update({}, { charDelayMs: Math.round(value) }) }), description("Slow")]),
      description(`Per-character delay ${settings.charDelayMs} milliseconds. The first sentence shows immediately; later sentences wait by length, at most 3 seconds each.`),
    ]),
    card("TextFields", "Remove sentence-final punctuation", [toggle("Remove punctuation", "Remove periods, question marks and exclamation marks at the end of each sentence, keeping links and code.", settings.removePunctuation, removePunctuation => update({}, { removePunctuation }))]),
    card("EditNote", "Custom Waifu prompt", [description("Custom extra prompt for Waifu Mode."), ctx.UI.TextField({ label: "Extra prompt", value: settings.customPrompt, onValueChange: customPrompt => update({}, { customPrompt }), singleLine: false, minLines: 4, maxLines: 8, fillMaxWidth: true }), description("This content is appended to the system prompt as extra Waifu Mode rules.")]),
    card("EmojiEmotions", "Emoji packs", [toggle("Enable emoji packs", "Insert emoji images by emotion during conversation to strengthen expression.", settings.enableEmoticons, enableEmoticons => update({}, { enableEmoticons })), description(`Available emotions: ${Object.entries(emotions).filter(([key]) => settings.emojis[key] !== undefined).map(([, title]) => title).join(", ")}`)]),
    ctx.UI.Card({ fillMaxWidth: true, modifier: ctx.Modifier.clickable(showEmojis) }, ctx.UI.Row({ padding: 16, spacing: 12, verticalAlignment: "center" }, [ctx.UI.Icon({ name: "PhotoLibrary", tint: colors.primary }), ctx.UI.Column({ weight: 1, spacing: 4 }, [ctx.UI.Text({ text: "Manage custom emoji packs", style: "titleMedium" }), description("Preview, import or remove images for each emotion category")]), ctx.UI.Icon({ name: "ChevronRight" })])),
    card("PhotoCamera", "Selfie", [toggle("Enable selfie", "Allow the AI to use the configured drawing tool when you ask for a selfie.", settings.enableSelfie, enableSelfie => update({}, { enableSelfie })),
      ...(settings.enableSelfie ? [ctx.UI.TextField({ label: "Character appearance keywords", value: settings.selfiePrompt, onValueChange: selfiePrompt => update({}, { selfiePrompt }), singleLine: false, minLines: 4, maxLines: 8, fillMaxWidth: true }), description("These keywords keep the character appearance consistent in selfies. The drawing service is configured in tools.")] : []),
    ]),
    card("Info", "Mode notes", [description("Ordinary mode shows the full reply at once; Waifu Mode shows sentence bubbles.\nSmart delay is computed from sentence length, and consecutive input can merge after a pause.\nEmotion tags become emoji images automatically; thinking and tool results keep their own display.\nSettings save automatically and apply to the next reply.")]),
    ...feedback,
  ]);
}
