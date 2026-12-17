import {
  addEvent,
  applyRevision,
  applyTuning,
  capabilityTimeline,
  captureUserCorrection,
  checkViolation,
  cleanList,
  effectiveGateMode,
  errorSignature,
  exportState,
  hashText,
  importRules,
  isGateExempt,
  lessonFlags,
  lessonMetrics,
  makeLesson,
  matchedLessons,
  normalizeCheck,
  normalizeSettings,
  normalizeTriggers,
  proposeRefinements,
  recordFailure,
  rollbackLastTuning,
  rollbackLesson,
  scoreEvalCase,
  systemMetrics,
  upsertCandidate,
  type EvalCase,
  type EvalCaseResult,
  type Lesson,
  type LessonInput,
  type SelfImprovementState,
} from "./core.js";
import { ObjectStateStore, type StateStore } from "./store.js";

export type ModelCall = (functionType: string, system: string, user: string) => Promise<{ text: string; modelIdentity?: string }>;

async function hostModelCall(functionType: string, system: string, user: string): Promise<{ text: string; modelIdentity?: string }> {
  const result = await Tools.Chat.call({
    functionType,
    turns: [
      { kind: "SYSTEM", content: system },
      { kind: "USER", content: user },
    ],
    recordTokenUsage: true,
    enableThinking: false,
  }) as unknown as Record<string, unknown>;
  const text = typeof result.text === "string" ? result.text : "";
  if (!text.trim()) throw new Error(`${functionType} model returned no text`);
  const modelIdentity = typeof result.modelName === "string" ? result.modelName
    : typeof result.model === "string" ? result.model : "";
  return { text, modelIdentity };
}

