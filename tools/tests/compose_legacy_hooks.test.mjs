import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/**
 * Regression tests for the legacy (unkeyed) Compose hook shim in
 * core/crates/plugin/sdk/src/toolpkg/compose/State.js.
 *
 * Old Operit 1 toolpkgs call hooks React-style, with no key:
 *   ctx.useEffect(setup, deps), ctx.useState(initial)
 * The current runtime only accepts keyed hooks:
 *   ctx.useEffect(key, setup, deps), ctx.useState(key, initial)
 * Without the shim the deps array lands in the setup slot and the first
 * render throws "setup is not a function" (Reactive.effect calls
 * setup()). The shim detects the legacy arity, derives a stable key
 * from the call's per-render occurrence (Reactive.legacyHookKey), and
 * normalises a missing cleanup return to a no-op.
 *
 * The test drives the real Reactive.js + State.js through
 * OperitComposeReactive.render, the same entry the Compose DSL session
 * uses, with a minimal runtime object.
 */

function loadCompose() {
  const context = { console };
  vm.createContext(context);
  for (const file of ['Reactive.js', 'State.js']) {
    const src = readFileSync(
      new URL(
        `../../core/crates/plugin/sdk/src/toolpkg/compose/${file}`,
        import.meta.url,
      ),
      'utf8',
    );
    vm.runInContext(src, context, { filename: file });
  }
  return context;
}

function makeCtx(context) {
  const runtime = {
    stateStore: {},
    memoStore: {},
    stateChangeListeners: [],
    stateChangeScheduled: false,
    stateDirty: false,
    pendingStateChangePromise: null,
  };
  const state = context.OperitComposeState.create(runtime);
  const ctx = Object.assign({}, state.api);
  runtime.ctx = ctx;
  context.OperitComposeReactive.attach(ctx, () => {});
  return { ctx, runtime };
}

test('legacy useEffect(setup, deps) runs once and survives re-renders', () => {
  const c = loadCompose();
  const { ctx } = makeCtx(c);
  let runs = 0;
  let cleanups = 0;
  const entry = () => {
    ctx.useEffect(() => {
      runs += 1;
      return () => {
        cleanups += 1;
      };
    }, []);
  };
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(runs, 1);
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(runs, 1);
  assert.equal(cleanups, 0);
});

test('legacy useEffect with no cleanup return does not throw', () => {
  const c = loadCompose();
  const { ctx } = makeCtx(c);
  let runs = 0;
  const entry = () => {
    ctx.useEffect(() => {
      runs += 1;
    }, []);
  };
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(runs, 1);
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(runs, 1);
});

test('legacy useEffect re-runs when its deps change', () => {
  const c = loadCompose();
  const { ctx } = makeCtx(c);
  let runs = 0;
  let cleanups = 0;
  let dep = 'a';
  const entry = () => {
    ctx.useEffect(() => {
      runs += 1;
      return () => {
        cleanups += 1;
      };
    }, [dep]);
  };
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(runs, 1);
  dep = 'b';
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(runs, 2);
  assert.equal(cleanups, 1);
});

test('two legacy effects with identical source get distinct keys', () => {
  const c = loadCompose();
  const { ctx } = makeCtx(c);
  let runs = 0;
  const setup = () => {
    runs += 1;
  };
  const entry = () => {
    ctx.useEffect(setup, []);
    ctx.useEffect(setup, []);
  };
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(runs, 2);
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(runs, 2);
});

test('legacy useState(initial) persists across renders', () => {
  const c = loadCompose();
  const { ctx } = makeCtx(c);
  let seen;
  let setter;
  const entry = () => {
    const pair = ctx.useState('hello');
    seen = pair[0];
    setter = pair[1];
  };
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(seen, 'hello');
  setter('world');
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(seen, 'world');
});

test('keyed one-argument useState read still works', () => {
  const c = loadCompose();
  const { ctx } = makeCtx(c);
  let seen;
  const entry = () => {
    ctx.useState('mykey', 'initial');
    seen = ctx.useState('mykey')[0];
  };
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(seen, 'initial');
});

test('keyed useEffect and useState are unaffected by the shim', () => {
  const c = loadCompose();
  const { ctx } = makeCtx(c);
  let runs = 0;
  let seen;
  const entry = () => {
    ctx.useEffect('k', () => {
      runs += 1;
      return () => {};
    }, []);
    const pair = ctx.useState('s', 42);
    seen = pair[0];
  };
  c.OperitComposeReactive.render(ctx, entry);
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(runs, 1);
  assert.equal(seen, 42);
});

test('legacy useMemo and useRef work with the shim', () => {
  const c = loadCompose();
  const { ctx } = makeCtx(c);
  let factories = 0;
  let memo;
  let ref;
  const entry = () => {
    memo = ctx.useMemo(() => {
      factories += 1;
      return { value: 7 };
    }, []);
    ref = ctx.useRef(3);
  };
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(memo.value, 7);
  assert.equal(ref.current, 3);
  c.OperitComposeReactive.render(ctx, entry);
  assert.equal(factories, 1);
  assert.equal(memo.value, 7);
});
