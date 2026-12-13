import type { ComposeDslContext, ComposeNode } from '../../../../../types/v200/compose-dsl';
import { imageRequestFromFields, PACKAGE_NAME, PROVIDERS, VIDEO_PROVIDERS, displayProvider, providerById, videoProviderById } from '../catalog';
import type { GenerationResult, ToolResponse, VideoProviderId, VideoRequest } from '../model';

const LABELS: Record<string, string> = { model: '模型', size: '像素尺寸 · 例如 1024x1024', aspect_ratio: '画面比例 · 例如 16:9', resolution: '分辨率', count: '图片数量', negative_prompt: '负面提示词', optimize_prompt: '提示词优化', watermark: '水印', seed: '随机种子', reference_images: '参考图片 · URL 或文件路径，每行一张', style: '风格 · 仅 Recraft V2/V3', substyle: '子风格 · 仅 Recraft V2/V3', file_name: '保存名称（可选）', duration: '视频时长（秒）', reference_image: '参考图片 · URL 或文件路径', reference_video: '参考视频 URL', mode: '生成模式 · Kling std 或 pro', cfg_scale: 'CFG 贴合度 · 0 到 1', loop: '循环播放', generate_audio: '生成同步音频' };
const VIDEO_RESOLUTION_HINTS: Record<VideoProviderId, string> = { xai: '480p 或 720p', veo: '360p、720p、1080p 或 4k', wan: '720P 或 1080P', pixverse: '360p、540p、720p 或 1080p', minimax_video: '768P 或 1080P', kling: 'Kling 用 mode 控制质量，无分辨率选项', luma: '540p、720p、1080p 或 4k', runway: 'Runway 用画面比例控制尺寸', fal: '按 fal 模型支持填写，如 720p', seedance: '480p、720p、1080p 或 4k' };

