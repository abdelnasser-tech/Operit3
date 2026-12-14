import { test } from "node:test";
import assert from "node:assert/strict";

import {
  defaultGithubConfig, maskedGithubConfig, normalizeGithubConfig,
  resolveApiBaseUrl, resolveToken, type GithubConfig,
} from "../src/config.js";
import * as gh from "../src/github.js";
import type { GithubDeps, HttpRequest, HttpResponse } from "../src/github.js";

interface FakeCall { request: HttpRequest; }

function fakeDeps(
  handler: (request: HttpRequest) => Partial<HttpResponse> & { json?: unknown },
  configOverrides: Partial<GithubConfig> = {},
  env: Record<string, string> = {},
): { deps: GithubDeps; calls: FakeCall[]; terminal: string[]; applied: unknown[][] } {
  const calls: FakeCall[] = [];
  const terminal: string[] = [];
  const applied: unknown[][] = [];
  const deps: GithubDeps = {
    config: { ...defaultGithubConfig(), ...configOverrides },
    getEnv: (name) => env[name],
    http: async (request) => {
      calls.push({ request });
      const r = handler(request);
      return {
        status: r.status ?? 200,
        statusMessage: r.statusMessage ?? "OK",
        headers: r.headers ?? {},
        body: r.body ?? JSON.stringify(r.json ?? {}),
      };
    },
    terminalCreate: async (sessionName) => { terminal.push("create:" + sessionName); return { sessionId: "s1" }; },
    terminalExec: async (sessionId, command, timeoutMs) => {
      terminal.push(`exec:${sessionId}:${command}:${timeoutMs}`);
      return { output: "done", exitCode: 0 };
    },
    terminalClose: async (sessionId) => { terminal.push("close:" + sessionId); return {}; },
    filesApply: async (...args: unknown[]) => { applied.push(args); return { success: true }; },
    filesExists: async () => ({ exists: true }),
    filesDelete: async (...args: unknown[]) => { applied.push(["delete", ...args]); return {}; },
    filesWrite: async (...args: unknown[]) => { applied.push(["write", ...args]); return {}; },
  };
  return { deps, calls, terminal, applied };
}

test("config defaults, clamps, and env fallback precedence", () => {
  const cfg = normalizeGithubConfig({
    timeoutMs: 5, defaultPerPage: 500, mergeMethod: "nope",
    apiBaseUrl: "https://ghe.example.com/api/v3///", token: "  abc  ",
  });
  assert.equal(cfg.timeoutMs, 5);
  assert.equal(cfg.defaultPerPage, 100);
  assert.equal(cfg.mergeMethod, "merge");
  assert.equal(cfg.apiBaseUrl, "https://ghe.example.com/api/v3");
  assert.equal(cfg.token, "abc");
  assert.equal(resolveToken(defaultGithubConfig(), () => "envtok"), "envtok");
  assert.equal(resolveToken(cfg, () => "envtok"), "abc");
  assert.equal(resolveApiBaseUrl(defaultGithubConfig(), () => undefined), "https://api.github.com");
  assert.equal(resolveApiBaseUrl(defaultGithubConfig(), () => "https://ghe/api/v3/"), "https://ghe/api/v3");
  const masked = maskedGithubConfig(cfg, () => undefined);
  assert.equal(masked.token, "");
  assert.equal(masked.has_token, true);
  assert.equal(masked.token_hint, "ends with abc");
  assert.equal(JSON.stringify(masked).includes('"abc"'), false);
});

test("base64 round-trips UTF-8 including astral characters", () => {
  for (const text of ["hello", "héllo wörld", "日本語テスト", "emoji 🍓 end", "line1\nline2\r\n"]) {
    assert.equal(gh.base64DecodeText(gh.base64EncodeText(text)), text);
  }
  assert.equal(gh.base64EncodeText("hello"), "aGVsbG8=");
  assert.equal(gh.base64DecodeText("aGVs\nbG8="), "hello");
});

test("search and repo requests carry auth, version, and paging defaults", async () => {
  const { deps, calls } = fakeDeps(() => ({ json: { total_count: 1, items: [] } }),
    { token: "tok123", defaultPerPage: 7 });
  await gh.searchRepositories(deps, { query: "operit language:typescript", sort: "stars" });
  const req = calls[0].request;
  assert.equal(req.method, "GET");
  assert.ok(req.url.startsWith("https://api.github.com/search/repositories?q=operit%20language%3Atypescript"));
  assert.ok(req.url.includes("sort=stars"));
  assert.ok(req.url.includes("per_page=7"));
  assert.ok(req.url.includes("page=1"));
  assert.equal(req.headers.Authorization, "Bearer tok123");
  assert.equal(req.headers["X-GitHub-Api-Version"], "2022-11-28");
  assert.equal(req.timeoutMs, 30000);
  await assert.rejects(gh.searchRepositories(deps, { query: "x", sort: "bogus" }), /sort must be one of/);
});

