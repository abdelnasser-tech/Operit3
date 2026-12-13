import { createPreviewStorage } from "./preview-storage";
import type { LiveControl } from "./live-control";
import { StudioService } from "../src/service";
import type { Request, Snapshot, Project } from "../src/shared/model";
declare global {
  interface Window {
    musicStudioControl?: LiveControl;
    MusicHost?: { getTheme(): Promise<{ brightness: string }>; request(request: Request): Promise<unknown>; saveFile(name: string, base64: string): Promise<unknown> };
    __musicTest?: { audition(): unknown; navigation(): unknown; editor(): unknown; project(): Project; snapshot(): Promise<Snapshot>; request(request: Request): Promise<unknown>; render(includeAudio?: boolean): Promise<{ peak: number; bytes: number; dropped: number; audio?: string }>; play(): Promise<void>; stop(): void; state(): unknown };
  }
}
/** Browser preview uses the same transaction service, but never masquerades as a host connection. */
const preview = new StudioService(createPreviewStorage());
export const hostMode = (): boolean => Boolean(window.MusicHost);
export async function request<T = Snapshot>(value: Request): Promise<T> {
  if (window.MusicHost) return await window.MusicHost.request(value) as T;
  // A packaged studio must not fork into browser storage while the bridge is attaching.
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) throw new Error("The MusicHost bridge is not connected yet. Reopen the plugin page; the project was not written to temporary browser storage.");
  return await preview.request(value) as T;
}
export function base64(bytes: Uint8Array): string { let result = ""; for (let i = 0; i < bytes.length; i += 8192) result += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(result); }
export async function saveFile(name: string, bytes: Uint8Array): Promise<string> {
  if (window.MusicHost) {
    const result = await window.MusicHost.saveFile(name, base64(bytes)) as { cancelled?: unknown; path?: unknown } | null;
    if (!result || typeof result.cancelled !== "boolean") throw new Error("The host returned no valid save result. Update the app and reopen Music Studio");
    if (result.cancelled) throw new Error("Export cancelled, no file saved");
    if (typeof result.path !== "string" || !result.path.trim()) throw new Error("The host returned no save path, so the file export is unconfirmed");
    return result.path;
  }
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: name.endsWith(".wav") ? "audio/wav" : "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); return `Browser download: ${name}`;
}