/** Renders a shared generation flow with provider-specific capabilities and uniform results. */
export default function Workbench(ctx: ComposeDslContext): ComposeNode {
  const { UI, Modifier: M } = ctx, colors = ctx.MaterialTheme.colorScheme;
  const [providerId, setProviderId] = ctx.useState('provider', 'openai');
  const provider = providerById(providerId);
  const [mode, setMode] = ctx.useState<'image' | 'video'>('mode', 'image');
  const [videoProviderId, setVideoProviderId] = ctx.useState<VideoProviderId>('videoProvider', 'xai');
  const videoProvider = videoProviderById(videoProviderId);
  const current = mode === 'video' ? videoProvider : provider;
  const [prompt, setPrompt] = ctx.useState('prompt', '');
  const [forms, setForms] = ctx.useState<Record<string, Record<string, string>>>('forms', { ...Object.fromEntries(PROVIDERS.map(item => [item.id, { model: item.model }])), ...Object.fromEntries(VIDEO_PROVIDERS.map(item => [`video_${item.id}`, { model: item.model }])) });
  const formKey = mode === 'video' ? `video_${videoProviderId}` : provider.id, fields = forms[formKey];
  const [advanced, setAdvanced] = ctx.useState('advanced', false);
  const [settingsOpen, setSettingsOpen] = ctx.useState('settingsOpen', false);
  const [envValues, setEnvValues] = ctx.useState<Record<string, string>>('envValues', {});
  const [settingsReady, setSettingsReady] = ctx.useState('settingsReady', false);
  const [busy, setBusy] = ctx.useState('busy', '');
  const lock = ctx.useRef('operationLock', false);
  const [notice, setNotice] = ctx.useState('notice', '');
  const [error, setError] = ctx.useState('error', '');
  const [history, setHistory] = ctx.useState<GenerationResult[]>('history', []);
  const historyRef = ctx.useRef<GenerationResult[]>('historyRef', history);
  const credentialKeys = [current.apiKey, ...(current.id === 'kling' ? ['KLING_SECRET_KEY'] : []), ...(current.endpointKey ? [current.endpointKey] : []), ...((mode === 'image' && provider.options.includes('reference_images') && provider.id !== 'flux') || (mode === 'video' && (videoProvider.id === 'wan' || videoProvider.id === 'luma')) ? ['BEEIMG_API_KEY'] : [])];

  ctx.useEffect('credentials', () => {
    let active = true;
    setSettingsReady(false);
    setError('');
    /** Loads the selected provider's credentials from the unified package namespace. */
    async function load(): Promise<void> {
      try {
        const entries = await Promise.all(credentialKeys.map(async key => {
          const value = await Tools.SoftwareSettings.readEnvironmentVariable(PACKAGE_NAME, key);
          return [key, value.value ?? ''];
        }));
        if (active) { setEnvValues(Object.fromEntries(entries)); setSettingsReady(true); }
      } catch (cause) { if (active) setError(String(cause)); }
    }
    void load();
    return () => { active = false; };
  }, [current.id]);

  /** Updates only the current method's form, preserving each provider's independent inputs. */
  function edit(key: string, value: string): void { setForms({ ...forms, [formKey]: { ...fields, [key]: value } }); }

  /** Serializes side effects and displays the actual failure without issuing another request. */
  async function run(label: string, action: () => Promise<void>): Promise<void> {
    if (lock.current) return;
    lock.current = true; setBusy(label); setError(''); setNotice('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { lock.current = false; setBusy(''); }
  }

  /** Persists only the fields shown for the current provider through the existing settings API. */
  async function saveSettings(): Promise<void> {
    await run('正在保存配置…', async () => {
      for (const key of credentialKeys) await Tools.SoftwareSettings.writeEnvironmentVariable(PACKAGE_NAME, key, envValues[key].trim());
      setNotice(`${current.title} 配置已保存。`);
    });
  }

  /** Selects image resources through the cross-platform host picker. */
  async function pickReference(): Promise<void> {
    await run('正在选择参考图片…', async () => {
      const picked = await ctx.openFilePicker({ picker: 'image', allowMultiple: mode === 'image' });
      if (picked.cancelled) return;
      edit(mode === 'image' ? 'reference_images' : 'reference_image', picked.files.map(file => file.path).join('\n'));
    });
  }

  /** Invokes the exact same public generation tool used by assistant tool calls. */
  async function generate(): Promise<void> {
    await run(mode === 'image' ? '正在生成图片，请稍候…' : '正在生成视频，请稍候…', async () => {
      let request: Record<string, unknown>;
      if (mode === 'image') request = { ...imageRequestFromFields(provider.id, prompt, fields) };
      else {
        const video: VideoRequest = { provider: videoProviderId, prompt };
        for (const [key, value] of Object.entries(fields)) {
          if (!value.trim()) continue;
          if (key === 'duration' || key === 'seed' || key === 'cfg_scale') (video as unknown as Record<string, unknown>)[key] = Number(value);
          else if (key === 'optimize_prompt' || key === 'watermark' || key === 'loop' || key === 'generate_audio') (video as unknown as Record<string, unknown>)[key] = value === 'true';
          else (video as unknown as Record<string, unknown>)[key] = value.trim();
        }
        request = { ...video };
      }
      const response = await ctx.callTool<ToolResponse<GenerationResult>>(`${PACKAGE_NAME}:generate_${mode}`, request);
      if (!response.success || !response.data) throw new Error(response.message);
      const next = [response.data, ...historyRef.current].slice(0, 20);
      historyRef.current = next; setHistory(next); setNotice('生成完成，文件已保存。');
    });
  }

  /** Builds a consistent labeled parameter field with the native Compose input component. */
  function field(key: string): ComposeNode {
    if (key === 'optimize_prompt' || key === 'watermark' || key === 'loop' || key === 'generate_audio') return UI.Column({ spacing: 6 }, [
      UI.Text({ text: LABELS[key], style: 'labelLarge' }),
      UI.FlowRow({ spacing: 6, runSpacing: 6 }, [['', '默认'], ['true', '开启'], ['false', '关闭']].map(([value, text]) => choice(text, fields[key] === value || fields[key] === undefined && value === '', () => edit(key, value)))),
    ]);
    return UI.TextField({ label: LABELS[key], value: fields[key] ?? '', onValueChange: value => edit(key, value), singleLine: key !== 'reference_images' && key !== 'negative_prompt', minLines: key === 'reference_images' ? 2 : 1, maxLines: 5, readOnly: !!busy, fillMaxWidth: true,
      ...(key === 'resolution' ? { supportingText: UI.Text({ text: mode === 'video' ? VIDEO_RESOLUTION_HINTS[videoProviderId] : 'nano-banana-pro 支持 1K、2K、4K' }) } : {}) });
  }

  /** Presents selected and unselected choices through their respective native button contracts. */
  function choice(text: string, selected: boolean, onClick: () => void): ComposeNode {
    return selected ? UI.Button({ text, enabled: !busy, onClick }) : UI.OutlinedButton({ enabled: !busy, onClick }, UI.Text({ text }));
  }

  /** Renders a themed section that fits both narrow and wide plugin pages. */
  function card(title: string, children: ComposeNode[]): ComposeNode {
    return UI.Card({ fillMaxWidth: true }, UI.Column({ padding: 18, spacing: 14, fillMaxWidth: true, horizontalAlignment: 'start' }, [UI.Text({ text: title, style: 'titleMedium', fontWeight: '600' }), ...children]));
  }

  const options = mode === 'video' ? videoProvider.options : provider.options;
  const basic = options.filter(key => ['size', 'aspect_ratio', 'resolution', 'count', 'reference_images', 'reference_image', 'reference_video', 'duration'].includes(key));
  const extra = options.filter(key => !basic.includes(key));
  const content: ComposeNode[] = [
    UI.Row({ fillMaxWidth: true, verticalAlignment: 'center' }, [UI.Icon({ name: 'palette', size: 30, tint: colors.primary }), UI.Spacer({ width: 12 }), UI.Column({ weight: 1, horizontalAlignment: 'start', spacing: 4 }, [UI.Text({ text: '生图工作台', style: 'headlineSmall', fontWeight: '600' }), UI.Text({ text: '选择一种方式，把想象变成图片', style: 'bodyMedium', color: colors.onSurfaceVariant })])]),
    card('生图方式', [UI.FlowRow({ spacing: 8 }, (['image', 'video'] as const).map(value => choice(value === 'image' ? '生成图片' : '生成视频', mode === value, () => setMode(value)))),
      UI.FlowRow({ spacing: 8, runSpacing: 8, fillMaxWidth: true }, (mode === 'video' ? VIDEO_PROVIDERS : PROVIDERS).map(item => choice(item.title, item.id === current.id, () => { if (mode === 'video') setVideoProviderId(item.id as VideoProviderId); else setProviderId(item.id); setNotice(''); }))), UI.Text({ text: current.description, color: colors.onSurfaceVariant }),
      UI.TextButton({ text: settingsOpen ? '收起接口配置' : '配置 API Key 与接口', enabled: !busy, onClick: () => setSettingsOpen(!settingsOpen) }),
      ...(!settingsReady ? [UI.Text({ text: '正在读取配置…', style: 'bodySmall' })] : !envValues[current.apiKey]?.trim() ? [UI.Text({ text: '首次使用请先配置此方式的 API Key。', color: colors.primary })] : []),
    ]),
  ];
  if (settingsOpen && settingsReady) content.push(card('接口配置', [
    ...credentialKeys.map(key => UI.TextField({ label: key === current.apiKey ? `${current.title} API Key` : key === 'KLING_SECRET_KEY' ? 'Kling Secret Key' : key === 'BEEIMG_API_KEY' ? 'Beeimg API Key（本地参考图上传）' : '接口地址（可选）', value: envValues[key], onValueChange: value => setEnvValues({ ...envValues, [key]: value }), isPassword: key.includes('KEY') || key.includes('SECRET'), singleLine: true, fillMaxWidth: true, readOnly: !!busy, ...(key === current.endpointKey ? { placeholder: current.endpoint } : {}) })),
    UI.Button({ text: '保存配置', enabled: !busy, onClick: saveSettings }),
  ]));
  content.push(card(mode === 'image' ? '画面描述' : '视频描述', [
    UI.TextField({ label: '提示词', placeholder: '描述主体、场景、风格、光线和构图…', value: prompt, onValueChange: setPrompt, minLines: 4, maxLines: 10, fillMaxWidth: true, readOnly: !!busy }),
    field('model'), ...basic.map(field),
    ...(provider.options.includes('reference_images') && mode === 'image' || mode === 'video' && videoProvider.options.includes('reference_image') ? [UI.TextButton({ text: '选择参考图片', enabled: !busy, onClick: pickReference })] : []),
    ...(mode === 'image' && provider.options.includes('reference_images') && provider.id !== 'flux' ? [UI.Text({ text: '本地参考图会上传到 Beeimg，再提交给所选服务；需配置 Beeimg API Key。也可直接填写公网图片 URL。', style: 'bodySmall', color: colors.onSurfaceVariant })] : []),
    ...(mode === 'image' && provider.id === 'flux' ? [UI.Text({ text: 'Flux 本地参考图以 data URL 直接发送，不经过 Beeimg。', style: 'bodySmall', color: colors.onSurfaceVariant })] : []),
    UI.TextButton({ text: advanced ? '收起更多参数' : '更多参数', enabled: !busy, onClick: () => setAdvanced(!advanced) }),
    ...(advanced ? [...extra.map(field), field('file_name')] : []),
    UI.Button({ text: busy || (mode === 'image' ? '开始生图' : '开始生成视频'), enabled: !busy && !!prompt.trim() && settingsReady, onClick: generate, fillMaxWidth: true }),
    ...(busy ? [UI.LinearProgressIndicator({ fillMaxWidth: true })] : []),
  ]));
  if (error) content.push(UI.SelectionContainer({}, UI.Text({ text: error, color: colors.error })));
  if (notice) content.push(UI.Text({ text: notice, color: colors.primary }));
  if (history.length === 0) content.push(card('生成结果', [UI.Icon({ name: 'image', size: 42, tint: colors.onSurfaceVariant }), UI.Text({ text: '生成的图片与视频会显示在这里。文件保存在插件目录，当前页面保留最近 20 次结果。', color: colors.onSurfaceVariant })]));
  content.push(card('图片编辑', [UI.Text({ text: '编辑、扩展画布、放大、向量化、去背景与反推提示词请在聊天中使用 image_workbench:edit_image、outpaint_image、upscale_image、vectorize_image、remove_background_image、interrogate_image。密钥探测请用 test_key。', style: 'bodySmall', color: colors.onSurfaceVariant })]));
  for (const item of history) content.push(card(`${displayProvider(item.provider).title} · ${item.model}`, [
    UI.Text({ text: item.prompt, maxLines: 3, color: colors.onSurfaceVariant }),
    ...item.assets.map(asset => UI.Column({ spacing: 8, fillMaxWidth: true }, [item.kind === 'image' ? UI.Image({ uri: asset.uri, height: 320, fillMaxWidth: true, contentScale: 'fit', contentDescription: item.prompt }) : UI.Markdown({ text: asset.markdown }), UI.SelectionContainer({}, UI.Text({ text: asset.uri, style: 'bodySmall', color: colors.onSurfaceVariant }))])),
    UI.FlowRow({ spacing: 8, runSpacing: 8 }, [UI.TextButton({ text: '复用描述', enabled: !busy, onClick: () => setPrompt(item.prompt) }), UI.TextButton({ text: '复制结果引用', enabled: !busy, onClick: async () => { await run('正在复制…', async () => { await Tools.System.setClipboardText(item.markdown); setNotice('结果引用已复制。'); }); } })]),
  ]));
  return UI.ScrollArea({ fillMaxSize: true }, UI.Box({ fillMaxWidth: true, contentAlignment: 'topCenter', padding: 16 }, UI.Column({ modifier: M.widthIn(0, 1000), fillMaxWidth: true, spacing: 16, horizontalAlignment: 'start' }, content)));
}
