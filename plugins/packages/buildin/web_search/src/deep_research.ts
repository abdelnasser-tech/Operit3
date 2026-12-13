/**
 * Deep research, the Operit 1 deepsearching behaviour as one tool call.
 *
 * Operit 1 deepsearching ran a plan-mode manager: plan sub-questions,
 * execute search tasks, read sources, then write a report. The existing
 * deep_search tool only merges sub-queries the calling model already
 * wrote. This module does the whole loop inside the Web Search package,
 * on top of the same engines, keys, fallback chain and settings:
 *
 *   plan (model, caller supplied, or a fixed facet plan)
 *   -> search every planned query, dedupe and rank sources
 *   -> fetch the top sources for full page text
 *   -> optional follow-up rounds from the gaps in round one
 *   -> cited synthesis, or the raw evidence report when synthesis is
 *      off or the model call fails
 *
 * Limits, stated in every report: sources are whatever the configured
 * search engines return, page text is the readable text the visit
 * runtime extracts (paywalls and JS-only pages may return little),
 * ranking is appearance count plus position, not a quality judgement,
 * and a synthesis is only as good as the sources under it. Nothing is
 * invented when search or the model fails: the report says what failed
 * and hands back the evidence that was actually collected.
 */

import { parseDeepFunctionType, type DeepFunctionType, type Freshness } from "./config";
import {
  canonicalResultUrl,
  cleanHtml,
  hostOf,
  searchWeb,
  type SearchContext,
  type WebSearchResult,
} from "./search";

export interface DeepChatCaller {
  call(options: {
    functionType: string;
    recordTokenUsage?: boolean;
    enableThinking?: boolean;
    turns: { kind: string; content: string }[];
  }): Promise<{ text: string }>;
}

export interface DeepFileDeps {
  configDir: string;
  files: {
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

/** Every option, per call. Anything omitted falls back to Web Search settings. */
export interface DeepResearchOptions {
  query: string;
  /** Caller planned sub-queries. When given, model planning is skipped. */
  subQueries?: string[];
  provider?: string;
  freshness?: Freshness;
  includeDomains?: string[];
  excludeDomains?: string[];
  maxSubQueries?: number;
  resultsPerQuery?: number;
  maxSources?: number;
  fetchTopSources?: number;
  maxSourceChars?: number;
  rounds?: number;
  planWithModel?: boolean;
  synthesize?: boolean;
  functionType?: string;
  saveReport?: boolean;
}

export interface DeepSource {
  /** 1-based citation number, stable within one report. */
  index: number;
  title: string;
  url: string;
  host: string;
  snippet: string;
  date?: string;
  /** Queries this source answered, in run order. */
  queries: string[];
  /** Engines that returned it. */
  via: string[];
  /** Fetched page text, truncated to maxSourceChars. Empty when not fetched. */
  text: string;
  fetchError?: string;
}

export interface DeepResearchResult {
  success: boolean;
  query: string;
  /** Queries actually run, round by round. */
  plan: string[][];
  planSource: "caller" | "model" | "facets" | "none";
  sources: DeepSource[];
  synthesis: string;
  modelUsed: boolean;
  warnings: string[];
  savedReportPath?: string;
  report: string;
  limits: string;
}

export const DEEP_RESEARCH_LIMITS =
  "Limits: sources are what the configured search engines returned, not a census of the web. " +
  "Fetched text is the readable text extracted from each page, so paywalled or script-only pages may contribute little. " +
  "Ranking counts how many planned queries returned a source and how high it ranked, which is not a quality or truth judgement. " +
  "Check any claim that matters against its cited source.";

function clampInt(value: number | undefined, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

function dedupeQueries(queries: string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of queries) {
    const query = String(raw ?? "").trim().replace(/\s+/g, " ");
    if (!query) continue;
    const key = query.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(query);
    if (out.length >= max) break;
  }
  return out;
}

/** Fixed facet plan, used when model planning is off or fails. Plain, predictable, never silent. */
export function facetPlan(query: string, maxSubQueries: number): string[] {
  const base = query.trim();
  return dedupeQueries([
    base,
    `${base} evidence`,
    `${base} latest developments`,
    `${base} limitations criticism`,
    `${base} comparison alternatives`,
    `${base} official documentation`,
    `${base} statistics data`,
    `${base} expert analysis`,
    `${base} history background`,
    `${base} risks problems`,
    `${base} practical guidance`,
    `${base} frequently asked questions`,
  ], maxSubQueries + 1);
}

/** Pull a JSON string array out of a model reply, tolerating code fences and prose around it. */
export function parseQueryList(text: string, max: number): string[] {
  const raw = String(text ?? "");
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(raw.slice(start, end + 1)) as unknown;
      if (Array.isArray(parsed)) {
        const queries = dedupeQueries(parsed.filter((v): v is string => typeof v === "string"), max);
        if (queries.length > 0) return queries;
      }
    } catch {
      // Fall through to line parsing.
    }
  }
  return dedupeQueries(
    raw.split("\n").map((line) => line.replace(/^[\s\-*\d.)]+/, "").replace(/^"|"$/g, "").trim()),
    max,
  );
}