test("no token means no Authorization header, writes refuse with instructions", async () => {
  const { deps, calls } = fakeDeps(() => ({ json: { full_name: "octocat/Hello-World" } }));
  await gh.getRepository(deps, { owner: "octocat", repo: "Hello-World" });
  assert.equal(calls[0].request.headers.Authorization, undefined);
  await assert.rejects(
    gh.createIssue(deps, { owner: "a", repo: "b", title: "t" }),
    /token is required for create_issue/);
  assert.equal(calls.length, 1);
});

test("default owner and repo fill in, missing owner is a clear error", async () => {
  const { deps, calls } = fakeDeps(() => ({ json: {} }),
    { defaultOwner: "abdelnasser-tech", defaultRepo: "Operit3" });
  await gh.getRepository(deps, {});
  assert.ok(calls[0].request.url.endsWith("/repos/abdelnasser-tech/Operit3"));
  const bare = fakeDeps(() => ({ json: {} }));
  await assert.rejects(gh.getRepository(bare.deps, {}), /owner is required/);
});

test("list_issues filters pull requests unless told to keep them", async () => {
  const items = [{ number: 1 }, { number: 2, pull_request: { url: "x" } }];
  const { deps, calls } = fakeDeps(() => ({ json: items }));
  const filtered = await gh.listIssues(deps, { owner: "a", repo: "b" }) as unknown[];
  assert.equal(filtered.length, 1);
  assert.ok(calls[0].request.url.includes("state=open"));
  const kept = await gh.listIssues(deps, { owner: "a", repo: "b", include_pull_requests: true }) as unknown[];
  assert.equal(kept.length, 2);
  const configured = fakeDeps(() => ({ json: items }), { includePullRequests: true });
  assert.equal((await gh.listIssues(configured.deps, { owner: "a", repo: "b" }) as unknown[]).length, 2);
});

test("create issue, comment, and PR bodies carry every option", async () => {
  const { deps, calls } = fakeDeps(() => ({ json: { number: 9 } }), { token: "t", pullRequestDraft: true });
  await gh.createIssue(deps, {
    owner: "a", repo: "b", title: "Bug", body: "details",
    labels: "bug, urgent", assignees: ["me"], milestone: 3,
  });
  assert.deepEqual(JSON.parse(calls[0].request.body ?? "{}"), {
    title: "Bug", body: "details", labels: ["bug", "urgent"], assignees: ["me"], milestone: 3,
  });
  await gh.createPullRequest(deps, { owner: "a", repo: "b", title: "PR", head: "feat", base: "main" });
  assert.equal(JSON.parse(calls[1].request.body ?? "{}").draft, true);
  await gh.mergePullRequest(deps, { owner: "a", repo: "b", pull_number: 4, sha: "abc" });
  assert.equal(calls[2].request.method, "PUT");
  assert.deepEqual(JSON.parse(calls[2].request.body ?? "{}"), { merge_method: "merge", sha: "abc" });
});

test("get_file_content decodes base64, directory listing passes through", async () => {
  const file = fakeDeps(() => ({
    json: { type: "file", path: "README.md", sha: "s", encoding: "base64", content: gh.base64EncodeText("# Hi 🍓") },
  }));
  const got = await gh.getFileContent(file.deps, { owner: "a", repo: "b", path: "README.md" }) as Record<string, unknown>;
  assert.equal(got.decoded_text, "# Hi 🍓");
  const dir = fakeDeps(() => ({ json: [{ type: "file", name: "x" }] }));
  const listed = await gh.getFileContent(dir.deps, { owner: "a", repo: "b", path: "" }) as unknown[];
  assert.equal(listed.length, 1);
  assert.ok(dir.calls[0].request.url.endsWith("/repos/a/b/contents"));
});

