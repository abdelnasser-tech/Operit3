import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Node-fs-backed stand-in for Tools.Files plus the package config dir. */
export class FakeFiles {
  readonly root: string;
  readonly configDir: string;

  constructor() {
    this.root = fs.mkdtempSync(path.join(os.tmpdir(), "repo_to_prompt_test_"));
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

/** Canned HTTP responses keyed by URL, for GitHub API tests. */
export class FakeNet {
  requested: string[] = [];
  private readonly responses = new Map<string, { statusCode: number; content: string }>();

  set(url: string, statusCode: number, content: string): void {
    this.responses.set(url, { statusCode, content });
  }

  get net() {
    const self = this;
    return {
      async http(options: { url: string; method?: string; headers?: Record<string, string> }) {
        self.requested.push(options.url);
        const found = self.responses.get(options.url);
        if (!found) return { statusCode: 404, content: "not found" };
        return found;
      },
    };
  }
}
