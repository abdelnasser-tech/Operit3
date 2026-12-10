import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Node-fs-backed stand-in for Tools.Files plus the package config dir. */
export class FakeFiles {
  readonly root: string;
  readonly configDir: string;
  calls: { functionType: string; turns: { kind: string; content: string }[] }[] = [];

  constructor() {
    this.root = fs.mkdtempSync(path.join(os.tmpdir(), "model_compare_test_"));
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

  readFile(p: string): string {
    return fs.readFileSync(this.resolve(p), "utf8");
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
    };
  }

  get deps() {
    return { configDir: this.configDir, files: this.files };
  }

  cleanup(): void {
    fs.rmSync(this.root, { recursive: true, force: true });
  }
}

/** Fake chat model: echoes the retrieved context so tests can assert grounding. */
export class FakeChat {
  lastCall: { functionType: string; turns: { kind: string; content: string }[] } | null = null;
  failNext: string | null = null;

  get chat() {
    const self = this;
    return {
      async call(options: { functionType: string; turns: { kind: string; content: string }[] }) {
        self.lastCall = { functionType: options.functionType, turns: options.turns };
        if (self.failNext) throw new Error(self.failNext);
        const userTurn = options.turns.find((t) => t.kind === "USER");
        const context = userTurn ? userTurn.content : "";
        const cited = [...context.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
        return { text: `Based on the passages: ${cited.join("; ")}` };
      },
    };
  }
}

/** Fake network: canned responses per URL, or a failure. */
export class FakeNet {
  responses = new Map<string, { statusCode: number; content: string }>();
  failWith: string | null = null;
  requested: string[] = [];

  get net() {
    const self = this;
    return {
      async http(options: { url: string }) {
        self.requested.push(options.url);
        if (self.failWith !== null) throw new Error(self.failWith);
        const found = self.responses.get(options.url);
        if (found === undefined) return { statusCode: 404, content: "not found" };
        return found;
      },
    };
  }
}

/** Fake configured models for Tools.Models.listSummaries(). */
export class FakeModels {
  constructor(
    public summaries: {
      providerId: string;
      providerName: string;
      providerTypeId: string;
      endpoint: string;
      modelId: string;
      capabilities: { directImage: boolean; directAudio: boolean; directVideo: boolean; toolCall: boolean };
      pricing: {
        billingMode: string;
        inputPricePerMillion: number;
        cachedInputPricePerMillion: number | null;
        cacheWritePricePerMillion: number | null;
        outputPricePerMillion: number;
        pricePerRequest: number;
        currency: string;
      } | null;
    }[] = [],
  ) {}

  get models() {
    const self = this;
    return {
      async listSummaries() {
        return { models: self.summaries };
      },
    };
  }
}

/** Fake chat model: a distinct answer per function type, plus a Leader synthesis. */
export class FakeCompareChat {
  calls: { functionType: string; turns: { kind: string; content: string }[] }[] = [];
  failFunctionTypes = new Set<string>();
  failLeader = false;

  get chat() {
    const self = this;
    return {
      async call(options: { functionType: string; turns: { kind: string; content: string }[] }) {
        self.calls.push({ functionType: options.functionType, turns: options.turns });
        if (self.failFunctionTypes.has(options.functionType)) throw new Error(`${options.functionType} binding failed`);
        const userTurn = options.turns.find((t) => t.kind === "USER");
        const userText = userTurn ? userTurn.content : "";
        if (userText.includes("Original prompt:")) {
          if (self.failLeader) throw new Error("Leader failed");
          return { text: "Leader synthesis: merged best answer, crediting each model." };
        }
        return { text: `Answer from the ${options.functionType} binding.\nShared line here.` };
      },
    };
  }
}
