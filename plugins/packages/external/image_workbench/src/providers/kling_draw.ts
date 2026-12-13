import { apiKey, poll, requestCustom, requiredString, saveRemote } from './shared';
import type { ProviderResult } from './shared';
import type { VideoRequest } from '../model';

/* Pure TypeScript SHA-256 and HMAC, because the ToolPkg runtime (QuickJS)
 * does not guarantee WebCrypto. Kling auth is a short lived HS256 JWT signed
 * with the Secret Key, with the Access Key as iss. */
const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];

function utf8(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(++i);
      code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
      bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return bytes;
}

function sha256(bytes: number[]): number[] {
  const rotr = (x: number, n: number) => ((x >>> n) | (x << (32 - n))) >>> 0;
  const hash = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const data = [...bytes, 0x80];
  while (data.length % 64 !== 56) data.push(0);
  const bitLength = bytes.length * 8;
  for (let i = 7; i >= 0; i--) data.push(Math.floor(bitLength / Math.pow(2, i * 8)) & 0xff);
  for (let block = 0; block < data.length; block += 64) {
    const w = new Array<number>(64);
    for (let i = 0; i < 16; i++) w[i] = ((data[block + i * 4] << 24) | (data[block + i * 4 + 1] << 16) | (data[block + i * 4 + 2] << 8) | data[block + i * 4 + 3]) >>> 0;
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const sum1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const choice = (e & f) ^ (~e & g);
      const temp1 = (h + sum1 + choice + K[i] + w[i]) >>> 0;
      const sum0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sum0 + majority) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    const values = [a, b, c, d, e, f, g, h];
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + values[i]) >>> 0;
  }
  const out: number[] = [];
  for (const word of hash) out.push((word >>> 24) & 0xff, (word >>> 16) & 0xff, (word >>> 8) & 0xff, word & 0xff);
  return out;
}

function base64Url(bytes: number[]): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const chunk = [bytes[i], bytes[i + 1] ?? 0, bytes[i + 2] ?? 0];
    out += alphabet[chunk[0] >> 2] + alphabet[((chunk[0] & 3) << 4) | (chunk[1] >> 4)];
    if (i + 1 < bytes.length) out += alphabet[((chunk[1] & 15) << 2) | (chunk[2] >> 6)];
    if (i + 2 < bytes.length) out += alphabet[chunk[2] & 63];
  }
  return out;
}

/** Signs one Kling JWT: HS256, iss is the Access Key, 30 minute expiry. */
export function klingJwt(accessKey: string, secretKey: string, nowSeconds: number): string {
  const header = base64Url(utf8(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = base64Url(utf8(JSON.stringify({ iss: accessKey, exp: nowSeconds + 1800, nbf: nowSeconds - 5 })));
  const signingInput = `${header}.${payload}`;
  let key = utf8(secretKey);
  if (key.length > 64) key = sha256(key);
  while (key.length < 64) key.push(0);
  const inner = sha256([...key.map(byte => byte ^ 0x36), ...utf8(signingInput)]);
  const signature = sha256([...key.map(byte => byte ^ 0x5c), ...inner]);
  return `${signingInput}.${base64Url(signature)}`;
}

/** Fresh Kling auth headers. A new JWT is signed for every request. */
export function klingHeaders(): Record<string, string> {
  const accessKey = apiKey('KLING_ACCESS_KEY');
  const secretKey = getEnv('KLING_SECRET_KEY')?.trim();
  if (!secretKey) throw new Error('Kling needs both KLING_ACCESS_KEY and KLING_SECRET_KEY configured; together they sign the JWT.');
  return { Authorization: `Bearer ${klingJwt(accessKey, secretKey, Math.floor(Date.now() / 1000))}` };
}

interface KlingResponse { code?: number; message?: string; data?: { task_id?: string; task_status?: string; task_status_msg?: string; task_result?: { videos?: { url?: string }[] } } }

function requireKlingOk(value: KlingResponse): NonNullable<KlingResponse['data']> {
  if (value.code !== 0) throw new Error(`Kling：${value.message ?? value.code}`);
  return value.data ?? {};
}

/**
 * Kling through the official API (api.klingai.com, Access Key plus Secret
 * Key JWT). Text-to-video: POST /v1/videos/text2video. Image-to-video:
 * POST /v1/videos/image2video with image as a public URL or raw base64.
 * Duration is 5 or 10 seconds, mode std or pro, cfg_scale 0 to 1. Poll
 * GET on the same path with the task id until task_status is succeed.
 */
export async function generateVideo(input: VideoRequest & { model: string }): Promise<ProviderResult> {
  if (input.reference_video) throw new Error('Kling does not support video as input; for video editing use xAI, Veo/Omni or Seedance.');
  if (input.duration !== undefined && ![5, 10].includes(input.duration)) throw new Error('Kling video duration only supports 5 or 10 seconds.');
  if (input.aspect_ratio && !['16:9', '9:16', '1:1'].includes(input.aspect_ratio)) throw new Error('Kling video ratio only supports 16:9, 9:16, 1:1.');
  if (input.mode && !['std', 'pro'].includes(input.mode)) throw new Error('Kling mode only supports std or pro.');
  if (input.cfg_scale !== undefined && (input.cfg_scale < 0 || input.cfg_scale > 1)) throw new Error('Kling cfg_scale should be 0 to 1.');
  const base = (getEnv('KLING_API_BASE_URL')?.trim() || 'https://api.klingai.com').replace(/\/+$/, '');
  let image: string | undefined;
  if (input.reference_image) {
    image = /^https?:\/\//.test(input.reference_image) ? input.reference_image : requiredString((await Tools.Files.readBinary(input.reference_image)).contentBase64, 'reference image content');
  }
  const path = image ? 'image2video' : 'text2video';
  const body: Record<string, unknown> = { model_name: input.model, prompt: input.prompt, duration: String(input.duration ?? 5), mode: input.mode ?? 'std', ...(image ? { image } : { aspect_ratio: input.aspect_ratio ?? '16:9' }), ...(input.negative_prompt ? { negative_prompt: input.negative_prompt } : {}), ...(input.cfg_scale !== undefined ? { cfg_scale: input.cfg_scale } : {}) };
  const created = requireKlingOk(await requestCustom<KlingResponse>(`${base}/v1/videos/${path}`, body, klingHeaders()));
  const taskId = requiredString(created.task_id, 'task_id');
  const completed = await poll(() => requestCustom<KlingResponse>(`${base}/v1/videos/${path}/${encodeURIComponent(taskId)}`, undefined, klingHeaders()), value => {
    const data = requireKlingOk(value);
    switch (data.task_status) {
      case 'succeed': return 'done';
      case 'submitted': case 'processing': return 'pending';
      default: throw new Error(`Kling video task failed: ${data.task_status_msg ?? JSON.stringify(value)}`);
    }
  }, 5000);
  const file = await saveRemote('kling', requiredString(completed.data?.task_result?.videos?.[0]?.url, 'video URL'), 'mp4', input.file_name);
  return { prompt: input.prompt, model: input.model, files: [file] };
}
