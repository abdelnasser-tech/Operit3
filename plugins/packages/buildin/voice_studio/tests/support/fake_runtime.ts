import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Node-fs-backed stand-in for Tools.Files plus the package config dir. */
export class FakeFiles {
  readonly root: string;
  readonly configDir: string;

  constructor() {
    this.root = fs.mkdtempSync(path.join(os.tmpdir(), "voice_studio_test_"));
    this.configDir = path.join(this.root, ".config");
    fs.mkdirSync(this.configDir, { recursive: true });
  }

  resolve(p: string): string {
    if (p.startsWith(this.root)) return p;
    const clean = p.replace(/^\/+/, "");
    return path.join(this.root, clean);
  }

  writeFile(p: string, content: string): void {
    const full = this.resolve(p);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }

  writeBinaryFile(p: string, base64: string): void {
    const full = this.resolve(p);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, Buffer.from(base64, "base64"));
  }

  readFile(p: string): string {
    return fs.readFileSync(this.resolve(p), "utf8");
  }

  readBinaryFile(p: string): Buffer {
    return fs.readFileSync(this.resolve(p));
  }

  get files() {
    const self = this;
    return {
      async exists(targetPath: string) {
        const full = self.resolve(targetPath);
        if (!fs.existsSync(full)) return { exists: false, isDirectory: false };
        return { exists: true, isDirectory: fs.statSync(full).isDirectory() };
      },
      async read(targetPath: string) {
        return { content: fs.readFileSync(self.resolve(targetPath), "utf8") };
      },
      async readBinary(targetPath: string) {
        const buf = fs.readFileSync(self.resolve(targetPath));
        return { path: targetPath, contentBase64: buf.toString("base64"), size: buf.length };
      },
      async list(targetPath: string) {
        const full = self.resolve(targetPath);
        const entries = fs.readdirSync(full, { withFileTypes: true }).map((e) => ({
          name: e.name,
          isDirectory: e.isDirectory(),
        }));
        return { entries };
      },
      async mkdir(targetPath: string) {
        fs.mkdirSync(self.resolve(targetPath), { recursive: true });
        return { success: true };
      },
      async write(targetPath: string, content: string) {
        const full = self.resolve(targetPath);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content, "utf8");
        return { success: true };
      },
      async writeBinary(targetPath: string, base64Content: string) {
        const full = self.resolve(targetPath);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, Buffer.from(base64Content, "base64"));
        return { success: true };
      },
    };
  }

  get deps() {
    return { configDir: this.configDir, files: this.files };
  }

  cleanup(): void {
    fs.rmSync(this.root, { recursive: true, force: true });
  }
}

export interface RecordedRequest {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  formData?: Record<string, string>;
  files?: { field_name: string; file_path: string }[];
}

/** Fake Tools.Net: canned responses matched by URL substring, every request recorded. */
export class FakeNet {
  readonly requests: RecordedRequest[] = [];
  private handlers: { match: string; status: number; body: string; contentBase64?: string }[] = [];

  on(match: string, status: number, body: string, contentBase64?: string): void {
    this.handlers.push({ match, status, body, contentBase64 });
  }

  private respond(url: string): { statusCode: number; content: string; contentBase64?: string } {
    // Last registered handler wins, so a later test can override an earlier stub.
    const handler = [...this.handlers].reverse().find((h) => url.includes(h.match));
    if (!handler) return { statusCode: 404, content: JSON.stringify({ error: `no fake handler for ${url}` }) };
    return { statusCode: handler.status, content: handler.body, contentBase64: handler.contentBase64 };
  }

  get net() {
    const self = this;
    return {
      async http(options: { url: string; method?: string; headers?: Record<string, string>; body?: string }) {
        self.requests.push({ url: options.url, method: options.method, headers: options.headers, body: options.body });
        return self.respond(options.url);
      },
      async uploadFile(options: { url: string; method?: string; headers?: Record<string, string>; form_data?: Record<string, string>; files: { field_name: string; file_path: string }[] }) {
        self.requests.push({ url: options.url, method: options.method, headers: options.headers, formData: options.form_data, files: options.files });
        return self.respond(options.url);
      },
    };
  }
}

/** Fake host speech: one Kokoro config, canned audio bytes, canned transcript. */
export class FakeHostVoice {
  speakCalls: { text: string; speed?: number; pitch?: number; configId?: string }[] = [];
  synthesizeCalls: { text: string; configId?: string }[] = [];
  audioText = "FAKEAUDIO";

  get tts() {
    const self = this;
    return {
      async listConfigs() {
        return {
          configs: [
            { id: "kokoro-1", name: "Kokoro", providerType: "KOKORO_TTS", voice: "af_heart", endpoint: "", model: "", responseFormat: "", speed: 1, httpMethod: "", requestBody: "", contentType: "", headers: [], responsePipeline: [], createdAt: 0, updatedAt: 0 },
            { id: "sys-1", name: "System", providerType: "SYSTEM_TTS", voice: "", endpoint: "", model: "", responseFormat: "", speed: 1, httpMethod: "", requestBody: "", contentType: "", headers: [], responsePipeline: [], createdAt: 0, updatedAt: 0 },
          ],
        };
      },
      async getCurrentConfigId() {
        return { configId: "sys-1" };
      },
      async speak(request: { text: string; configId?: string; speed?: number; pitch?: number; waitForCompletion?: boolean }) {
        self.speakCalls.push({ text: request.text, speed: request.speed, pitch: request.pitch, configId: request.configId });
        return { providerType: "KOKORO_TTS", started: true, interrupt: true, speed: request.speed ?? 1, pitch: request.pitch ?? 1 };
      },
      async synthesize(request: { text: string; configId?: string }) {
        self.synthesizeCalls.push({ text: request.text, configId: request.configId });
        const audio = Array.from(Buffer.from(self.audioText, "utf8"));
        return { segments: [{ audio, contentType: "audio/mpeg" }] };
      },
    };
  }

  get stt() {
    return {
      async transcribe(_request: { audio: number[]; fileName: string; contentType: string }) {
        return { text: "hello world" };
      },
    };
  }
}

export class FakeMedia {
  registered: { type: string; path: string }[] = [];

  get media() {
    const self = this;
    return {
      async registerFromPath(options: { type: string; path: string }) {
        self.registered.push({ type: options.type, path: options.path });
        return { id: "media-1", mimeType: "audio/mpeg", link: `media://audio/${encodeURIComponent(options.path)}` };
      },
    };
  }
}
