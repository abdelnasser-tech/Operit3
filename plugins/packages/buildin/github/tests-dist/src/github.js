"use strict";
/**
 * GitHub REST toolkit, Operit 1 examples/github ported to the Operit 2
 * host. Same 20 tools (search, repos, issues, pull requests, contents,
 * branches, repo patch, local apply, terminal, self-test main), with
 * every API option the endpoints accept exposed instead of only the
 * Operit 1 subset, and no hidden defaults: page size, merge method,
 * draft, include-pull-requests, session name, and timeouts all come
 * from stored settings when a call omits them.
 *
 * All network and terminal access goes through injected deps so node
 * tests run the real logic against fakes.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.GithubApiError = void 0;
exports.utf8ToBytes = utf8ToBytes;
exports.bytesToUtf8 = bytesToUtf8;
exports.base64EncodeText = base64EncodeText;
exports.base64DecodeText = base64DecodeText;
exports.buildUrl = buildUrl;
exports.defaultHeaders = defaultHeaders;
exports.requestJson = requestJson;
exports.searchRepositories = searchRepositories;
exports.getRepository = getRepository;
exports.searchCode = searchCode;
exports.rateLimit = rateLimit;
exports.getAuthenticatedUser = getAuthenticatedUser;
exports.listIssues = listIssues;
exports.createIssue = createIssue;
exports.commentIssue = commentIssue;
exports.listIssueComments = listIssueComments;
exports.listPullRequests = listPullRequests;
exports.createPullRequest = createPullRequest;
exports.getPullRequest = getPullRequest;
exports.mergePullRequest = mergePullRequest;
exports.getFileContent = getFileContent;
exports.createOrUpdateFile = createOrUpdateFile;
exports.deleteFile = deleteFile;
exports.createBranch = createBranch;
exports.listBranches = listBranches;
exports.listCommits = listCommits;
exports.listReleases = listReleases;
exports.listWorkflowRuns = listWorkflowRuns;
exports.dispatchWorkflow = dispatchWorkflow;
exports.parsePatchBlocks = parsePatchBlocks;
exports.applyPatchBlocks = applyPatchBlocks;
exports.patchFileInRepo = patchFileInRepo;
exports.applyLocalReplace = applyLocalReplace;
exports.applyLocalDelete = applyLocalDelete;
exports.overwriteLocalFile = overwriteLocalFile;
exports.terminalExec = terminalExec;
exports.githubSelfTest = githubSelfTest;
const config_1 = require("./config");
/* ---------------- base64, UTF-8 safe, no host globals needed ---------------- */
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function utf8ToBytes(text) {
    const bytes = [];
    for (let i = 0; i < text.length; i++) {
        let code = text.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
            const low = text.charCodeAt(i + 1);
            if (low >= 0xdc00 && low <= 0xdfff) {
                code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
                i++;
            }
        }
        if (code < 0x80)
            bytes.push(code);
        else if (code < 0x800)
            bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        else if (code < 0x10000)
            bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        else
            bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
    return bytes;
}
function bytesToUtf8(bytes) {
    let out = "";
    let i = 0;
    while (i < bytes.length) {
        const b = bytes[i];
        let code;
        let extra;
        if (b < 0x80) {
            code = b;
            extra = 0;
        }
        else if ((b & 0xe0) === 0xc0) {
            code = b & 0x1f;
            extra = 1;
        }
        else if ((b & 0xf0) === 0xe0) {
            code = b & 0x0f;
            extra = 2;
        }
        else if ((b & 0xf8) === 0xf0) {
            code = b & 0x07;
            extra = 3;
        }
        else {
            out += "�";
            i++;
            continue;
        }
        if (i + extra >= bytes.length) {
            out += "�";
            break;
        }
        for (let j = 1; j <= extra; j++)
            code = (code << 6) | (bytes[i + j] & 0x3f);
        i += extra + 1;
        if (code > 0xffff) {
            code -= 0x10000;
            out += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff));
        }
        else {
            out += String.fromCharCode(code);
        }
    }
    return out;
}
function base64EncodeText(text) {
    const bytes = utf8ToBytes(text);
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i];
        const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
        const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
        out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
        out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : "=";
        out += i + 2 < bytes.length ? B64[c & 63] : "=";
    }
    return out;
}
function base64DecodeText(base64) {
    const clean = base64.replace(/[^A-Za-z0-9+/=]/g, "");
    const bytes = [];
    for (let i = 0; i + 3 < clean.length + 3 && i < clean.length; i += 4) {
        const chunk = clean.slice(i, i + 4);
        if (chunk.length < 2)
            break;
        const vals = chunk.split("").map((ch) => (ch === "=" ? 0 : B64.indexOf(ch)));
        if (vals.some((v) => v < 0))
            throw new Error("Invalid base64 content from GitHub");
        bytes.push((vals[0] << 2) | (vals[1] >> 4));
        if (chunk.length > 2 && chunk[2] !== "=")
            bytes.push(((vals[1] & 15) << 4) | (vals[2] >> 2));
        if (chunk.length > 3 && chunk[3] !== "=")
            bytes.push(((vals[2] & 3) << 6) | vals[3]);
    }
    return bytesToUtf8(bytes);
}
/* ---------------- request plumbing ---------------- */
function buildUrl(baseUrl, pathname, query) {
    const base = baseUrl.replace(/\/+$/, "");
    const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
    const qs = [];
    if (query) {
        for (const key of Object.keys(query)) {
            const value = query[key];
            if (value === undefined || value === null || value === "")
                continue;
            qs.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
        }
    }
    return qs.length > 0 ? `${base}${path}?${qs.join("&")}` : `${base}${path}`;
}
function defaultHeaders(deps, extra) {
    const headers = {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": deps.config.apiVersion,
        "User-Agent": deps.config.userAgent,
    };
    const token = (0, config_1.resolveToken)(deps.config, deps.getEnv);
    if (token)
        headers.Authorization = `Bearer ${token}`;
    if (extra)
        for (const key of Object.keys(extra))
            headers[key] = extra[key];
    return headers;
}
class GithubApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
exports.GithubApiError = GithubApiError;
async function requestJson(deps, options) {
    const url = buildUrl((0, config_1.resolveApiBaseUrl)(deps.config, deps.getEnv), options.pathname, options.query);
    const response = await deps.http({
        url,
        method: options.method,
        headers: defaultHeaders(deps, options.headers),
        body: options.body === undefined || options.method === "GET" ? undefined : JSON.stringify(options.body),
        timeoutMs: deps.config.timeoutMs,
    });
    if (response.status < 200 || response.status >= 300) {
        let detail = response.body;
        try {
            const parsed = JSON.parse(response.body);
            if (typeof parsed.message === "string") {
                detail = parsed.message;
                if (Array.isArray(parsed.errors))
                    detail += " " + JSON.stringify(parsed.errors);
            }
        }
        catch { /* keep raw body */ }
        const rate = response.headers["x-ratelimit-remaining"] === "0"
            ? " Rate limit exhausted, resets at " + (response.headers["x-ratelimit-reset"] ?? "unknown") + "."
            : "";
        throw new GithubApiError(response.status, `GitHub API error: ${response.status} ${response.statusMessage}. ${detail}${rate}`);
    }
    if (response.body.trim() === "")
        return undefined;
    return JSON.parse(response.body);
}
function requireToken(deps, tool) {
    if (!(0, config_1.resolveToken)(deps.config, deps.getEnv)) {
        throw new Error(`A GitHub token is required for ${tool}. Set it in GitHub settings or the GITHUB_TOKEN env value.`);
    }
}
function requireText(value, name) {
    if (typeof value !== "string" || value.trim() === "")
        throw new Error(`${name} is required and must be non-empty text`);
    return value;
}
function repoPath(deps, params) {
    const owner = typeof params.owner === "string" && params.owner.trim() ? params.owner.trim() : deps.config.defaultOwner;
    const repo = typeof params.repo === "string" && params.repo.trim() ? params.repo.trim() : deps.config.defaultRepo;
    if (!owner)
        throw new Error("owner is required (no default owner in GitHub settings)");
    if (!repo)
        throw new Error("repo is required (no default repo in GitHub settings)");
    return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}
