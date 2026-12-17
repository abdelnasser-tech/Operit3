/* METADATA
{
    "api_version": "2.0.0",
    "name": "coding_tools",
    "display_name": {
        "en": "Coding Tools"
    },
    "description": {
        "en": "Workspace code index tools: search_symbol for definitions, references, and approximate callers and callees, repo_map for the compact symbol outline, rebuild_repo_map and clear_repo_map for index control. Symbols are regex-extracted declarations, not a full AST or language server."
    },
    "category": "Developer",
    "tools": [
        {
            "name": "search_symbol",
            "description": { "en": "Search the workspace code index for a symbol. Returns matching declarations with file and line, text references from grep, and approximate callers and callees. Caller and callee results are text approximations, there is no AST or language server, so verify by reading the files. The index refreshes incrementally before searching." },
            "parameters": [
                { "name": "query", "description": { "en": "Symbol name to find. Exact matches rank first, then prefix, then substring." }, "type": "string", "required": true },
                { "name": "workspace", "description": { "en": "Workspace path to search. Defaults to the workspace bound to the most recent chat." }, "type": "string", "required": false },
                { "name": "include_references", "description": { "en": "Also grep the workspace for text references and approximate callers. Default true." }, "type": "boolean", "required": false },
                { "name": "max_results", "description": { "en": "Maximum definitions and references to return. Default 20." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "repo_map",
            "description": { "en": "Return the compact workspace symbol outline, files with their declarations, plus index status: file and symbol counts, index size, and freshness. Refreshes the index incrementally first." },
            "parameters": [
                { "name": "workspace", "description": { "en": "Workspace path. Defaults to the workspace bound to the most recent chat." }, "type": "string", "required": false },
                { "name": "max_tokens", "description": { "en": "Token budget for the outline, about 4 characters per token. 0 is unlimited. Defaults to the Coding Suite repo map token budget setting." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "rebuild_repo_map",
            "description": { "en": "Force a full re-read and re-index of a workspace, ignoring the incremental cache." },
            "parameters": [
                { "name": "workspace", "description": { "en": "Workspace path. Defaults to the workspace bound to the most recent chat." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "clear_repo_map",
            "description": { "en": "Delete the stored code index for one workspace, or for every workspace when all is true. The next prompt or tool call rebuilds it." },
            "parameters": [
                { "name": "workspace", "description": { "en": "Workspace path. Defaults to the workspace bound to the most recent chat." }, "type": "string", "required": false },
                { "name": "all", "description": { "en": "Clear every stored workspace index instead of one." }, "type": "boolean", "required": false }
            ]
        }
    ]
}*/

import { config, join } from "../config";
import {
    approximateCallees, clearIndexes, findDefinitions, generateRepoMap,
    hostDeps, refreshIndex, resolveWorkspace, summarizeIndex,
} from "../repomap";

async function wrap<TParams>(handler: (params: TParams) => Promise<unknown>, params: TParams): Promise<void> {
    try {
        complete(await handler(params));
    } catch (error) {
        complete({ success: false, message: error instanceof Error ? error.message : String(error) });
    }
}

function maxResults(params: Record<string, unknown>): number {
    const value = params.max_results;
    return typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.floor(value) : 20;
}