interface RankedSource extends DeepSource {
  appearances: number;
  bestPosition: number;
}

function mergeResults(
  into: Map<string, RankedSource>,
  query: string,
  via: string[],
  results: WebSearchResult[],
): void {
  results.forEach((result, position) => {
    const url = String(result.url ?? "").trim();
    if (!url.startsWith("http://") && !url.startsWith("https://")) return;
    const key = canonicalResultUrl(url);
    const existing = into.get(key);
    if (existing) {
      existing.appearances += 1;
      existing.bestPosition = Math.min(existing.bestPosition, position);
      if (!existing.queries.includes(query)) existing.queries.push(query);
      for (const engine of via) if (!existing.via.includes(engine)) existing.via.push(engine);
      if ((result.snippet ?? "").length > existing.snippet.length) existing.snippet = result.snippet;
      if (!existing.date && result.date) existing.date = result.date;
      return;
    }
    into.set(key, {
      index: 0,
      title: cleanHtml(result.title) || url,
      url,
      host: hostOf(url),
      snippet: cleanHtml(result.snippet),
      date: result.date,
      queries: [query],
      via: [...via],
      text: "",
      appearances: 1,
      bestPosition: position,
    });
  });
}

function rankSources(map: Map<string, RankedSource>, maxSources: number): RankedSource[] {
  const ranked = [...map.values()].sort((a, b) => {
    const scoreA = a.appearances * 10 - a.bestPosition;
    const scoreB = b.appearances * 10 - b.bestPosition;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.url.localeCompare(b.url);
  }).slice(0, maxSources);
  ranked.forEach((source, i) => { source.index = i + 1; });
  return ranked;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs} ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function fetchSources(
  ctx: SearchContext,
  sources: RankedSource[],
  fetchTopSources: number,
  maxSourceChars: number,
  warnings: string[],
): Promise<void> {
  const targets = sources.slice(0, fetchTopSources).filter((s) => !s.text && !s.fetchError);
  await Promise.all(targets.map(async (source) => {
    try {
      const visited = await withTimeout(ctx.runtime.visit(source.url), ctx.config.timeoutMs, `Fetch ${source.host}`);
      const text = cleanHtml(visited.content).replace(/\n{3,}/g, "\n\n").trim();
      if (!text) {
        source.fetchError = "page returned no readable text";
        return;
      }
      source.text = text.length > maxSourceChars ? `${text.slice(0, maxSourceChars)}\n[Truncated at ${maxSourceChars} characters.]` : text;
      if (!source.title || source.title === source.url) {
        const title = cleanHtml(visited.title);
        if (title) source.title = title;
      }
    } catch (error) {
      source.fetchError = error instanceof Error ? error.message : String(error);
    }
  }));
  const failed = targets.filter((s) => s.fetchError);
  if (failed.length > 0) {
    warnings.push(`Could not fetch full text for ${failed.length} of ${targets.length} top source(s): ${failed.map((s) => `[${s.index}] ${s.host} (${s.fetchError})`).join("; ")}. Their search snippets are still used.`);
  }
}

