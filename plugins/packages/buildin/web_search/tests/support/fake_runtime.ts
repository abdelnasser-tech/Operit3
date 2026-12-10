import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { HttpRequest, HttpResponse, SearchContext, SearchRuntime, VisitResult } from "../../src/search";
import { defaultWebSearchConfig, type WebSearchConfig } from "../../src/config";

export interface FakeHttpRoute {
  match: (request: HttpRequest) => boolean;
  respond: (request: HttpRequest) => HttpResponse | Promise<HttpResponse>;
}

export class FakeRuntime implements SearchRuntime {
  routes: FakeHttpRoute[] = [];
  requests: HttpRequest[] = [];
  visitHandler: ((url: string, includeImageLinks?: boolean) => Promise<VisitResult>) | null = null;
  visits: string[] = [];
  clock = 1000000;

  onHttp(match: (request: HttpRequest) => boolean, respond: (request: HttpRequest) => HttpResponse | Promise<HttpResponse>): this {
    this.routes.push({ match, respond });
    return this;
  }

  onHttpUrl(substring: string, body: string, status = 200): this {
    return this.onHttp((r) => r.url.includes(substring), () => ({ status, body, ok: status >= 200 && status < 300 }));
  }

  async http(request: HttpRequest): Promise<HttpResponse> {
    this.requests.push(request);
    for (const route of this.routes) {
      if (route.match(request)) return route.respond(request);
    }
    throw new Error(`FakeRuntime: no route for ${request.method} ${request.url}`);
  }

  async visit(url: string, includeImageLinks?: boolean): Promise<VisitResult> {
    this.visits.push(url);
    if (this.visitHandler) return this.visitHandler(url, includeImageLinks);
    throw new Error(`FakeRuntime: no visit handler for ${url}`);
  }

  now(): number {
    return this.clock;
  }
}

export function fakeContext(configOverrides: Partial<WebSearchConfig> = {}, runtime?: FakeRuntime, env: Record<string, string> = {}): { ctx: SearchContext; runtime: FakeRuntime } {
  const rt = runtime ?? new FakeRuntime();
  const ctx: SearchContext = {
    config: { ...defaultWebSearchConfig(), ...configOverrides },
    runtime: rt,
    getEnv: (name: string) => env[name],
  };
  return { ctx, runtime: rt };
}

export function tempDir(prefix = "websearch_test_"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return dir;
}

export function makeFileDeps(dir: string): {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string }>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string): Promise<unknown>;
  };
} {
  return {
    configDir: dir,
    files: {
      async exists(p: string) { return { exists: fs.existsSync(p) }; },
      async read(p: string) { return { content: fs.readFileSync(p, "utf8") }; },
      async mkdir(p: string) { fs.mkdirSync(p, { recursive: true }); return {}; },
      async write(p: string, content: string) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content, "utf8"); return {}; },
    },
  };
}