function pageParams(deps, params) {
    const page = typeof params.page === "number" && params.page >= 1 ? Math.floor(params.page) : 1;
    const per = typeof params.per_page === "number" && params.per_page >= 1
        ? Math.min(100, Math.floor(params.per_page))
        : deps.config.defaultPerPage;
    return { page, per_page: per };
}
function oneOfParam(value, allowed, fallback, name) {
    if (value === undefined || value === "")
        return fallback;
    if (typeof value === "string" && allowed.includes(value))
        return value;
    throw new Error(`${name} must be one of ${allowed.join(", ")}, got ${JSON.stringify(value)}`);
}
function stringList(value, name) {
    if (value === undefined)
        return undefined;
    if (typeof value === "string")
        return value.split(",").map((s) => s.trim()).filter(Boolean);
    if (Array.isArray(value) && value.every((v) => typeof v === "string"))
        return value;
    throw new Error(`${name} must be a string array or a comma-separated string`);
}
function contentPath(repo, path) {
    const encoded = path.split("/").filter((part) => part !== "").map(encodeURIComponent).join("/");
    return encoded ? `${repo}/contents/${encoded}` : `${repo}/contents`;
}
/* ---------------- repos and search ---------------- */
async function searchRepositories(deps, params) {
    const sort = oneOfParam(params.sort, ["stars", "forks", "help-wanted-issues", "updated"], undefined, "sort");
    const order = oneOfParam(params.order, ["desc", "asc"], undefined, "order");
    return requestJson(deps, {
        method: "GET",
        pathname: "/search/repositories",
        query: { q: requireText(params.query, "query"), sort, order, ...pageParams(deps, params) },
    });
}
async function getRepository(deps, params) {
    return requestJson(deps, { method: "GET", pathname: repoPath(deps, params) });
}
async function searchCode(deps, params) {
    const sort = oneOfParam(params.sort, ["indexed"], undefined, "sort");
    const order = oneOfParam(params.order, ["desc", "asc"], undefined, "order");
    return requestJson(deps, {
        method: "GET",
        pathname: "/search/code",
        query: { q: requireText(params.query, "query"), sort, order, ...pageParams(deps, params) },
    });
}
async function rateLimit(deps) {
    return requestJson(deps, { method: "GET", pathname: "/rate_limit" });
}
async function getAuthenticatedUser(deps) {
    requireToken(deps, "get_authenticated_user");
    return requestJson(deps, { method: "GET", pathname: "/user" });
}
/* ---------------- issues ---------------- */
async function listIssues(deps, params) {
    const state = oneOfParam(params.state, ["open", "closed", "all"], "open", "state");
    const sort = oneOfParam(params.sort, ["created", "updated", "comments"], undefined, "sort");
    const direction = oneOfParam(params.direction, ["asc", "desc"], undefined, "direction");
    const items = await requestJson(deps, {
        method: "GET",
        pathname: `${repoPath(deps, params)}/issues`,
        query: {
            state, sort, direction,
            labels: typeof params.labels === "string" ? params.labels : stringList(params.labels, "labels")?.join(","),
            creator: typeof params.creator === "string" ? params.creator : undefined,
            assignee: typeof params.assignee === "string" ? params.assignee : undefined,
            mentioned: typeof params.mentioned === "string" ? params.mentioned : undefined,
            milestone: typeof params.milestone === "string" || typeof params.milestone === "number" ? String(params.milestone) : undefined,
            since: typeof params.since === "string" ? params.since : undefined,
            ...pageParams(deps, params),
        },
    });
    const include = typeof params.include_pull_requests === "boolean"
        ? params.include_pull_requests
        : deps.config.includePullRequests;
    return include ? items : items.filter((item) => !item || !item.pull_request);
}
async function createIssue(deps, params) {
    requireToken(deps, "create_issue");
    return requestJson(deps, {
        method: "POST",
        pathname: `${repoPath(deps, params)}/issues`,
        body: {
            title: requireText(params.title, "title"),
            body: typeof params.body === "string" ? params.body : undefined,
            labels: stringList(params.labels, "labels"),
            assignees: stringList(params.assignees, "assignees"),
            milestone: typeof params.milestone === "number" ? params.milestone : undefined,
        },
    });
}
async function commentIssue(deps, params) {
    requireToken(deps, "comment_issue");
    const number = requireIssueNumber(params.issue_number, "issue_number");
    return requestJson(deps, {
        method: "POST",
        pathname: `${repoPath(deps, params)}/issues/${number}/comments`,
        body: { body: requireText(params.body, "body") },
    });
}
async function listIssueComments(deps, params) {
    const number = requireIssueNumber(params.issue_number, "issue_number");
    const sort = oneOfParam(params.sort, ["created", "updated"], undefined, "sort");
    const direction = oneOfParam(params.direction, ["asc", "desc"], undefined, "direction");
    return requestJson(deps, {
        method: "GET",
        pathname: `${repoPath(deps, params)}/issues/${number}/comments`,
        query: {
            sort, direction,
            since: typeof params.since === "string" ? params.since : undefined,
            ...pageParams(deps, params),
        },
    });
}
function requireIssueNumber(value, name) {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
        throw new Error(`${name} is required and must be a positive integer`);
    }
    return value;
}
/* ---------------- pull requests ---------------- */
async function listPullRequests(deps, params) {
    const state = oneOfParam(params.state, ["open", "closed", "all"], "open", "state");
    const sort = oneOfParam(params.sort, ["created", "updated", "popularity", "long-running"], undefined, "sort");
    const direction = oneOfParam(params.direction, ["asc", "desc"], undefined, "direction");
    return requestJson(deps, {
        method: "GET",
        pathname: `${repoPath(deps, params)}/pulls`,
        query: {
            state, sort, direction,
            head: typeof params.head === "string" ? params.head : undefined,
            base: typeof params.base === "string" ? params.base : undefined,
            ...pageParams(deps, params),
        },
    });
}
async function createPullRequest(deps, params) {
    requireToken(deps, "create_pull_request");
    return requestJson(deps, {
        method: "POST",
        pathname: `${repoPath(deps, params)}/pulls`,
        body: {
            title: requireText(params.title, "title"),
            head: requireText(params.head, "head"),
            base: requireText(params.base, "base"),
            body: typeof params.body === "string" ? params.body : undefined,
            draft: typeof params.draft === "boolean" ? params.draft : deps.config.pullRequestDraft,
            maintainer_can_modify: typeof params.maintainer_can_modify === "boolean" ? params.maintainer_can_modify : undefined,
        },
    });
}
async function getPullRequest(deps, params) {
    const number = requireIssueNumber(params.pull_number, "pull_number");
    return requestJson(deps, { method: "GET", pathname: `${repoPath(deps, params)}/pulls/${number}` });
}
async function mergePullRequest(deps, params) {
    requireToken(deps, "merge_pull_request");
    const number = requireIssueNumber(params.pull_number, "pull_number");
    const method = oneOfParam(params.merge_method, ["merge", "squash", "rebase"], deps.config.mergeMethod, "merge_method");
    return requestJson(deps, {
        method: "PUT",
        pathname: `${repoPath(deps, params)}/pulls/${number}/merge`,
        body: {
            commit_title: typeof params.commit_title === "string" ? params.commit_title : undefined,
            commit_message: typeof params.commit_message === "string" ? params.commit_message : undefined,
            merge_method: method,
            sha: typeof params.sha === "string" ? params.sha : undefined,
        },
    });
}
/* ---------------- contents and branches ---------------- */
async function getFileContent(deps, params) {
    const path = typeof params.path === "string" ? params.path : "";
    const data = await requestJson(deps, {
        method: "GET",
        pathname: contentPath(repoPath(deps, params), path),
        query: { ref: typeof params.ref === "string" ? params.ref : undefined },
    });
    if (data && !Array.isArray(data) && data.type === "file"
        && typeof data.content === "string" && data.encoding === "base64") {
        return { ...data, decoded_text: base64DecodeText(data.content) };
    }
    return data;
}
async function resolveFileSha(deps, params, path, branch) {
    try {
        const existing = await getFileContent(deps, { ...params, path, ref: branch });
        return typeof existing?.sha === "string" ? existing.sha : undefined;
    }
    catch {
        return undefined;
    }
}
function identity(value, name) {
    if (value === undefined)
        return undefined;
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        throw new Error(`${name} must be an object with name and email`);
    }
    const record = value;
    return {
        name: requireText(record.name, `${name}.name`),
        email: requireText(record.email, `${name}.email`),
        date: typeof record.date === "string" ? record.date : undefined,
    };
}
async function createOrUpdateFile(deps, params) {
    requireToken(deps, "create_or_update_file");
    const path = requireText(params.path, "path");
    const encoding = oneOfParam(params.content_encoding, ["utf-8", "base64"], "utf-8", "content_encoding");
    const content = requireText(params.content, "content");
    const branch = typeof params.branch === "string" ? params.branch : undefined;
    const sha = typeof params.sha === "string" ? params.sha : await resolveFileSha(deps, params, path, branch);
    return requestJson(deps, {
        method: "PUT",
        pathname: contentPath(repoPath(deps, params), path),
        body: {
            message: requireText(params.message, "message"),
            content: encoding === "base64" ? content : base64EncodeText(content),
            branch,
            sha,
            committer: identity(params.committer, "committer"),
            author: identity(params.author, "author"),
        },
    });
}
async function deleteFile(deps, params) {
    requireToken(deps, "delete_file");
    const path = requireText(params.path, "path");
    const branch = typeof params.branch === "string" ? params.branch : undefined;
    const sha = typeof params.sha === "string" ? params.sha : await resolveFileSha(deps, params, path, branch);
    if (!sha)
        throw new Error("File sha is required and could not be resolved automatically. Pass sha explicitly.");
    return requestJson(deps, {
        method: "DELETE",
        pathname: contentPath(repoPath(deps, params), path),
        body: {
            message: requireText(params.message, "message"),
            branch,
            sha,
            committer: identity(params.committer, "committer"),
            author: identity(params.author, "author"),
        },
    });
}
async function createBranch(deps, params) {
    requireToken(deps, "create_branch");
    const repo = repoPath(deps, params);
    const newBranch = requireText(params.new_branch, "new_branch");
    let fromBranch = typeof params.from_branch === "string" && params.from_branch.trim() ? params.from_branch.trim() : "";
    if (!fromBranch) {
        const info = await requestJson(deps, { method: "GET", pathname: repo });
        fromBranch = typeof info.default_branch === "string" ? info.default_branch : "main";
    }
    const ref = await requestJson(deps, {
        method: "GET",
        pathname: `${repo}/git/ref/heads/${fromBranch.split("/").map(encodeURIComponent).join("/")}`,
    });
    const sha = ref.object?.sha;
    if (typeof sha !== "string" || !sha)
        throw new Error(`Cannot resolve branch sha for ${fromBranch}`);
    return requestJson(deps, {
        method: "POST",
        pathname: `${repo}/git/refs`,
        body: { ref: `refs/heads/${newBranch}`, sha },
    });
}
async function listBranches(deps, params) {
    return requestJson(deps, {
        method: "GET",
        pathname: `${repoPath(deps, params)}/branches`,
        query: {
            protected: typeof params.protected === "boolean" ? params.protected : undefined,
            ...pageParams(deps, params),
        },
    });
}
async function listCommits(deps, params) {
    return requestJson(deps, {
        method: "GET",
        pathname: `${repoPath(deps, params)}/commits`,
        query: {
            sha: typeof params.sha === "string" ? params.sha : undefined,
            path: typeof params.path === "string" ? params.path : undefined,
            author: typeof params.author === "string" ? params.author : undefined,
            committer: typeof params.committer === "string" ? params.committer : undefined,
            since: typeof params.since === "string" ? params.since : undefined,
            until: typeof params.until === "string" ? params.until : undefined,
            ...pageParams(deps, params),
        },
    });
}
async function listReleases(deps, params) {
    return requestJson(deps, {
        method: "GET",
        pathname: `${repoPath(deps, params)}/releases`,
        query: { ...pageParams(deps, params) },
    });
}
async function listWorkflowRuns(deps, params) {
    const status = oneOfParam(params.status, ["completed", "action_required", "cancelled", "failure", "neutral", "skipped", "stale", "success", "timed_out", "in_progress", "queued", "requested", "waiting", "pending"], undefined, "status");
    return requestJson(deps, {
        method: "GET",
        pathname: `${repoPath(deps, params)}/actions/runs`,
        query: {
            actor: typeof params.actor === "string" ? params.actor : undefined,
            branch: typeof params.branch === "string" ? params.branch : undefined,
            event: typeof params.event === "string" ? params.event : undefined,
            status,
            created: typeof params.created === "string" ? params.created : undefined,
            head_sha: typeof params.head_sha === "string" ? params.head_sha : undefined,
            exclude_pull_requests: typeof params.exclude_pull_requests === "boolean" ? params.exclude_pull_requests : undefined,
            ...pageParams(deps, params),
        },
    });
}
async function dispatchWorkflow(deps, params) {
    requireToken(deps, "dispatch_workflow");
    const workflowId = requireText(params.workflow_id, "workflow_id").trim();
    const ref = requireText(params.ref, "ref").trim();
    let inputs;
    if (params.inputs_json !== undefined && params.inputs_json !== "") {
        if (typeof params.inputs_json !== "string")
            throw new Error("inputs_json must be a JSON object string");
        let parsed;
        try {
            parsed = JSON.parse(params.inputs_json);
        }
        catch {
            throw new Error("inputs_json must be valid JSON");
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("inputs_json must be a flat JSON object");
        }
        inputs = {};
        for (const [key, value] of Object.entries(parsed)) {
            if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
                throw new Error(`inputs_json.${key} must be a string, number, or boolean`);
            }
            inputs[key] = value;
        }
    }
    const path = repoPath(deps, params);
    const owner = typeof params.owner === "string" && params.owner.trim() ? params.owner.trim() : deps.config.defaultOwner;
    const repo = typeof params.repo === "string" && params.repo.trim() ? params.repo.trim() : deps.config.defaultRepo;
    await requestJson(deps, {
        method: "POST",
        pathname: `${path}/actions/workflows/${encodeURIComponent(workflowId)}/dispatches`,
        body: inputs === undefined ? { ref } : { ref, inputs },
    });
    return {
        dispatched: true,
        workflow_id: workflowId,
        ref,
        owner,
        repo,
        note: "GitHub returns no run id for dispatch. Poll list_workflow_runs with event=workflow_dispatch and branch=ref. Do not dispatch again while a run is in progress if the workflow cancels superseded runs.",
    };
}
function parsePatchBlocks(patch) {
    const src = patch.replace(/\r\n/g, "\n");
    const ops = [];
    const blockRegex = /\[START-(REPLACE|DELETE)\]\s*\n([\s\S]*?)\[END-\1\]/g;
    let match;
    while ((match = blockRegex.exec(src)) !== null) {
        const action = match[1];
        const body = match[2] || "";
        const oldMatch = /\[OLD\]\s*\n([\s\S]*?)\n\[\/OLD\]/.exec(body);
        if (!oldMatch)
            throw new Error(`Patch block missing [OLD] section for ${action}`);
        let newContent = "";
        if (action === "REPLACE") {
            const newMatch = /\[NEW\]\s*\n([\s\S]*?)\n\[\/NEW\]/.exec(body);
            if (!newMatch)
                throw new Error("REPLACE block missing [NEW] section");
            newContent = newMatch[1];
        }
        ops.push({ action, oldContent: oldMatch[1], newContent });
    }
    if (ops.length === 0)
        throw new Error("No patch blocks found. Use [START-REPLACE] and [START-DELETE] blocks.");
    return ops;
}
function applyPatchBlocks(original, ops) {
    let out = original.replace(/\r\n/g, "\n");
    for (const op of ops) {
        const count = out.split(op.oldContent).length - 1;
        if (count === 0)
            throw new Error("OLD block content not found in target file.");
        if (count > 1)
            throw new Error(`OLD block content matches ${count} places in target file, refusing to guess. Add surrounding lines to make it unique.`);
        out = op.action === "DELETE" ? out.replace(op.oldContent, "") : out.replace(op.oldContent, op.newContent);
    }
    return out;
}
async function patchFileInRepo(deps, params) {
    requireToken(deps, "patch_file_in_repo");
    const path = requireText(params.path, "path");
    const branch = typeof params.branch === "string" ? params.branch : undefined;
    const file = await getFileContent(deps, { ...params, path, ref: branch });
    const originalText = typeof file?.decoded_text === "string" ? file.decoded_text : "";
    const sha = typeof file?.sha === "string" ? file.sha : undefined;
    if (!sha)
        throw new Error("Cannot patch file: sha missing, is path a file?");
    const patched = applyPatchBlocks(originalText, parsePatchBlocks(requireText(params.patch, "patch")));
    if (params.dry_run === true) {
        return { dry_run: true, path, branch: branch ?? null, sha, patched_text: patched };
    }
    return createOrUpdateFile(deps, {
        ...params, path, branch, sha,
        message: requireText(params.message, "message"),
        content: patched, content_encoding: "utf-8",
    });
}
/* ---------------- local side ---------------- */
function localEnvironment(deps, params) {
    return oneOfParam(params.environment, ["android", "linux"], deps.config.localEnvironment, "environment");
}
async function applyLocalReplace(deps, params) {
    return deps.filesApply(requireText(params.path, "path"), "replace", requireText(params.old, "old"), typeof params.new === "string" ? params.new : "", localEnvironment(deps, params));
}
async function applyLocalDelete(deps, params) {
    return deps.filesApply(requireText(params.path, "path"), "delete", requireText(params.old, "old"), undefined, localEnvironment(deps, params));
}
async function overwriteLocalFile(deps, params) {
    const path = requireText(params.path, "path");
    const environment = localEnvironment(deps, params);
    const exists = await deps.filesExists(path, environment);
    if (exists.exists)
        await deps.filesDelete(path, environment);
    return deps.filesWrite(path, typeof params.content === "string" ? params.content : "", environment);
}
let terminalSessionId = null;
let terminalSessionName = "";
async function terminalExec(deps, params) {
    const command = requireText(params.command, "command");
    const sessionName = typeof params.session_name === "string" && params.session_name.trim()
        ? params.session_name.trim()
        : deps.config.terminalSessionName;
    if (!terminalSessionId || terminalSessionName !== sessionName) {
        const session = await deps.terminalCreate(sessionName);
        terminalSessionId = session.sessionId;
        terminalSessionName = sessionName;
    }
    const timeoutMs = typeof params.timeout_ms === "number" && params.timeout_ms >= 1000
        ? Math.min(3600000, Math.floor(params.timeout_ms))
        : deps.config.terminalTimeoutMs;
    try {
        return await deps.terminalExec(terminalSessionId, command, timeoutMs);
    }
    finally {
        if (params.close === true) {
            await deps.terminalClose(terminalSessionId).catch(() => undefined);
            terminalSessionId = null;
            terminalSessionName = "";
        }
    }
}
/* ---------------- self-test, Operit 1 main ---------------- */
async function githubSelfTest(deps, params) {
    const owner = typeof params.owner === "string" && params.owner ? params.owner : deps.config.defaultOwner || "octocat";
    const repo = typeof params.repo === "string" && params.repo ? params.repo : deps.config.defaultRepo || "Hello-World";
    const query = typeof params.query === "string" && params.query ? params.query : "operit";
    const enableWrite = params.enable_write === true;
    const base = { owner, repo };
    const results = {};
    const run = async (name, fn) => {
        try {
            results[name] = { ok: true, data: await fn() };
        }
        catch (error) {
            results[name] = { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
    };
    const summarizeList = (items) => ({
        count: Array.isArray(items) ? items.length : 0,
        first: Array.isArray(items) && items.length > 0 ? items[0] : null,
    });
    await run("get_repository", async () => {
        const r = await getRepository(deps, base);
        return { id: r.id, full_name: r.full_name, private: r.private, default_branch: r.default_branch };
    });
    await run("search_repositories", async () => {
        const r = await searchRepositories(deps, { query, per_page: 5 });
        const items = Array.isArray(r.items) ? r.items : [];
        return {
            total_count: r.total_count, count: items.length,
            first: items[0] ? { id: items[0].id, full_name: items[0].full_name, stargazers_count: items[0].stargazers_count } : null,
        };
    });
    await run("list_issues", async () => summarizeList(await listIssues(deps, { ...base, per_page: 5 })));
    let issueNumber = typeof params.issue_number === "number" ? params.issue_number : undefined;
    if (!issueNumber && results.list_issues.ok) {
        const first = results.list_issues.data?.first;
        if (first && typeof first.number === "number")
            issueNumber = first.number;
    }
    if (issueNumber) {
        await run("list_issue_comments", async () => summarizeList(await listIssueComments(deps, { ...base, issue_number: issueNumber, per_page: 5 })));
    }
    else {
        results.list_issue_comments = { ok: false, skipped: true, reason: "No issue_number provided and none inferred from list_issues." };
    }
    await run("list_pull_requests", async () => summarizeList(await listPullRequests(deps, { ...base, per_page: 5 })));
    let pullNumber = typeof params.pull_number === "number" ? params.pull_number : undefined;
    if (!pullNumber && results.list_pull_requests.ok) {
        const first = results.list_pull_requests.data?.first;
        if (first && typeof first.number === "number")
            pullNumber = first.number;
    }
    if (pullNumber) {
        await run("get_pull_request", async () => {
            const pr = await getPullRequest(deps, { ...base, pull_number: pullNumber });
            return {
                number: pr.number, title: pr.title, state: pr.state, merged: pr.merged,
                head: pr.head?.ref, base: pr.base?.ref,
            };
        });
    }
    else {
        results.get_pull_request = { ok: false, skipped: true, reason: "No pull_number provided and none inferred from list_pull_requests." };
    }
    const path = typeof params.path === "string" && params.path ? params.path : undefined;
    await run("get_file_content", async () => {
        let resolved = path;
        if (!resolved) {
            const root = await getFileContent(deps, { ...base, path: "" });
            if (Array.isArray(root)) {
                const files = root;
                const preferred = ["README.md", "README", "readme.md", "Readme.md", "README.MD"];
                const hit = files.find((it) => it.type === "file" && preferred.includes(String(it.path || it.name || "")))
                    ?? files.find((it) => it.type === "file");
                if (hit)
                    resolved = String(hit.path || hit.name);
            }
        }
        if (!resolved)
            throw new Error("No readable file found in repo root.");
        const f = await getFileContent(deps, { ...base, path: resolved });
        return {
            type: f.type, path: f.path, sha: f.sha, size: f.size,
            has_decoded_text: typeof f.decoded_text === "string" && f.decoded_text.length > 0,
        };
    });
    const writeNames = ["create_issue", "comment_issue", "create_branch", "create_or_update_file",
        "patch_file_in_repo", "delete_file", "create_pull_request", "merge_pull_request"];
    if (!enableWrite) {
        for (const name of writeNames) {
            results[name] = { ok: false, skipped: true, reason: "Skipped: enable_write is false, write operation." };
        }
    }
    else {
        const ts = Date.now();
        const testBranch = `operit-test-${ts}`;
        const testPath = `operit_test_${ts}.txt`;
        const repoInfo = results.get_repository.ok ? results.get_repository.data : undefined;
        const baseBranch = typeof repoInfo?.default_branch === "string" ? repoInfo.default_branch : "main";
        await run("create_branch", () => createBranch(deps, { ...base, new_branch: testBranch, from_branch: baseBranch }));
        await run("create_or_update_file", () => createOrUpdateFile(deps, {
            ...base, path: testPath, message: `operit test create file ${ts}`,
            content: `operit github tools self-test ${ts}`, branch: testBranch,
        }));
        await run("patch_file_in_repo", () => patchFileInRepo(deps, {
            ...base, path: testPath, message: `operit test patch file ${ts}`, branch: testBranch,
            patch: `[START-REPLACE]\n[OLD]\noperit github tools self-test ${ts}\n[/OLD]\n[NEW]\noperit github tools self-test ${ts} (patched)\n[/NEW]\n[END-REPLACE]`,
        }));
        await run("delete_file", async () => {
            const created = results.create_or_update_file.ok
                ? results.create_or_update_file.data?.content
                : undefined;
            const sha = typeof created?.sha === "string" ? created.sha : undefined;
            if (!sha)
                throw new Error("Cannot infer sha from create_or_update_file response.");
            return deleteFile(deps, { ...base, path: testPath, message: `operit test delete file ${ts}`, branch: testBranch, sha });
        });
        await run("create_issue", () => createIssue(deps, {
            ...base, title: `operit self-test issue ${ts}`, body: `created by operit github tools self-test ${ts}`,
        }));
        if (issueNumber) {
            await run("comment_issue", () => commentIssue(deps, { ...base, issue_number: issueNumber, body: `operit self-test comment ${ts}` }));
        }
        else {
            results.comment_issue = { ok: false, skipped: true, reason: "No issue_number available to comment on." };
        }
        const prHead = typeof params.pr_head === "string" ? params.pr_head : "";
        const prBase = typeof params.pr_base === "string" ? params.pr_base : "";
        if (prHead && prBase) {
            await run("create_pull_request", () => createPullRequest(deps, {
                ...base, title: `operit self-test PR ${ts}`, head: prHead, base: prBase, body: `created by operit self-test ${ts}`,
            }));
        }
        else {
            results.create_pull_request = { ok: false, skipped: true, reason: "pr_head and pr_base not provided." };
        }
        if (pullNumber) {
            await run("merge_pull_request", () => mergePullRequest(deps, { ...base, pull_number: pullNumber }));
        }
        else {
            results.merge_pull_request = { ok: false, skipped: true, reason: "No pull_number available to merge." };
        }
    }
    const values = Object.values(results);
    const ok = values.filter((r) => r.ok).length;
    const failed = values.filter((r) => !r.ok && !("skipped" in r)).length;
    const skipped = values.filter((r) => !r.ok && "skipped" in r).length;
    return {
        success: failed === 0,
        base_url: (0, config_1.resolveApiBaseUrl)(deps.config, deps.getEnv),
        has_token: (0, config_1.resolveToken)(deps.config, deps.getEnv) !== "",
        enable_write: enableWrite,
        owner, repo,
        summary: { ok, failed, skipped },
        results,
    };
}