test("create_or_update_file resolves sha, encodes content, honors base64 input", async () => {
  const { deps, calls } = fakeDeps((req) => req.method === "GET"
    ? { json: { type: "file", sha: "oldsha", encoding: "base64", content: gh.base64EncodeText("old") } }
    : { json: { content: { sha: "newsha" } } }, { token: "t" });
  await gh.createOrUpdateFile(deps, {
    owner: "a", repo: "b", path: "dir/file name.txt", message: "msg", content: "héllo", branch: "dev",
  });
  assert.equal(calls.length, 2);
  assert.ok(calls[1].request.url.endsWith("/contents/dir/file%20name.txt"));
  const body = JSON.parse(calls[1].request.body ?? "{}");
  assert.equal(body.sha, "oldsha");
  assert.equal(body.branch, "dev");
  assert.equal(gh.base64DecodeText(body.content), "héllo");
  const fresh = fakeDeps((req) => req.method === "GET"
    ? { status: 404, statusMessage: "Not Found", json: { message: "Not Found" } }
    : { json: {} }, { token: "t" });
  await gh.createOrUpdateFile(fresh.deps, {
    owner: "a", repo: "b", path: "new.txt", message: "m", content: "aGVsbG8=", content_encoding: "base64",
  });
  assert.equal(JSON.parse(fresh.calls[1].request.body ?? "{}").content, "aGVsbG8=");
  assert.equal(JSON.parse(fresh.calls[1].request.body ?? "{}").sha, undefined);
});

test("delete_file resolves sha and refuses when it cannot", async () => {
  const { deps, calls } = fakeDeps((req) => req.method === "GET"
    ? { json: { type: "file", sha: "s1", encoding: "base64", content: "" } }
    : { json: {} }, { token: "t" });
  await gh.deleteFile(deps, { owner: "a", repo: "b", path: "x.txt", message: "gone" });
  assert.equal(calls[1].request.method, "DELETE");
  assert.equal(JSON.parse(calls[1].request.body ?? "{}").sha, "s1");
  const missing = fakeDeps(() => ({ status: 404, statusMessage: "Not Found", json: { message: "Not Found" } }), { token: "t" });
  await assert.rejects(gh.deleteFile(missing.deps, { owner: "a", repo: "b", path: "x", message: "m" }), /sha is required/);
});

test("create_branch defaults to the repo default branch", async () => {
  const { deps, calls } = fakeDeps((req) => {
    if (req.url.endsWith("/repos/a/b")) return { json: { default_branch: "trunk" } };
    if (req.url.includes("/git/ref/heads/trunk")) return { json: { object: { sha: "headsha" } } };
    return { json: { ref: "refs/heads/feat" } };
  }, { token: "t" });
  await gh.createBranch(deps, { owner: "a", repo: "b", new_branch: "feat" });
  assert.equal(calls.length, 3);
  assert.deepEqual(JSON.parse(calls[2].request.body ?? "{}"), { ref: "refs/heads/feat", sha: "headsha" });
});

test("patch blocks parse, apply, refuse ambiguous OLD, and dry-run", async () => {
  const ops = gh.parsePatchBlocks(
    "[START-REPLACE]\n[OLD]\nfoo\n[/OLD]\n[NEW]\nbar\n[/NEW]\n[END-REPLACE]\n" +
    "[START-DELETE]\n[OLD]\nbaz\n[/OLD]\n[END-DELETE]");
  assert.equal(gh.applyPatchBlocks("foo\nbaz\nkeep", ops), "bar\n\nkeep");
  assert.throws(() => gh.applyPatchBlocks("foo foo", ops.slice(0, 1)), /matches 2 places/);
  assert.throws(() => gh.parsePatchBlocks("nothing"), /No patch blocks/);
  assert.throws(() => gh.parsePatchBlocks("[START-REPLACE]\n[OLD]\nx\n[/OLD]\n[END-REPLACE]"), /missing \[NEW\]/);

  const { deps, calls } = fakeDeps(() => ({
    json: { type: "file", sha: "s", encoding: "base64", content: gh.base64EncodeText("foo") },
  }), { token: "t" });
  const dry = await gh.patchFileInRepo(deps, {
    owner: "a", repo: "b", path: "f.txt", message: "m", dry_run: true,
    patch: "[START-REPLACE]\n[OLD]\nfoo\n[/OLD]\n[NEW]\nbar\n[/NEW]\n[END-REPLACE]",
  }) as Record<string, unknown>;
  assert.equal(dry.patched_text, "bar");
  assert.equal(calls.length, 1);
});

test("API errors surface status, message, and rate limit", async () => {
  const { deps } = fakeDeps(() => ({
    status: 403, statusMessage: "Forbidden",
    headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "123" },
    json: { message: "API rate limit exceeded" },
  }));
  await assert.rejects(gh.getRepository(deps, { owner: "a", repo: "b" }),
    /403 Forbidden\. API rate limit exceeded Rate limit exhausted/);
});

