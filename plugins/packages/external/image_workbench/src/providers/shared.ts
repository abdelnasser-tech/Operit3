import type { ImageRequest, ProviderId, VideoProviderId } from '../model';

export type ResolvedImageRequest = ImageRequest & { model: string };
export interface SavedFile { file_path: string }
export interface ProviderResult { prompt: string; model: string; files: SavedFile[] }

/** Reads the selected service's credential without exposing it in results or diagnostics. */
export function apiKey(name: string): string {
  const value = getEnv(name)?.trim();
  if (!value) throw new Error(`Configure ${name}.`);
  return value;
}

/** Resolves a documented API base or exact endpoint into one canonical endpoint. */
export function endpoint(key: string, defaultBase: string, prefix: string, resource: string): string {
  const configured = getEnv(key)?.trim();
  const base = (configured ? configured : defaultBase).replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s?#]+$/.test(base)) throw new Error(`Invalid API address: ${key}`);
  const suffix = `${prefix}/${resource}`;
  if (base.endsWith(suffix)) return base;
  return base.endsWith(prefix) ? `${base}/${resource}` : `${base}${suffix}`;
}

/** Sends one JSON request through the platform-neutral Host HTTP client. */
export async function request<T>(url: string, key: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  return requestCustom<T>(url, body, { Authorization: `Bearer ${key}`, ...headers });
}

/** Sends one JSON request with caller-supplied headers and no Bearer token (BFL x-key, PixVerse API-KEY, Gemini x-goog-api-key). */
export async function requestCustom<T>(url: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const client = OkHttp.newBuilder().connectTimeout(600000).readTimeout(600000).writeTimeout(600000).build();
  const builder = client.newRequest().url(url).method(body === undefined ? 'GET' : 'POST').headers({ accept: 'application/json', 'content-type': 'application/json', ...headers });
  if (body !== undefined) builder.body(JSON.stringify(body), 'json');
  const response = await builder.build().execute();
  if (!response.isSuccessful()) throw new Error(`Generation service request failed (HTTP ${response.statusCode}): ${response.content}`);
  return JSON.parse(response.content) as T;
}

/** Probes an endpoint without throwing on error status, so a key test can tell 401/403 (key rejected) from other statuses (key accepted). */
export async function probe(url: string, headers: Record<string, string> = {}): Promise<{ status: number; content: string }> {
  const client = OkHttp.newBuilder().connectTimeout(30000).readTimeout(30000).writeTimeout(30000).build();
  const response = await client.newRequest().url(url).method('GET').headers({ accept: 'application/json', ...headers }).build().execute();
  return { status: response.statusCode, content: response.content };
}

/** Builds a fresh per-request trace id for services that require one on every call (PixVerse Ai-trace-id). */
export function traceId(): string {
  return `${Date.now().toString(16)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Derives the DashScope task-query URL from any DashScope service URL. */
export function dashscopeTaskUrl(serviceUrl: string, taskId: string): string {
  const marker = '/api/v1/';
  const index = serviceUrl.indexOf(marker);
  if (index < 0) throw new Error('DashScope API address is invalid, cannot query the task.');
  return `${serviceUrl.slice(0, index + marker.length)}tasks/${encodeURIComponent(taskId)}`;
}

/** Requires an explicit nonempty string in a service response. */
export function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`The service returned no valid ${label}.`);
  return value;
}

/** Polls only declared processing states and propagates transport, parsing and service failures. */
export async function poll<T>(query: () => Promise<T>, state: (value: T) => 'pending' | 'done', interval: number): Promise<T> {
  const deadline = Date.now() + 600000;
  while (Date.now() < deadline) {
    const value = await query();
    if (state(value) === 'done') return value;
    await Tools.System.sleep(interval);
  }
  throw new Error('Generation task waited over 10 minutes; check the task status on the service side.');
}

/** Creates a provider output directory through VFS and reports actual filesystem failures. */
async function directory(provider: ProviderId | VideoProviderId): Promise<string> {
  const root = getPluginConfigDir();
  for (const path of [root, `${root}/generations`, `${root}/generations/${provider}`]) {
    const exists = await Tools.Files.exists(path);
    if (!exists.exists) {
      const created = await Tools.Files.mkdir(path);
      if (!created.successful) throw new Error(`Cannot create generation directory: ${created.details}`);
    }
  }
  return `${root}/generations/${provider}`;
}

/** Creates a readable output name without overwriting prior generations. */
function fileName(custom: string | undefined, extension: string): string {
  const prefix = custom === undefined ? 'generation' : custom.trim();
  if (!prefix || /[\\/:*?"<>|]/.test(prefix) || prefix === '.' || prefix === '..') throw new Error('Save name must not be empty or contain directories or special characters.');
  return `${prefix.slice(0, 64)}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${extension}`;
}

/** Saves one explicitly encoded image into the current plugin's VFS output tree. */
export async function saveBase64(provider: ProviderId | VideoProviderId, content: string, extension: 'png' | 'jpeg' | 'mp4' | 'svg' | 'webp', custom?: string): Promise<SavedFile> {
  requiredString(content, 'image content');
  const path = `${await directory(provider)}/${fileName(custom, extension)}`;
  const written = await Tools.Files.writeBinary(path, content);
  if (!written.successful) throw new Error(`Failed to save image: ${written.details}`);
  return { file_path: path };
}

/** Downloads one remote asset directly into VFS through the existing Host file tool. */
export async function saveRemote(provider: ProviderId | VideoProviderId, url: string, extension: 'png' | 'jpeg' | 'mp4' | 'svg' | 'webp', custom?: string): Promise<SavedFile> {
  requiredString(url, 'file URL');
  if (!/^https?:\/\//.test(url)) throw new Error('The generation service returned an invalid file URL.');
  const path = `${await directory(provider)}/${fileName(custom, extension)}`;
  const downloaded = await Tools.Files.download(url, path);
  if (!downloaded.successful) throw new Error(`Failed to download generated file: ${downloaded.details}`);
  return { file_path: path };
}

/** Maps a selected image's extension to an explicit supported upload media type. */
export function imageMime(path: string): string {
  const match = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(path);
  const types: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' };
  const type = match && types[match[1].toLowerCase()];
  if (!type) throw new Error('Reference image needs a supported image extension.');
  return type;
}

/** Encodes a selected local image as a data URI and leaves public URLs unchanged. */
export async function imageDataUri(uri: string): Promise<string> {
  if (/^https?:\/\//.test(uri)) return uri;
  const content = await Tools.Files.readBinary(uri);
  return `data:${imageMime(uri)};base64,${requiredString(content.contentBase64, 'reference image content')}`;
}

/** Uploads explicitly selected local references and leaves public image URLs unchanged. */
export async function referenceUrls(images: string[] = []): Promise<string[]> {
  const urls: string[] = [];
  for (const image of images) {
    if (/^https?:\/\//.test(image)) { urls.push(image); continue; }
    const response = await Tools.Net.uploadFile({ url: 'https://beeimg.com/api/upload/file/json/', method: 'POST', form_data: { apikey: apiKey('BEEIMG_API_KEY') }, files: [{ field_name: 'file', file_path: image, content_type: imageMime(image) }] });
    if (response.statusCode < 200 || response.statusCode >= 300) throw new Error(`Reference image upload failed: HTTP ${response.statusCode}`);
    const value = JSON.parse(response.content) as { files?: { status?: string; url?: string } };
    if (value.files?.status !== 'Success') throw new Error('Beeimg did not confirm the reference image upload succeeded.');
    urls.push(requiredString(value.files.url, 'reference image URL'));
  }
  return urls;
}