let counter = 0;
export function nextId(prefix = "si"): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class SelfImprovementService {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: StateStore = new ObjectStateStore(),
    private readonly modelCall: ModelCall = hostModelCall,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private async withState<T>(work: (state: SelfImprovementState) => Promise<T> | T): Promise<T> {
    const run = async (): Promise<T> => {
      const state = await this.store.load();
      const result = await work(state);
      await this.store.save(state);
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async snapshot(windowDays = 30): Promise<Record<string, unknown>> {
    return this.withState((state) => {
      const now = this.now();
      return {
        settings: state.settings,
        metrics: systemMetrics(state, windowDays, now),
        metrics7: systemMetrics(state, 7, now),
        metrics30: systemMetrics(state, 30, now),
        metricsAll: systemMetrics(state, 0, now),
        lessons: state.lessons.map((lesson) => ({
          ...lesson,
          flags: lessonFlags(state, lesson, now),
          metrics: lessonMetrics(state, lesson, windowDays, now),
        })),
        events: state.events.slice(-200).reverse(),
        failures: state.failures,
        evalCases: state.evalCases,
        evalRuns: state.evalRuns.slice(-50).reverse(),
        timeline: capabilityTimeline(state).slice(-200).reverse(),
        knownTools: state.knownTools,
        taskCount: state.taskCount,
      };
    });
  }

  async saveSettings(input: unknown): Promise<SelfImprovementState["settings"]> {
    return this.withState((state) => {
      state.settings = normalizeSettings({ ...state.settings, ...(input as Record<string, unknown>) });
      return state.settings;
    });
  }

  async recordLesson(input: LessonInput): Promise<Lesson> {
    return this.withState((state) => upsertCandidate(state, input, this.now(), () => nextId("lesson")).lesson);
  }

  async listLessons(filter: { status?: string; scope?: string; query?: string; limit?: number } = {}): Promise<Lesson[]> {
    return this.withState((state) => {
      const query = (filter.query ?? "").toLowerCase();
      return state.lessons
        .filter((lesson) => !filter.status || lesson.status === filter.status)
        .filter((lesson) => !filter.scope || lesson.scope === filter.scope)
        .filter((lesson) => !query || `${lesson.title}\n${lesson.rule}\n${lesson.triggers.toolNames.join(" ")}`.toLowerCase().includes(query))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, Math.max(1, Math.min(500, filter.limit ?? 100)));
    });
  }

  async updateLesson(id: string, patch: Record<string, unknown>): Promise<Lesson> {
    return this.withState((state) => {
      const lesson = state.lessons.find((row) => row.id === id);
      if (!lesson) throw new Error(`Lesson not found: ${id}`);
      const now = this.now();
      const beforeStatus = lesson.status;
      if (typeof patch.title === "string" && patch.title.trim()) lesson.title = patch.title.trim();
      if (typeof patch.rule === "string" && patch.rule.trim()) lesson.rule = patch.rule.trim();
      if (patch.scope === "task" || patch.scope === "system") lesson.scope = patch.scope;
      if (patch.status === "candidate" || patch.status === "active" || patch.status === "verified" || patch.status === "retired") lesson.status = patch.status;
      if (typeof patch.enabled === "boolean") lesson.enabled = patch.enabled;
      if (patch.gateMode === "inherit" || patch.gateMode === "observe" || patch.gateMode === "block") lesson.gateMode = patch.gateMode;
      if (patch.triggers !== undefined) lesson.triggers = normalizeTriggers(patch.triggers);
      if (patch.check !== undefined) lesson.check = normalizeCheck(patch.check);
      if ((lesson.status === "active" || lesson.status === "verified") && !lesson.activatedAt) lesson.activatedAt = now;
      lesson.updatedAt = now;
      lesson.versions.push({
        version: lesson.versions.length + 1, at: now, title: lesson.title, rule: lesson.rule,
        triggers: lesson.triggers, check: lesson.check, gateMode: lesson.gateMode,
        reason: typeof patch.reason === "string" ? patch.reason : "Manual edit",
      });
      if (beforeStatus === "candidate" && (lesson.status === "active" || lesson.status === "verified")) {
        addEvent(state, { at: now, type: "promotion", lessonId: id, chatId: "", toolName: "", outcome: "manual", detail: "Candidate promoted by user or agent tool.", signature: lesson.dedupeKey }, nextId("event"));
      }
      if (lesson.status === "retired" && beforeStatus !== "retired") {
        addEvent(state, { at: now, type: "retirement", lessonId: id, chatId: "", toolName: "", outcome: "manual", detail: "Lesson retired.", signature: lesson.dedupeKey }, nextId("event"));
      }
      return lesson;
    });
  }

  async deleteLesson(id: string): Promise<boolean> {
    return this.withState((state) => {
      const before = state.lessons.length;
      state.lessons = state.lessons.filter((lesson) => lesson.id !== id);
      state.pending = state.pending.filter((row) => row.lessonId !== id);
      return state.lessons.length !== before;
    });
  }

  async promptInjection(taskText: string, chatId: string, availableTools: string[]): Promise<string> {
    return this.withState((state) => {
      if (!state.settings.enabled) return "";
      if (availableTools.length) state.knownTools = [...new Set(availableTools)].sort();
      const matches = matchedLessons(state, { taskText, availableTools });
      if (!matches.length) return "";
      const now = this.now();
      const lines = [
        "<reclusive_self_improvement>",
        "Active lessons matched this task. Apply them, then verify the result before claiming success. These are observed rules, not permission changes.",
      ];
      for (const { lesson, score } of matches) {
        lesson.gateHits += 1;
        lesson.lastGateAt = now;
        lesson.updatedAt = now;
        if (!state.pending.some((row) => row.kind === "prompt" && row.lessonId === lesson.id && row.chatId === chatId)) {
          state.pending.push({
            id: nextId("pending"), lessonId: lesson.id, chatId, toolName: "",
            kind: "prompt", createdAt: now, signature: lesson.check.failureSignature,
          });
        }
        addEvent(state, {
          at: now, type: "gate_hit", lessonId: lesson.id, chatId, toolName: "",
          outcome: "prompt_injected", detail: `Match score ${score.toFixed(2)}. Rule injected into prompt pipeline.`,
          signature: lesson.check.failureSignature,
        }, nextId("event"));
        lines.push(`- [${lesson.id}] ${lesson.title}: ${lesson.rule}`);
      }
      lines.push("</reclusive_self_improvement>");
      return lines.join("\n");
    });
  }

  async toolGate(toolName: string, parameters: Record<string, unknown>, chatId: string): Promise<{ action: "allow" | "block"; reason?: string }> {
    try {
      return await this.withState((state) => {
        if (!state.settings.enabled || isGateExempt(toolName)) return { action: "allow" as const };
        const parametersText = JSON.stringify(parameters);
        const matches = matchedLessons(state, { toolName, parametersText, taskText: parametersText });
        const now = this.now();
        let blockReason = "";
        for (const { lesson, score } of matches) {
          lesson.gateHits += 1;
          lesson.lastGateAt = now;
          const violation = checkViolation(lesson, toolName, parametersText);
          if (violation) {
            lesson.timesViolated += 1;
            lesson.lastViolatedAt = now;
            const mode = effectiveGateMode(state, lesson);
            addEvent(state, {
              at: now, type: mode === "block" ? "gate_block" : "violation", lessonId: lesson.id,
              chatId, toolName, outcome: mode, detail: `Planned call violates lesson: ${violation}. Match score ${score.toFixed(2)}.`,
              signature: lesson.check.failureSignature,
            }, nextId("event"));
            addEvent(state, {
              at: now, type: "violation", lessonId: lesson.id, chatId, toolName,
              outcome: mode, detail: violation, signature: lesson.check.failureSignature,
            }, nextId("event"));
            if (mode === "block" && !blockReason) {
              blockReason = `Self-Improvement lesson ${lesson.id} blocks this call: ${lesson.rule} Violation: ${violation}. Change the call or disable blocking in Self-Improvement settings.`;
            }
          } else {
            if (!state.pending.some((row) => row.kind === "tool" && row.lessonId === lesson.id && row.chatId === chatId && row.toolName === toolName)) {
              state.pending.push({
                id: nextId("pending"), lessonId: lesson.id, chatId, toolName,
                kind: "tool", createdAt: now, signature: lesson.check.failureSignature,
              });
            }
            addEvent(state, {
              at: now, type: "gate_hit", lessonId: lesson.id, chatId, toolName,
              outcome: "observe", detail: `Matched planned call, no structured violation. Match score ${score.toFixed(2)}.`,
              signature: lesson.check.failureSignature,
            }, nextId("event"));
          }
          lesson.updatedAt = now;
        }
        return blockReason ? { action: "block" as const, reason: blockReason } : { action: "allow" as const };
      });
    } catch {
      // Observe-first safety: a ledger failure must never deadlock tools.
      return { action: "allow" };
    }
  }

  async toolOutcome(toolName: string, success: boolean, errorMessage: string, chatId: string): Promise<void> {
    await this.withState((state) => {
      const now = this.now();
      const signature = success ? "" : errorSignature(toolName, errorMessage || "tool failed");
      const pending = state.pending.filter((row) => row.kind === "tool" && row.toolName === toolName && (!chatId || row.chatId === chatId));
      for (const row of pending) {
        const lesson = state.lessons.find((item) => item.id === row.lessonId);
        if (!lesson) continue;
        lesson.timesApplied += 1;
        lesson.lastAppliedAt = now;
        addEvent(state, {
          at: now, type: "applied", lessonId: lesson.id, chatId, toolName,
          outcome: success ? "success" : "failure", detail: "Matched lesson was applied to a completed tool call.",
          signature: lesson.check.failureSignature,
        }, nextId("event"));
        const repeatedTargetFailure = !success && lesson.check.failureSignature && signature === lesson.check.failureSignature;
        if (success) {
          lesson.timesAppliedVerified += 1;
          lesson.lastVerifiedAt = now;
          if (lesson.status === "active" && lesson.timesAppliedVerified >= 3) lesson.status = "verified";
          addEvent(state, {
            at: now, type: "verified", lessonId: lesson.id, chatId, toolName,
            outcome: "verified", detail: "Structured checks passed and the matched tool call completed without the target failure.",
            signature: lesson.check.failureSignature,
          }, nextId("event"));
        } else if (repeatedTargetFailure) {
          lesson.timesViolated += 1;
          lesson.lastViolatedAt = now;
          addEvent(state, {
            at: now, type: "violation", lessonId: lesson.id, chatId, toolName,
            outcome: "repeat_failure", detail: `Target failure repeated after gate hit: ${errorMessage.slice(0, 300)}`,
            signature,
          }, nextId("event"));
        }
        lesson.updatedAt = now;
      }
      state.pending = state.pending.filter((row) => !pending.includes(row));
      if (!success && state.settings.enabled && state.settings.captureToolFailures && !isGateExempt(toolName)) {
        // Loop guard interventions arrive as blocked tool results
        // carrying a LOOP_GUARD marker with exact counts. Capture
        // them as system analysis failure signatures so repeated
        // looping becomes a lesson candidate.
        const isLoopEvent = (errorMessage || "").includes("LOOP_GUARD");
        recordFailure(
          state,
          toolName,
          errorMessage || "tool failed",
          chatId,
          now,
          () => nextId("id"),
          isLoopEvent ? "system_analysis" : "tool_failure",
        );
      }
      proposeRefinements(state, now, () => nextId("id"));
      applyTuning(state, now, () => nextId("event"));
    });
  }

  async messagePersisted(input: {
    chatId: string;
    sender: string;
    content: string;
    provider?: string;
    modelName?: string;
  }): Promise<void> {
    let reflectionState: SelfImprovementState | undefined;
    await this.withState((state) => {
      if (!state.settings.enabled) return;
      const now = this.now();
      const sender = input.sender.toLowerCase();
      if (sender.includes("user")) {
        if (state.settings.captureUserCorrections) {
          captureUserCorrection(state, input.content, input.chatId, now, () => nextId("id"));
        }
        return;
      }
      if (!sender.includes("assistant") && !sender.includes("ai") && !sender.includes("model")) return;
      state.taskCount += 1;
      const providerError = /(?:http\s*)?(?:400|401|403|404|408|409|422|429|500|502|503|504)\b|provider error|insufficient tool messages|rate limit/i.test(input.content);
      if (providerError && state.settings.captureProviderErrors) {
        recordFailure(
          state,
          `provider:${input.provider || "unknown"}:${input.modelName || "unknown"}`,
          input.content.slice(0, 1000),
          input.chatId,
          now,
          () => nextId("id"),
          "provider_error",
        );
      }
      const pending = state.pending.filter((row) => row.kind === "prompt" && row.chatId === input.chatId);
      for (const row of pending) {
        const lesson = state.lessons.find((item) => item.id === row.lessonId);
        if (!lesson) continue;
        const violatedDuringTurn = state.events.some((event) =>
          event.lessonId === lesson.id && event.chatId === input.chatId && event.type === "violation" && event.at >= row.createdAt);
        lesson.timesApplied += 1;
        lesson.lastAppliedAt = now;
        addEvent(state, {
          at: now, type: "applied", lessonId: lesson.id, chatId: input.chatId, toolName: "",
          outcome: violatedDuringTurn ? "violated" : "completed",
          detail: "Prompt-injected lesson reached the end of the assistant turn.",
          signature: lesson.check.failureSignature,
        }, nextId("event"));
        if (!violatedDuringTurn && input.content.trim()) {
          lesson.timesAppliedVerified += 1;
          lesson.lastVerifiedAt = now;
          if (lesson.status === "active" && lesson.timesAppliedVerified >= 3) lesson.status = "verified";
          addEvent(state, {
            at: now, type: "verified", lessonId: lesson.id, chatId: input.chatId, toolName: "",
            outcome: "verified", detail: "Assistant turn completed with no recorded violation of the injected lesson.",
            signature: lesson.check.failureSignature,
          }, nextId("event"));
        }
        lesson.updatedAt = now;
      }
      state.pending = state.pending.filter((row) => !pending.includes(row));
      proposeRefinements(state, now, () => nextId("id"));
      applyTuning(state, now, () => nextId("event"));
      if (state.settings.reflectionEnabled &&
          state.taskCount - state.lastReflectionTaskCount >= state.settings.reflectionEveryTasks) {
        reflectionState = JSON.parse(JSON.stringify(state)) as SelfImprovementState;
      }
    });
    if (reflectionState) await this.runReflection(reflectionState, input);
  }

  private async runReflection(snapshot: SelfImprovementState, input: { chatId: string; content: string }): Promise<void> {
    const recentEvents = snapshot.events.slice(-40).map((event) => `${event.type} ${event.toolName} ${event.outcome}: ${event.detail}`).join("\n");
    const recentFailures = snapshot.failures.slice(-20).map((row) => `${row.toolName} count=${row.count} sample=${row.sample}`).join("\n");
    const prompt = [
      `Propose at most ${snapshot.settings.reflectionMaxCandidates} candidate lessons from this evidence.`,
      "Return strict JSON only: {\"lessons\":[{\"title\":\"...\",\"rule\":\"...\",\"scope\":\"task|system\",\"toolNames\":[],\"keywords\":[],\"evidence\":\"...\"}]}",
      "Rules must be concrete, checkable, and tied to evidence. Propose system scope only for the improvement process itself.",
      `Latest assistant outcome:\n${input.content.slice(0, 4000)}`,
      `Recent gate events:\n${recentEvents}`,
      `Recent failures:\n${recentFailures}`,
    ].join("\n\n");
    try {
      const result = await this.modelCall(
        snapshot.settings.reflectionFunctionType,
        "You are the Reclusive self-improvement reflection step. You propose candidate lessons only. You never change code, permissions, or safety settings.",
        prompt,
      );
      const parsed = JSON.parse(result.text.replace(/^```(?:json)?|```$/g, "").trim()) as { lessons?: unknown[] };
      const rows = Array.isArray(parsed.lessons) ? parsed.lessons.slice(0, snapshot.settings.reflectionMaxCandidates) : [];
      await this.withState((state) => {
        const now = this.now();
        state.lastReflectionTaskCount = state.taskCount;
        for (const raw of rows) {
          const row = raw as Record<string, unknown>;
          if (typeof row.rule !== "string" || !row.rule.trim()) continue;
          upsertCandidate(state, {
            title: row.title, rule: row.rule,
            scope: row.scope === "system" ? "system" : "task",
            source: "self_reflection", status: "candidate",
            triggers: { toolNames: cleanList(row.toolNames), keywords: cleanList(row.keywords) },
            evidenceSummary: typeof row.evidence === "string" ? row.evidence : "Reflection proposal.",
            chatId: input.chatId,
            dedupeKey: `reflection:${hashText(String(row.rule).toLowerCase())}`,
          }, now, () => nextId("id"));
        }
        addEvent(state, {
          at: now, type: "reflection", lessonId: "", chatId: input.chatId, toolName: "",
          outcome: String(rows.length), detail: `Reflection used Functional Config ${state.settings.reflectionFunctionType} and proposed candidate lessons only.`,
          signature: "",
        }, nextId("event"));
      });
    } catch (error) {
      await this.withState((state) => {
        state.lastReflectionTaskCount = state.taskCount;
        addEvent(state, {
          at: this.now(), type: "reflection", lessonId: "", chatId: input.chatId, toolName: "",
          outcome: "failed", detail: error instanceof Error ? error.message : String(error), signature: "",
        }, nextId("event"));
      });
    }
  }

  async runEval(): Promise<Record<string, unknown>> {
    const snapshot = await this.withState((state) => JSON.parse(JSON.stringify(state)) as SelfImprovementState);
    const cases = snapshot.evalCases.filter((row) => row.enabled);
    const results: EvalCaseResult[] = [];
    let modelIdentity = "";
    for (const evalCase of cases) {
      try {
        const result = await this.modelCall(
          snapshot.settings.evalFunctionType,
          "Answer the evaluation task directly. Do not call tools.",
          evalCase.prompt,
        );
        modelIdentity = result.modelIdentity || modelIdentity;
        results.push(scoreEvalCase(evalCase, result.text));
      } catch (error) {
        results.push({
          caseId: evalCase.id, title: evalCase.title, passed: false, score: 0,
          detail: error instanceof Error ? error.message : String(error), responsePreview: "",
        });
      }
    }
    const passed = results.filter((row) => row.passed).length;
    const run = {
      id: nextId("eval"), at: this.now(), functionType: snapshot.settings.evalFunctionType,
      modelIdentity: modelIdentity || `Functional Config ${snapshot.settings.evalFunctionType}`,
      configHash: hashText(JSON.stringify(snapshot.settings)),
      total: results.length, passed,
      passRate: results.length ? passed / results.length : 0,
      results,
    };
    await this.withState((state) => {
      state.evalRuns.push(run);
      state.lastEvalAt = run.at;
      addEvent(state, {
        at: run.at, type: "eval_run", lessonId: "", chatId: "", toolName: "",
        outcome: `${passed}/${results.length}`, detail: `Eval pass rate ${Math.round(run.passRate * 100)} percent with ${run.modelIdentity}.`,
        signature: run.configHash,
      }, nextId("event"));
      for (const result of results.filter((row) => !row.passed)) {
        upsertCandidate(state, {
          title: `Eval failure: ${result.title}`,
          rule: `Improve behavior for eval case ${result.title}. ${result.detail}`,
          source: "eval", status: "candidate", scope: "task",
          triggers: { keywords: result.title.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3) },
          evidenceSummary: `Eval run ${run.id} failed. ${result.detail} Response preview: ${result.responsePreview}`,
          dedupeKey: `eval:${result.caseId}`,
        }, run.at, () => nextId("id"));
      }
    });
    return run as unknown as Record<string, unknown>;
  }

  async maybeRunScheduledEval(): Promise<boolean> {
    const due = await this.withState((state) =>
      state.settings.enabled && state.settings.evalScheduleEnabled &&
      this.now() - state.lastEvalAt >= state.settings.evalIntervalHours * 3600000);
    if (!due) return false;
    await this.runEval();
    return true;
  }

  async addEvalCase(input: Record<string, unknown>): Promise<EvalCase> {
    return this.withState((state) => {
      const now = this.now();
      const row: EvalCase = {
        id: nextId("eval-case"),
        title: typeof input.title === "string" && input.title.trim() ? input.title.trim() : "Custom eval",
        prompt: typeof input.prompt === "string" ? input.prompt : "",
        expectedPatterns: cleanList(input.expectedPatterns),
        forbiddenPatterns: cleanList(input.forbiddenPatterns),
        enabled: input.enabled !== false,
        builtin: false, createdAt: now, updatedAt: now,
      };
      if (!row.prompt.trim()) throw new Error("Eval prompt is required");
      state.evalCases.push(row);
      return row;
    });
  }

  async deleteEvalCase(id: string): Promise<boolean> {
    return this.withState((state) => {
      const before = state.evalCases.length;
      state.evalCases = state.evalCases.filter((row) => row.id !== id || row.builtin);
      return state.evalCases.length !== before;
    });
  }

  async importText(text: string, sourceLabel: string): Promise<Lesson[]> {
    return this.withState((state) => importRules(state, text, sourceLabel, this.now(), () => nextId("id")));
  }

  async importJson(text: string): Promise<{ lessons: number; evalCases: number }> {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (parsed.format !== "operit3.self-improvement") throw new Error("Not an Operit 3 Self-Improvement export");
    return this.withState((state) => {
      let lessons = 0;
      let evalCases = 0;
      const now = this.now();
      for (const raw of Array.isArray(parsed.lessons) ? parsed.lessons : []) {
        const row = raw as Partial<Lesson>;
        if (!row.rule) continue;
        const result = upsertCandidate(state, {
          title: row.title, rule: row.rule, scope: row.scope, source: "imported",
          status: "candidate", triggers: row.triggers, check: row.check,
          evidenceSummary: "Imported from Self-Improvement export. Imported lessons start as candidates.",
          dedupeKey: row.dedupeKey || `import:${hashText(String(row.rule).toLowerCase())}`,
        }, now, () => nextId("id"));
        if (result.created) lessons += 1;
      }
      for (const raw of Array.isArray(parsed.evalCases) ? parsed.evalCases : []) {
        const row = raw as Partial<EvalCase>;
        if (!row.id || !row.prompt || state.evalCases.some((item) => item.id === row.id)) continue;
        state.evalCases.push({
          id: row.id, title: row.title || "Imported eval", prompt: row.prompt,
          expectedPatterns: cleanList(row.expectedPatterns), forbiddenPatterns: cleanList(row.forbiddenPatterns),
          enabled: row.enabled !== false, builtin: row.builtin === true,
          createdAt: row.createdAt || now, updatedAt: now,
        });
        evalCases += 1;
      }
      addEvent(state, { at: now, type: "import", lessonId: "", chatId: "", toolName: "", outcome: String(lessons), detail: "Imported Self-Improvement JSON export.", signature: "" }, nextId("event"));
      return { lessons, evalCases };
    });
  }

  async exportJson(): Promise<string> {
    return this.withState((state) => {
      const text = exportState(state, this.now());
      addEvent(state, { at: this.now(), type: "export", lessonId: "", chatId: "", toolName: "", outcome: "json", detail: "Exported lesson ledger, metrics events, failures, eval cases, eval runs, and timeline.", signature: "" }, nextId("event"));
      return text;
    });
  }

  async analyze(): Promise<Record<string, unknown>> {
    return this.withState((state) => {
      const now = this.now();
      const proposals = proposeRefinements(state, now, () => nextId("id"));
      const tuning = applyTuning(state, now, () => nextId("event"));
      return {
        proposals: proposals.map((row) => row.id),
        tuning,
        metrics: systemMetrics(state, 30, now),
      };
    });
  }

  async approveRevision(id: string): Promise<Lesson> {
    return this.withState((state) => applyRevision(state, id, this.now(), () => nextId("event"), false));
  }

  async rejectRevision(id: string): Promise<Lesson> {
    return this.updateLesson(id, { status: "retired", reason: "Refinement proposal rejected" });
  }

  async rollback(id: string, version: number): Promise<Lesson> {
    return this.withState((state) => rollbackLesson(state, id, version, this.now(), () => nextId("event")));
  }

  async rollbackTuning(): Promise<unknown> {
    return this.withState((state) => rollbackLastTuning(state, this.now(), () => nextId("event")) ?? null);
  }

  async createManual(input: LessonInput): Promise<Lesson> {
    return this.withState((state) => {
      const lesson = makeLesson({ ...input, source: input.source ?? "manual" }, this.now(), nextId("lesson"));
      state.lessons.push(lesson);
      return lesson;
    });
  }
}

export const service = new SelfImprovementService();