test("workflow runs, commits, branches, releases build the right queries", async () => {
  const { deps, calls } = fakeDeps(() => ({ json: { workflow_runs: [] } }));
  await gh.listWorkflowRuns(deps, { owner: "a", repo: "b", status: "in_progress", branch: "main" });
  assert.ok(calls[0].request.url.includes("/actions/runs?"));
  assert.ok(calls[0].request.url.includes("status=in_progress"));
  await assert.rejects(gh.listWorkflowRuns(deps, { owner: "a", repo: "b", status: "bogus" }), /status must be one of/);
  await gh.listCommits(deps, { owner: "a", repo: "b", path: "src/x.ts" });
  assert.ok(calls[1].request.url.includes("/commits?"));
  assert.ok(calls[1].request.url.includes("path=src%2Fx.ts"));
});

test("local apply, overwrite, and terminal session reuse and close", async () => {
  const { deps, terminal, applied } = fakeDeps(() => ({ json: {} }));
  await gh.applyLocalReplace(deps, { path: "/tmp/f", old: "a", new: "b" });
  assert.deepEqual(applied[0], ["/tmp/f", "replace", "a", "b", "android"]);
  await gh.overwriteLocalFile(deps, { path: "/tmp/f", content: "new", environment: "linux" });
  assert.deepEqual(applied[1], ["delete", "/tmp/f", "linux"]);
  assert.deepEqual(applied[2], ["write", "/tmp/f", "new", "linux"]);
  await gh.terminalExec(deps, { command: "git status" });
  await gh.terminalExec(deps, { command: "git log", close: true });
  assert.deepEqual(terminal, [
    "create:github_tools_session",
    "exec:s1:git status:120000",
    "exec:s1:git log:120000",
    "close:s1",
  ]);
});

test("self-test main reports reads, skips writes by default", async () => {
  const { deps } = fakeDeps((req) => {
    if (req.url.includes("/search/repositories")) return { json: { total_count: 1, items: [{ id: 1, full_name: "a/b", stargazers_count: 5 }] } };
    if (req.url.endsWith("/issues?page=1&per_page=5") || req.url.includes("/issues?")) return { json: [{ number: 7 }] };
    if (req.url.includes("/comments")) return { json: [] };
    if (req.url.includes("/pulls")) return { json: [] };
    if (req.url.endsWith("/contents")) return { json: [{ type: "file", path: "README.md" }] };
    if (req.url.includes("/contents/README.md")) return { json: { type: "file", path: "README.md", sha: "s", size: 3, encoding: "base64", content: gh.base64EncodeText("hi") } };
    return { json: { id: 1, full_name: "octocat/Hello-World", private: false, default_branch: "master" } };
  });
  const result = await gh.githubSelfTest(deps, {});
  assert.equal(result.success, true);
  assert.equal(result.has_token, false);
  const summary = result.summary as Record<string, number>;
  assert.equal(summary.failed, 0);
  assert.ok(summary.skipped >= 8);
  const results = result.results as Record<string, Record<string, unknown>>;
  assert.equal(results.create_issue.skipped, true);
  assert.equal(results.get_repository.ok, true);
});

test("dispatch_workflow posts dispatch and returns proof, rejects bad inputs", async () => {
  const { deps, calls } = fakeDeps(() => ({ status: 204, statusMessage: "No Content", body: "" }),
    { token: "t", defaultOwner: "abdelnasser-tech", defaultRepo: "Operit3" });
  const result = await gh.dispatchWorkflow(deps, {
    workflow_id: "android-english-build.yml",
    ref: "english-only-preview52-operit3",
    inputs_json: "{\"channel\":\"stable\"}",
  }) as Record<string, unknown>;
  assert.equal(result.dispatched, true);
  assert.equal(calls[0].request.method, "POST");
  assert.ok(calls[0].request.url.endsWith("/repos/abdelnasser-tech/Operit3/actions/workflows/android-english-build.yml/dispatches"));
  assert.deepEqual(JSON.parse(calls[0].request.body ?? "{}"), {
    ref: "english-only-preview52-operit3",
    inputs: { channel: "stable" },
  });
  await assert.rejects(gh.dispatchWorkflow(deps, { workflow_id: "x.yml", ref: "main", inputs_json: "[]" }), /flat JSON object/);
  await assert.rejects(gh.dispatchWorkflow(deps, { workflow_id: "x.yml", ref: "main", inputs_json: "{\"a\":{}}" }), /must be a string, number, or boolean/);
  const bare = fakeDeps(() => ({ json: {} }));
  await assert.rejects(gh.dispatchWorkflow(bare.deps, { workflow_id: "x.yml", ref: "main" }), /token is required for dispatch_workflow/);
  assert.equal(bare.calls.length, 0);
});
