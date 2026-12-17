import type { Storage } from "../../../../types/v201/storage";
import {
  emptyState,
  normalizeSettings,
  type EvalCase,
  type EvalRun,
  type FailureRecord,
  type GateEvent,
  type Lesson,
  type PendingApplication,
  type SelfImprovementState,
} from "./core.js";

export interface StateStore {
  load(): Promise<SelfImprovementState>;
  save(state: SelfImprovementState): Promise<void>;
}

interface MetaRecord {
  settings: SelfImprovementState["settings"];
  knownTools: string[];
  taskCount: number;
  lastReflectionTaskCount: number;
  lastEvalAt: number;
}

const COLLECTIONS = ["lessons", "events", "failures", "pending", "evalCases", "evalRuns", "meta"] as const;
type CollectionName = typeof COLLECTIONS[number];

function recordsFor(state: SelfImprovementState): Map<CollectionName, Map<string, unknown>> {
  const meta: MetaRecord = {
    settings: state.settings,
    knownTools: state.knownTools,
    taskCount: state.taskCount,
    lastReflectionTaskCount: state.lastReflectionTaskCount,
    lastEvalAt: state.lastEvalAt,
  };
  return new Map<CollectionName, Map<string, unknown>>([
    ["lessons", new Map(state.lessons.map((row) => [row.id, row]))],
    ["events", new Map(state.events.map((row) => [row.id, row]))],
    ["failures", new Map(state.failures.map((row) => [row.signature, row]))],
    ["pending", new Map(state.pending.map((row) => [row.id, row]))],
    ["evalCases", new Map(state.evalCases.map((row) => [row.id, row]))],
    ["evalRuns", new Map(state.evalRuns.map((row) => [row.id, row]))],
    ["meta", new Map([["state", meta]])],
  ]);
}

/**
 * Structured object-database store. Lessons, events, failures, pending
 * applications, eval cases, and eval runs are separate collections, so no
 * single text entry can truncate the ledger.
 */
export class ObjectStateStore implements StateStore {
  private database: Promise<Storage.ObjectDatabase> | undefined;
  private snapshot = new Map<string, string>();

  private open(): Promise<Storage.ObjectDatabase> {
    if (!this.database) {
      const directory = ToolPkg.getSpaceDataDir();
      if (!directory) throw new Error("Self-Improvement data directory is unavailable");
      this.database = Tools.Storage.objects.open({ path: `${directory}/self_improvement.sqlite` });
    }
    return this.database;
  }

  private async listAll<T>(database: Storage.ObjectDatabase, collection: CollectionName): Promise<Array<{ key: string; value: T }>> {
    const source = database.collection<T>(collection);
    const rows: Array<{ key: string; value: T }> = [];
    let after: string | null = null;
    for (;;) {
      const page = await source.list(after, 100);
      rows.push(...page.map((row) => ({ key: row.key, value: row.value })));
      if (page.length < 100) return rows;
      after = page[page.length - 1].key;
    }
  }

  async load(): Promise<SelfImprovementState> {
    const database = await this.open();
    const now = Date.now();
    const [lessons, events, failures, pending, evalCases, evalRuns, metaRows] = await Promise.all([
      this.listAll<Lesson>(database, "lessons"),
      this.listAll<GateEvent>(database, "events"),
      this.listAll<FailureRecord>(database, "failures"),
      this.listAll<PendingApplication>(database, "pending"),
      this.listAll<EvalCase>(database, "evalCases"),
      this.listAll<EvalRun>(database, "evalRuns"),
      this.listAll<MetaRecord>(database, "meta"),
    ]);
    const fallback = emptyState(now);
    const meta = metaRows.find((row) => row.key === "state")?.value;
    const state: SelfImprovementState = {
      settings: normalizeSettings(meta?.settings ?? fallback.settings),
      lessons: lessons.map((row) => row.value).sort((a, b) => a.createdAt - b.createdAt),
      events: events.map((row) => row.value).sort((a, b) => a.at - b.at),
      failures: failures.map((row) => row.value),
      pending: pending.map((row) => row.value),
      evalCases: evalCases.length ? evalCases.map((row) => row.value) : fallback.evalCases,
      evalRuns: evalRuns.map((row) => row.value).sort((a, b) => a.at - b.at),
      knownTools: Array.isArray(meta?.knownTools) ? meta.knownTools : [],
      taskCount: Number(meta?.taskCount ?? 0) || 0,
      lastReflectionTaskCount: Number(meta?.lastReflectionTaskCount ?? 0) || 0,
      lastEvalAt: Number(meta?.lastEvalAt ?? 0) || 0,
    };
    this.snapshot = new Map();
    for (const [collection, records] of recordsFor(state)) {
      for (const [key, value] of records) this.snapshot.set(`${collection}\0${key}`, JSON.stringify(value));
    }
    if (!meta || !evalCases.length) await this.save(state);
    return state;
  }

  async save(state: SelfImprovementState): Promise<void> {
    const database = await this.open();
    const next = new Map<string, string>();
    const mutations: Storage.ObjectMutation[] = [];
    for (const [collection, records] of recordsFor(state)) {
      for (const [key, value] of records) {
        const encoded = JSON.stringify(value);
        const snapshotKey = `${collection}\0${key}`;
        next.set(snapshotKey, encoded);
        if (this.snapshot.get(snapshotKey) !== encoded) {
          mutations.push({ op: "put", collection, key, value: value as Storage.Value });
        }
      }
    }
    for (const snapshotKey of this.snapshot.keys()) {
      if (!next.has(snapshotKey)) {
        const [collection, key] = snapshotKey.split("\0");
        mutations.push({ op: "delete", collection, key });
      }
    }
    for (let i = 0; i < mutations.length; i += 100) {
      await database.commit(mutations.slice(i, i + 100));
    }
    this.snapshot = next;
  }
}

export class MemoryStateStore implements StateStore {
  private state: SelfImprovementState;
  constructor(now = Date.now()) {
    this.state = emptyState(now);
  }
  async load(): Promise<SelfImprovementState> {
    return JSON.parse(JSON.stringify(this.state)) as SelfImprovementState;
  }
  async save(state: SelfImprovementState): Promise<void> {
    this.state = JSON.parse(JSON.stringify(state)) as SelfImprovementState;
  }
}