async function modelQueries(
  chat: DeepChatCaller,
  functionType: DeepFunctionType,
  system: string,
  user: string,
  max: number,
): Promise<string[]> {
  const reply = await chat.call({
    functionType,
    recordTokenUsage: true,
    enableThinking: false,
    turns: [
      { kind: "SYSTEM", content: system },
      { kind: "USER", content: user },
    ],
  });
  return parseQueryList(reply.text, max);
}

function evidenceBlock(sources: RankedSource[]): string {
  return sources.map((source) => {
    const lines = [`[${source.index}] ${source.title}`, `URL: ${source.url}`];
    if (source.date) lines.push(`Date: ${source.date}`);
    if (source.snippet) lines.push(`Snippet: ${source.snippet}`);
    if (source.text) lines.push(`Page text:\n${source.text}`);
    else if (source.fetchError) lines.push(`Page text unavailable: ${source.fetchError}`);
    return lines.join("\n");
  }).join("\n\n");
}

function renderReport(result: Omit<DeepResearchResult, "report">): string {
  const lines: string[] = [`# Deep research: ${result.query}`, ""];
  lines.push(`Plan (${result.planSource}):`);
  result.plan.forEach((round, i) => {
    lines.push(`Round ${i + 1}:`);
    for (const query of round) lines.push(`- ${query}`);
  });
  lines.push("");
  if (result.synthesis) {
    lines.push("## Synthesis", "", result.synthesis, "");
  } else if (result.sources.length > 0) {
    lines.push("## Evidence", "", "No synthesis was written. The collected sources follow, ranked, with snippets and fetched text where available.", "");
    for (const source of result.sources) {
      lines.push(`### [${source.index}] ${source.title}`, source.url);
      if (source.snippet) lines.push("", source.snippet);
      if (source.text) lines.push("", source.text);
      else if (source.fetchError) lines.push("", `Page text unavailable: ${source.fetchError}`);
      lines.push("");
    }
  }
  if (result.sources.length > 0) {
    lines.push("## Sources", "");
    for (const source of result.sources) {
      const fetched = source.text ? "full text fetched" : source.fetchError ? "snippet only" : "not fetched";
      lines.push(`[${source.index}] ${source.title} - ${source.url} (${source.host}, via ${source.via.join(", ") || "search"}, ${fetched})`);
    }
    lines.push("");
  }
  if (result.warnings.length > 0) {
    lines.push("## Warnings", "");
    for (const warning of result.warnings) lines.push(`- ${warning}`);
    lines.push("");
  }
  if (result.savedReportPath) lines.push(`Saved report: ${result.savedReportPath}`, "");
  lines.push(result.limits);
  return lines.join("\n");
}

function reportSlug(query: string): string {
  const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return slug || "deep-research";
}