async function searchSymbol(params: Record<string, unknown>): Promise<unknown> {
    const query = typeof params.query === "string" ? params.query.trim() : "";
    if (query === "") throw new Error("query is required");
    const workspace = await resolveWorkspace(params.workspace);
    const settings = await config();
    const deps = hostDeps();
    const { index } = await refreshIndex(deps, workspace, settings);
    const limit = maxResults(params);
    const definitions = findDefinitions(index, query, limit);
    const lines: string[] = [
        `Symbol search for "${query}" in ${workspace} (regex-extracted index, verify by reading files):`,
    ];
    if (definitions.length === 0) {
        lines.push("No indexed declaration matches. The symbol may be generated, in an ignored directory, in a file over the size limit, or declared in a shape the extractor does not recognize. Use grep_code to search raw text.");
    }
    for (const definition of definitions) {
        lines.push(`- ${definition.relPath}:${definition.symbol.line} ${definition.symbol.kind} ${definition.symbol.signature} (${definition.match} match)`);
    }

    let references: { filePath: string; lineNumber: number; lineContent: string }[] = [];
    let callers: typeof references = [];
    if (params.include_references !== false && definitions.length > 0) {
        const exact = definitions.find((definition) => definition.match === "exact") ?? definitions[0];
        const name = exact.symbol.name;
        try {
            const result = await deps.grep(workspace, name, { max_results: limit * 5, context_lines: 0 });
            for (const fileMatch of result.matches) {
                for (const lineMatch of fileMatch.lineMatches) {
                    if (!new RegExp("\\b" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(lineMatch.lineContent)) continue;
                    references.push({
                        filePath: fileMatch.filePath, lineNumber: lineMatch.lineNumber,
                        lineContent: lineMatch.lineContent.trim().slice(0, 160),
                    });
                }
            }
        } catch (error) {
            lines.push("Reference grep failed: " + (error instanceof Error ? error.message : String(error)));
        }
        const definitionKeys = new Set(definitions.map((d) => d.relPath + ":" + d.symbol.line));
        callers = references.filter((reference) =>
            reference.lineContent.includes(name + "(")
            && ![...definitionKeys].some((key) => reference.filePath.endsWith(key.split(":")[0])
                && reference.lineNumber === Number(key.split(":")[1])));
        references = references.slice(0, limit);
        callers = callers.slice(0, limit);
        lines.push("", `References (text search, ${references.length} shown):`);
        for (const reference of references) {
            lines.push(`- ${reference.filePath}:${reference.lineNumber} ${reference.lineContent}`);
        }
        lines.push("", "Approximate callers (reference lines that call the name, text approximation only):");
        if (callers.length === 0) lines.push("- none found by text search");
        for (const caller of callers) {
            lines.push(`- ${caller.filePath}:${caller.lineNumber} ${caller.lineContent}`);
        }

        const exactDefinition = exact;
        try {
            const content = (await deps.read(join(workspace, exactDefinition.relPath))).content;
            const allLines = content.split("\n");
            const fileSymbols = index.files[exactDefinition.relPath]?.symbols ?? [];
            const next = fileSymbols.find((symbol) => symbol.line > exactDefinition.symbol.line);
            const end = next ? next.line - 1 : Math.min(allLines.length, exactDefinition.symbol.line + 200);
            const callees = approximateCallees(index, exactDefinition,
                allLines.slice(exactDefinition.symbol.line, end));
            lines.push("", "Approximate callees (indexed symbols called inside the definition body, text approximation only):");
            lines.push(callees.length > 0 ? "- " + callees.join(", ") : "- none found by text search");
        } catch (error) {
            lines.push("Callee approximation failed: " + (error instanceof Error ? error.message : String(error)));
        }
    }

    return {
        success: true,
        results: lines.join("\n"),
        workspace,
        definitions: definitions.map((d) => ({
            path: d.relPath, line: d.symbol.line, kind: d.symbol.kind,
            name: d.symbol.name, signature: d.symbol.signature, match: d.match,
        })),
        references,
        callers,
        approximation: "Definitions are regex-extracted declarations. References, callers, and callees are text approximations, no AST or language server.",
    };
}

async function repoMap(params: Record<string, unknown>): Promise<unknown> {
    const workspace = await resolveWorkspace(params.workspace);
    const settings = await config();
    const { index, changedFiles, reusedFiles, removedFiles } =
        await refreshIndex(hostDeps(), workspace, settings);
    const summary = summarizeIndex(index);
    const maxTokens = typeof params.max_tokens === "number" && Number.isFinite(params.max_tokens)
        ? Math.max(0, Math.floor(params.max_tokens)) : settings.repoMapMaxTokens;
    const map = generateRepoMap(index, maxTokens > 0 ? maxTokens * 4 : 0);
    const header = [
        `Repo map for ${workspace}: ${summary.files} files, ${summary.symbols} symbols, index ${summary.bytes} bytes, updated ${new Date(summary.updatedAt).toISOString()}.`,
        `Refresh: ${changedFiles} changed, ${reusedFiles} reused from cache, ${removedFiles} removed.`,
        summary.truncatedByLimit
            ? `Truncated by the max files setting: ${summary.files} of ${summary.totalFilesSeen} indexable files indexed.`
            : `All ${summary.totalFilesSeen} indexable files indexed.`,
        summary.skippedLargeFiles > 0
            ? `${summary.skippedLargeFiles} files skipped for exceeding the max file characters setting.` : "",
        "Symbols are regex-extracted declarations, not a full AST.",
    ].filter((line) => line !== "").join("\n");
    return { success: true, results: header + "\n\n" + map, ...summary };
}

async function rebuildRepoMap(params: Record<string, unknown>): Promise<unknown> {
    const workspace = await resolveWorkspace(params.workspace);
    const settings = await config();
    const { index, changedFiles, removedFiles } =
        await refreshIndex(hostDeps(), workspace, settings, true);
    const summary = summarizeIndex(index);
    return {
        success: true,
        results: `Rebuilt repo map for ${workspace}: ${summary.files} files, ${summary.symbols} symbols, `
            + `${changedFiles} files re-read, ${removedFiles} removed, index ${summary.bytes} bytes.`,
        ...summary,
    };
}

async function clearRepoMap(params: Record<string, unknown>): Promise<unknown> {
    const deps = hostDeps();
    if (params.all === true) {
        const cleared = await clearIndexes(deps);
        return { success: true, results: `Cleared ${cleared} stored workspace index(es). The next prompt or tool call rebuilds what it needs.` };
    }
    const workspace = await resolveWorkspace(params.workspace);
    const cleared = await clearIndexes(deps, workspace);
    return {
        success: true,
        results: cleared > 0
            ? `Cleared the stored repo map index for ${workspace}. The next prompt or tool call rebuilds it.`
            : `No stored repo map index existed for ${workspace}.`,
        workspace,
    };
}

exports.search_symbol = (params: Record<string, unknown>) => wrap(searchSymbol, params);
exports.repo_map = (params: Record<string, unknown>) => wrap(repoMap, params);
exports.rebuild_repo_map = (params: Record<string, unknown>) => wrap(rebuildRepoMap, params);
exports.clear_repo_map = (params: Record<string, unknown>) => wrap(clearRepoMap, params);
