/**
 * Repo-to-prompt core (Repomix / Gitingest / Code2Prompt style), pure logic.
 *
 * Given a flat file list (path + content), this module applies gitignore-style
 * ignore/include rules, renders a file tree, and renders one prompt text with
 * the tree and every included file's contents. It never touches the network
 * or the file system; collection lives in repo_to_prompt.ts.
 *
 * Ignore rules are a documented subset of gitignore: `*` matches within one
 * path segment, `**` crosses segments, `?` matches one character, a trailing
 * `/` matches directories only, a leading `/` anchors to the repo root, and
 * a leading `!` negates (re-includes). Later rules win. Default ignores skip
 * the usual build output, dependency, and binary junk.
 */

export interface RepoFile {
  path: string;
  content: string;
  size: number;
}

export const DEFAULT_IGNORE_PATTERNS: string[] = [
  ".git/",
  "node_modules/",
  "dist/",
  "build/",
  "out/",
  ".next/",
  "coverage/",
  "__pycache__/",
  ".venv/",
  "venv/",
  "target/",
  ".idea/",
  ".vscode/",
  ".DS_Store",
  "*.pyc",
  "*.class",
  "*.min.js",
  "*.map",
  "*.png",
  "*.jpg",
  "*.jpeg",
  "*.gif",
  "*.ico",
  "*.pdf",
  "*.zip",
  "*.tar.gz",
  "*.wasm",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
];

const BINARY_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".ico", ".pdf", ".zip", ".gz", ".tar",
  ".wasm", ".woff", ".woff2", ".ttf", ".otf", ".eot", ".mp3", ".mp4",
  ".mov", ".avi", ".exe", ".dll", ".so", ".dylib", ".bin", ".dat",
]);

export function isBinaryPath(path: string): boolean {
  const lower = path.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot === -1) return false;
  return BINARY_EXTENSIONS.has(lower.slice(dot));
}

export function isBinaryContent(sample: string): boolean {
  return sample.indexOf("\0") !== -1;
}

interface ParsedPattern {
  negated: boolean;
  dirOnly: boolean;
  anchored: boolean;
  regex: RegExp;
}

function patternToRegex(pattern: string, anchored: boolean): RegExp {
  let body = "";
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        // ** matches across segments; a trailing "/**" also matches the dir itself.
        if (pattern[i + 2] === "/") {
          body += "(?:[^/]+/)*";
          i += 3;
        } else {
          body += ".*";
          i += 2;
        }
      } else {
        body += "[^/]*";
        i++;
      }
    } else if (c === "?") {
      body += "[^/]";
      i++;
    } else if ("\\.+^${}()|[]".includes(c)) {
      body += "\\" + c;
      i++;
    } else {
      body += c;
      i++;
    }
  }
  // An unanchored pattern matches at any depth.
  return new RegExp(`^${anchored ? "" : "(?:[^/]+/)*"}${body}$`);
}

function parsePattern(raw: string): ParsedPattern | null {
  let pattern = raw.trim();
  if (pattern === "" || pattern.startsWith("#")) return null;
  let negated = false;
  if (pattern.startsWith("!")) {
    negated = true;
    pattern = pattern.slice(1);
  }
  let dirOnly = false;
  if (pattern.endsWith("/")) {
    dirOnly = true;
    pattern = pattern.slice(0, -1);
  }
  let anchored = false;
  if (pattern.startsWith("/")) {
    anchored = true;
    pattern = pattern.slice(1);
  }
  if (pattern.includes("/")) anchored = true;
  if (pattern === "") return null;
  return { negated, dirOnly, anchored, regex: patternToRegex(pattern, anchored) };
}

export function parseIgnorePatterns(raw: string[]): ParsedPattern[] {
  const out: ParsedPattern[] = [];
  for (const line of raw) {
    const parsed = parsePattern(line);
    if (parsed) out.push(parsed);
  }
  return out;
}

/** True when the path is ignored by the pattern list (later rules win). */
export function isIgnored(path: string, isDirectory: boolean, patterns: ParsedPattern[]): boolean {
  // A pattern matching a parent directory ignores everything under it,
  // which is how gitignore treats directory matches. Prefixes are
  // directories by definition; a dir-only pattern never matches a file itself.
  const parts = path.split("/");
  const prefixes: string[] = [];
  for (let i = 1; i < parts.length; i++) prefixes.push(parts.slice(0, i).join("/"));
  let ignored = false;
  for (const pattern of patterns) {
    const matchesFile = !pattern.dirOnly || isDirectory;
    if ((matchesFile && pattern.regex.test(path)) || prefixes.some((p) => pattern.regex.test(p))) {
      ignored = !pattern.negated;
    }
  }
  return ignored;
}

export interface FilterOptions {
  ignorePatterns: string[];
  includePatterns?: string[];
  excludePatterns?: string[];
  includeHiddenFiles: boolean;
}