export async function deepResearch(
  options: DeepResearchOptions,
  ctx: SearchContext,
  chat?: DeepChatCaller,
  fileDeps?: DeepFileDeps,
): Promise<DeepResearchResult> {
  const query = String(options.query ?? "").trim();
  const warnings: string[] = [];
  const finish = (partial: Omit<DeepResearchResult, "report" | "limits">): DeepResearchResult => {
    const withLimits = { ...partial, limits: DEEP_RESEARCH_LIMITS };
    return { ...withLimits, report: renderReport(withLimits) };
  };
  if (!query) {
    return finish({ success: false, query, plan: [], planSource: "none", sources: [], synthesis: "", modelUsed: false, warnings: ["Deep research needs a query."] });
  }
  if (!ctx.config.deepResearchEnabled) {
    return finish({
      success: false, query, plan: [], planSource: "none", sources: [], synthesis: "", modelUsed: false,
      warnings: ["Deep Research is turned off in Web Search settings. Turn it on, or use web_search for single queries."],
    });
  }

  const cfg = ctx.config;
  const maxSubQueries = clampInt(options.maxSubQueries, 1, Number.MAX_SAFE_INTEGER, cfg.deepMaxSubQueries);
  const resultsPerQuery = clampInt(options.resultsPerQuery, 1, Number.MAX_SAFE_INTEGER, cfg.deepResultsPerQuery);
  const maxSources = clampInt(options.maxSources, 1, Number.MAX_SAFE_INTEGER, cfg.deepMaxSources);
  const fetchTopSources = clampInt(options.fetchTopSources, 0, Number.MAX_SAFE_INTEGER, cfg.deepFetchTopSources);
  const maxSourceChars = clampInt(options.maxSourceChars, 1, Number.MAX_SAFE_INTEGER, cfg.deepMaxSourceChars);
  const rounds = clampInt(options.rounds, 1, Number.MAX_SAFE_INTEGER, cfg.deepRounds);
  const planWithModel = options.planWithModel ?? cfg.deepPlanWithModel;
  const synthesize = options.synthesize ?? cfg.deepSynthesize;
  const functionType = parseDeepFunctionType(options.functionType ?? cfg.deepFunctionType);
  const saveReport = options.saveReport ?? cfg.deepSaveReports;

  // Plan round one.
  let planSource: DeepResearchResult["planSource"] = "facets";
  let firstRound: string[];
  const callerQueries = dedupeQueries(options.subQueries ?? [], maxSubQueries);
  if (callerQueries.length > 0) {
    planSource = "caller";
    firstRound = dedupeQueries([query, ...callerQueries], maxSubQueries + 1);
  } else if (planWithModel && chat) {
    try {
      const planned = await modelQueries(
        chat, functionType,
        "You plan web research. Reply with only a JSON array of search query strings, no prose. " +
        "Cover the main angles, evidence, recency, and counterarguments. Queries must be self-contained search strings, not questions to the user.",
        `Research question: ${query}\nWrite at most ${maxSubQueries} sub-queries.`,
        maxSubQueries,
      );
      if (planned.length === 0) throw new Error("model returned no usable queries");
      planSource = "model";
      firstRound = dedupeQueries([query, ...planned], maxSubQueries + 1);
    } catch (error) {
      warnings.push(`Model planning failed (${error instanceof Error ? error.message : String(error)}). Used the fixed facet plan instead.`);
      firstRound = facetPlan(query, maxSubQueries);
    }
  } else {
    if (planWithModel && !chat) warnings.push("No chat model is available to this tool, so the fixed facet plan was used.");
    firstRound = facetPlan(query, maxSubQueries);
  }

  const plan: string[][] = [];
  const collected = new Map<string, RankedSource>();
  let sources: RankedSource[] = [];
  let roundQueries = firstRound;
  for (let round = 1; round <= rounds; round++) {
    plan.push(roundQueries);
    const outcomes = await Promise.all(roundQueries.map(async (roundQuery) => {
      try {
        return { roundQuery, outcome: await searchWeb({
          query: roundQuery,
          maxResults: resultsPerQuery,
          provider: options.provider,
          freshness: options.freshness,
          includeDomains: options.includeDomains,
          excludeDomains: options.excludeDomains,
          deep: true,
        }, ctx) };
      } catch (error) {
        return { roundQuery, outcome: { results: [], via: [], errors: { search: error instanceof Error ? error.message : String(error) }, cached: false } };
      }
    }));
    for (const { roundQuery, outcome } of outcomes) {
      mergeResults(collected, roundQuery, outcome.via, outcome.results);
      const errors = Object.entries(outcome.errors).filter(([, message]) => message !== "returned no results");
      if (outcome.results.length === 0 && errors.length > 0) {
        warnings.push(`Query "${roundQuery}" found nothing. ${errors.map(([engine, message]) => `${engine}: ${message}`).join("; ")}`);
      }
    }
    sources = rankSources(collected, maxSources);
    if (fetchTopSources > 0 && sources.length > 0) {
      await fetchSources(ctx, sources, fetchTopSources, maxSourceChars, warnings);
    }
    if (round === rounds || sources.length === 0) break;
    // Follow-up round: ask the model what is still missing. No model, no
    // invented follow-ups, the report says the extra rounds were skipped.
    if (!chat) {
      warnings.push(`Rounds 2 to ${rounds} were skipped: follow-up planning needs the chat model, which is not available to this tool.`);
      break;
    }
    try {
      const alreadyRun = new Set(plan.flat().map((q) => q.toLowerCase()));
      const followUps = (await modelQueries(
        chat, functionType,
        "You plan follow-up web research. Reply with only a JSON array of search query strings, no prose. " +
        "Target gaps, contradictions, and missing primary sources in the evidence. Do not repeat queries already run.",
        `Research question: ${query}\nQueries already run: ${plan.flat().join(" | ")}\nEvidence so far:\n${evidenceBlock(sources)}\nWrite at most ${maxSubQueries} follow-up queries, or an empty array if the evidence already covers the question.`,
        maxSubQueries,
      )).filter((q) => !alreadyRun.has(q.toLowerCase()));
      if (followUps.length === 0) {
        warnings.push(`Stopped after round ${round}: the planner found no follow-up queries worth running.`);
        break;
      }
      roundQueries = followUps;
    } catch (error) {
      warnings.push(`Follow-up planning failed (${error instanceof Error ? error.message : String(error)}). Stopped after round ${round}.`);
      break;
    }
  }

  // Synthesis.
  let synthesis = "";
  let modelUsed = planSource === "model";
  if (sources.length === 0) {
    warnings.push("No sources were found for any planned query. Try rephrasing, widening freshness, or adding a search API key in Web Search settings.");
  } else if (!synthesize) {
    warnings.push("Synthesis is off in the options, so this is the evidence report only.");
  } else if (!chat) {
    warnings.push("No chat model is available to this tool, so this is the evidence report only.");
  } else {
    try {
      const reply = await chat.call({
        functionType,
        recordTokenUsage: true,
        enableThinking: false,
        turns: [
          {
            kind: "SYSTEM",
            content:
              "You write a research synthesis from numbered web sources only. Every factual claim must cite its source as [n]. " +
              "Do not use knowledge outside the sources. Where sources disagree or coverage is thin, say so plainly. " +
              "Structure: short answer first, then the evidence, then open questions. No source list, it is appended separately.",
          },
          { kind: "USER", content: `Research question: ${query}\n\nSources:\n${evidenceBlock(sources)}` },
        ],
      });
      synthesis = reply.text.trim();
      if (!synthesis) throw new Error("model returned an empty synthesis");
      modelUsed = true;
      if (!/\[\d+\]/.test(synthesis)) {
        warnings.push("The synthesis came back without [n] citations. Treat its claims as unverified and check them against the source list.");
      }
    } catch (error) {
      synthesis = "";
      warnings.push(`Synthesis failed (${error instanceof Error ? error.message : String(error)}). The evidence report follows instead, nothing was invented.`);
    }
  }

  const publicSources: DeepSource[] = sources.map(({ appearances: _a, bestPosition: _b, ...rest }) => rest);
  const result = finish({
    success: sources.length > 0,
    query,
    plan,
    planSource,
    sources: publicSources,
    synthesis,
    modelUsed,
    warnings,
  });

  if (saveReport) {
    if (!fileDeps) {
      result.warnings.push("Report saving is on, but no file access was provided to this tool, so nothing was saved.");
      result.report = renderReport(result);
    } else {
      try {
        const stamp = new Date(ctx.runtime.now()).toISOString().replace(/[:.]/g, "-");
        const dir = `${fileDeps.configDir.replace(/\/+$/, "")}/deep_research_reports`;
        const path = `${dir}/${reportSlug(query)}-${stamp}.md`;
        await fileDeps.files.mkdir(dir, true);
        await fileDeps.files.write(path, result.report, true);
        result.savedReportPath = path;
        result.report = renderReport(result);
        // Rewrite once so the saved copy also names its own path.
        await fileDeps.files.write(path, result.report, true);
      } catch (error) {
        result.warnings.push(`Could not save the report (${error instanceof Error ? error.message : String(error)}). The report above is complete.`);
        result.report = renderReport(result);
      }
    }
  }
  return result;
}
