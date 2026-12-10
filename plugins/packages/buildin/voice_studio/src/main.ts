import settingsScreen from "./settings.ui.js";
import { loadVoiceStudioConfig, normalizeVoiceStudioConfig, saveVoiceStudioConfig, type VoiceStudioConfig } from "./config";
import type { HttpRequest, HttpResponse, UploadRequest, VoiceRuntime } from "./tts";
import type { HostVoiceRuntime } from "./voice";

const SETTINGS_ROUTE = "toolpkg:com.operit.voice_studio:ui:settings";

/** Reads or saves settings through the plugin's main runtime. */
export async function settingsRequest(request: { action: "read" | "save" } & Partial<VoiceStudioConfig>): Promise<VoiceStudioConfig> {
  const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  if (request.action === "save") {
    const stored = await loadVoiceStudioConfig(deps);
    const next = normalizeVoiceStudioConfig({ ...stored, ...request });
    await saveVoiceStudioConfig(deps, next);
    return next;
  }
  if (request.action !== "read") throw new Error("Unknown voice studio settings action");
  return loadVoiceStudioConfig(deps);
}

ToolPkg.ipc.on("voice_studio.settings", settingsRequest);

/** Registers the settings UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "语音工作室", en: "Voice Studio" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "voice-studio-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "RecordVoiceOver", order: 200 });
  return true;
}

export function defaultRuntime(): VoiceRuntime {
  return {
    async http(request: HttpRequest): Promise<HttpResponse> {
      const response: any = await Tools.Net.http({
        url: request.url,
        method: request.method,
        headers: request.headers,
        body: request.body,
        ...(request.responseType ? { responseType: request.responseType } : {}),
      });
      return {
        status: typeof response?.statusCode === "number" ? response.statusCode : 0,
        body: String(response?.content ?? ""),
        ok: typeof response?.statusCode === "number" && response.statusCode >= 200 && response.statusCode < 300,
        contentBase64: typeof response?.contentBase64 === "string" ? response.contentBase64 : undefined,
      };
    },
    async upload(request: UploadRequest): Promise<HttpResponse> {
      const response: any = await Tools.Net.uploadFile({
        url: request.url,
        method: request.method ?? "POST",
        headers: request.headers,
        form_data: request.formData,
        files: request.files,
      });
      return {
        status: typeof response?.statusCode === "number" ? response.statusCode : 0,
        body: String(response?.content ?? ""),
        ok: typeof response?.statusCode === "number" && response.statusCode >= 200 && response.statusCode < 300,
        contentBase64: typeof response?.contentBase64 === "string" ? response.contentBase64 : undefined,
      };
    },
  };
}

export function defaultHostVoiceRuntime(): HostVoiceRuntime {
  return {
    async listTtsConfigs() {
      const result: any = await Tools.Tts.listConfigs();
      const configs = Array.isArray(result?.configs) ? result.configs : [];
      return configs.map((c: any) => ({
        id: String(c?.id ?? ""),
        name: String(c?.name ?? ""),
        providerType: String(c?.providerType ?? ""),
        voice: String(c?.voice ?? ""),
      }));
    },
    async getCurrentTtsConfigId() {
      const result: any = await Tools.Tts.getCurrentConfigId();
      return String(result?.configId ?? result?.id ?? "");
    },
    async speak(request) {
      const result: any = await Tools.Tts.speak(request);
      return {
        providerType: String(result?.providerType ?? ""),
        started: result?.started === true,
        speed: typeof result?.speed === "number" ? result.speed : 1,
        pitch: typeof result?.pitch === "number" ? result.pitch : 1,
      };
    },
    async synthesize(request) {
      const result: any = await Tools.Tts.synthesize(request);
      const segments = Array.isArray(result?.segments) ? result.segments : [];
      return {
        segments: segments.map((s: any) => ({
          audio: Array.isArray(s?.audio) ? s.audio : [],
          contentType: String(s?.contentType ?? ""),
        })),
      };
    },
    async transcribe(request) {
      const result: any = await Tools.Stt.transcribe(request);
      return { text: String(result?.text ?? "") };
    },
  };
}

export { loadVoiceStudioConfig, saveVoiceStudioConfig, normalizeVoiceStudioConfig, defaultVoiceStudioConfig } from "./config";