export function filterRepoFiles(files: RepoFile[], options: FilterOptions): { included: RepoFile[]; excluded: { path: string; reason: string }[] } {
  const ignore = parseIgnorePatterns(options.ignorePatterns);
  const include = (options.includePatterns ?? []).map((p) => parsePattern(p)).filter((p): p is ParsedPattern => p !== null);
  const exclude = (options.excludePatterns ?? []).map((p) => parsePattern(p)).filter((p): p is ParsedPattern => p !== null);
  const included: RepoFile[] = [];
  const excluded: { path: string; reason: string }[] = [];
  for (const file of files) {
    const base = file.path.split("/").pop() ?? file.path;
    if (!options.includeHiddenFiles && (base.startsWith(".") || file.path.split("/").some((seg) => seg.startsWith(".") && seg !== "." && seg !== ".."))) {
      excluded.push({ path: file.path, reason: "hidden file" });
      continue;
    }
    if (isIgnored(file.path, false, ignore)) {
      excluded.push({ path: file.path, reason: "ignored" });
      continue;
    }
    if (exclude.length > 0 && exclude.some((p) => p.regex.test(file.path))) {
      excluded.push({ path: file.path, reason: "excluded by exclude pattern" });
      continue;
    }
    if (include.length > 0 && !include.some((p) => p.regex.test(file.path))) {
      excluded.push({ path: file.path, reason: "not matched by include pattern" });
      continue;
    }
    included.push(file);
  }
  included.sort((a, b) => a.path.localeCompare(b.path));
  return { included, excluded };
}

export function languageForPath(path: string): string {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  const map: Record<string, string> = {
    ts: "typescript", tsx: "tsx", js: "javascript", jsx: "jsx", mjs: "javascript",
    json: "json", md: "markdown", py: "python", rs: "rust", go: "go",
    java: "java", kt: "kotlin", c: "c", h: "c", cpp: "cpp", cs: "csharp",
    rb: "ruby", sh: "bash", yml: "yaml", yaml: "yaml", toml: "toml",
    xml: "xml", html: "html", css: "css", dart: "dart", swift: "swift",
    sql: "sql", txt: "",
  };
  return map[ext] ?? "";
}

/** Render an ASCII file tree from sorted paths. */
export function renderFileTree(paths: string[]): string {
  interface Node {
    name: string;
    children: Map<string, Node>;
    isFile: boolean;
  }
  const root: Node = { name: "", children: new Map(), isFile: false };
  for (const path of paths) {
    const parts = path.split("/");
    let node = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      let child = node.children.get(part);
      if (!child) {
        child = { name: part, children: new Map(), isFile: i === parts.length - 1 };
        node.children.set(part, child);
      }
      node = child;
    }
  }
  const lines: string[] = [];
  function walk(node: Node, prefix: string): void {
    const entries = [...node.children.values()].sort((a, b) =>
      (a.isFile === b.isFile ? a.name.localeCompare(b.name) : a.isFile ? 1 : -1));
    entries.forEach((child, index) => {
      const last = index === entries.length - 1;
      lines.push(`${prefix}${last ? "└── " : "├── "}${child.name}${child.isFile ? "" : "/"}`);
      walk(child, `${prefix}${last ? "    " : "│   "}`);
    });
  }
  walk(root, "");
  return lines.join("\n");
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface RenderOptions {
  format: "markdown" | "xml";
  includeTree: boolean;
  maxFileChars: number;
  maxTotalChars: number;
  repoName: string;
}

export interface RenderResult {
  prompt: string;
  includedFiles: number;
  skippedFiles: { path: string; reason: string }[];
  totalChars: number;
  truncated: boolean;
}

export function renderRepoPrompt(files: RepoFile[], options: RenderOptions): RenderResult {
  const skipped: { path: string; reason: string }[] = [];
  const kept: RepoFile[] = [];
  let total = 0;
  let truncated = false;
  for (const file of files) {
    if (isBinaryPath(file.path) || isBinaryContent(file.content.slice(0, 8192))) {
      skipped.push({ path: file.path, reason: "binary file" });
      continue;
    }
    if (file.content.length > options.maxFileChars) {
      skipped.push({ path: file.path, reason: `over the ${options.maxFileChars.toLocaleString()}-character per-file cap` });
      continue;
    }
    if (total + file.content.length > options.maxTotalChars) {
      skipped.push({ path: file.path, reason: `over the ${options.maxTotalChars.toLocaleString()}-character total cap` });
      truncated = true;
      continue;
    }
    kept.push(file);
    total += file.content.length;
  }

  const tree = renderFileTree(kept.map((f) => f.path));
  let prompt: string;
  if (options.format === "xml") {
    const parts: string[] = [
      `<repository name="${escapeXml(options.repoName)}">`,
      options.includeTree ? `<file_tree>\n${escapeXml(tree)}\n</file_tree>` : "",
      "<files>",
      ...kept.map((f) => `<file path="${escapeXml(f.path)}">\n${escapeXml(f.content)}\n</file>`),
      "</files>",
      "</repository>",
    ];
    prompt = parts.filter((p) => p !== "").join("\n");
  } else {
    const parts: string[] = [
      `# Repository: ${options.repoName}`,
      "",
      options.includeTree ? `## File tree\n\n\`\`\`\n${tree}\n\`\`\`\n` : "",
      "## Files",
      "",
      ...kept.map((f) => `### \`${f.path}\`\n\n\`\`\`${languageForPath(f.path)}\n${f.content}\n\`\`\`\n`),
    ];
    prompt = parts.filter((p) => p !== "").join("\n");
  }
  if (skipped.length > 0) {
    prompt += `\n\n<!-- Skipped files (${skipped.length}):\n${skipped.map((s) => `- ${s.path}: ${s.reason}`).join("\n")}\n-->`;
  }
  return { prompt, includedFiles: kept.length, skippedFiles: skipped, totalChars: total, truncated };
}
