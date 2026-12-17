"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MemoryStateStore = exports.ObjectStateStore = void 0;
const core_js_1 = require("./core.js");
const COLLECTIONS = ["lessons", "events", "failures", "pending", "evalCases", "evalRuns", "meta"];
function recordsFor(state) {
    const meta = {
        settings: state.settings,
        knownTools: state.knownTools,
        taskCount: state.taskCount,
        lastReflectionTaskCount: state.lastReflectionTaskCount,
        lastEvalAt: state.lastEvalAt,
    };
    return new Map([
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
class ObjectStateStore {
    constructor() {
        this.snapshot = new Map();
    }
    open() {
        if (!this.database) {
            const directory = ToolPkg.getSpaceDataDir();
            if (!directory)
                throw new Error("Self-Improvement data directory is unavailable");
            this.database = Tools.Storage.objects.open({ path: `${directory}/self_improvement.sqlite` });
        }
        return this.database;
    }
    async listAll(database, collection) {
        const source = database.collection(collection);
        const rows = [];
        let after = null;
        for (;;) {
            const page = await source.list(after, 100);
            rows.push(...page.map((row) => ({ key: row.key, value: row.value })));
            if (page.length < 100)
                return rows;
            after = page[page.length - 1].key;
        }
    }
    async load() {
        const database = await this.open();
        const now = Date.now();
        const [lessons, events, failures, pending, evalCases, evalRuns, metaRows] = await Promise.all([
            this.listAll(database, "lessons"),
            this.listAll(database, "events"),
            this.listAll(database, "failures"),
            this.listAll(database, "pending"),
            this.listAll(database, "evalCases"),
            this.listAll(database, "evalRuns"),
            this.listAll(database, "meta"),
        ]);
        const fallback = (0, core_js_1.emptyState)(now);
        const meta = metaRows.find((row) => row.key === "state")?.value;
        const state = {
            settings: (0, core_js_1.normalizeSettings)(meta?.settings ?? fallback.settings),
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
            for (const [key, value] of records)
                this.snapshot.set(`${collection}\0${key}`, JSON.stringify(value));
        }
        if (!meta || !evalCases.length)
            await this.save(state);
        return state;
    }
    async save(state) {
        const database = await this.open();
        const next = new Map();
        const mutations = [];
        for (const [collection, records] of recordsFor(state)) {
            for (const [key, value] of records) {
                const encoded = JSON.stringify(value);
                const snapshotKey = `${collection}\0${key}`;
                next.set(snapshotKey, encoded);
                if (this.snapshot.get(snapshotKey) !== encoded) {
                    mutations.push({ op: "put", collection, key, value: value });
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
exports.ObjectStateStore = ObjectStateStore;
class MemoryStateStore {
    constructor(now = Date.now()) {
        this.state = (0, core_js_1.emptyState)(now);
    }
    async load() {
        return JSON.parse(JSON.stringify(this.state));
    }
    async save(state) {
        this.state = JSON.parse(JSON.stringify(state));
    }
}
exports.MemoryStateStore = MemoryStateStore;
