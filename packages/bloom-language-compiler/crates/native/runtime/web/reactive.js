// Bloom's web runtime without React (ADR 0004, prototype): fine-grained reactivity.
//
// A `@State` is a signal: reading it inside a computation subscribes that computation, and
// writing it re-runs only the computations that read it. The DOM backend wraps every place a
// view's body reads state (a text, an attribute, a branch) in its own computation, so a write
// updates those DOM nodes and nothing else: no virtual tree, no diff, no re-render of the view.
//
// Timing (ADR 0003's rule for every backend): a write schedules a flush in a microtask, so the
// writes of one handler apply together; the flush applies the DOM computations first (in the
// order they were created, a parent before its children), then the view's effects
// (`.onChange`, `.task`), all before the next frame.

let Listener = null;
let Owner = null;
let nextId = 0;
const queue = new Set();
const userQueue = [];
let scheduled = false;

function schedule(c) {
  if (c.disposed) return;
  if (c.user) {
    if (!c.queued) {
      c.queued = true;
      userQueue.push(c);
    }
  } else {
    queue.add(c);
  }
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(flush);
  }
}

function flush() {
  scheduled = false;
  while (queue.size > 0 || userQueue.length > 0) {
    while (queue.size > 0) {
      const batch = [...queue].sort((a, b) => a.id - b.id);
      queue.clear();
      for (const c of batch) if (!c.disposed) run(c);
    }
    if (userQueue.length > 0) {
      const batch = userQueue.splice(0).sort((a, b) => a.id - b.id);
      for (const c of batch) {
        c.queued = false;
        if (!c.disposed) run(c);
      }
    }
  }
}

function cleanup(c) {
  for (const s of c.sources) s.observers.delete(c);
  c.sources.clear();
  for (const child of c.owned) dispose(child);
  c.owned.length = 0;
  for (const f of c.cleanups.splice(0)) f();
}

function dispose(c) {
  c.disposed = true;
  cleanup(c);
}

function run(c) {
  cleanup(c);
  const prevListener = Listener;
  const prevOwner = Owner;
  Listener = c;
  Owner = c;
  try {
    c.fn();
  } finally {
    Listener = prevListener;
    Owner = prevOwner;
  }
}

function computation(fn, user) {
  const c = {
    id: nextId++,
    fn,
    user,
    queued: false,
    disposed: false,
    sources: new Set(),
    owned: [],
    cleanups: [],
  };
  if (Owner) Owner.owned.push(c);
  return c;
}

/** A `@State`: `[read, write]`. A write equal (`Object.is`) to the value is no change. */
export function signal(value) {
  const s = { value, observers: new Set() };
  const read = () => {
    if (Listener) {
      s.observers.add(Listener);
      Listener.sources.add(s);
    }
    return s.value;
  };
  const write = (next) => {
    if (Object.is(s.value, next)) return;
    s.value = next;
    for (const o of [...s.observers]) schedule(o);
  };
  return [read, write];
}

/** A DOM computation: runs now, and again in the flush after a signal it read changes. */
export function effect(fn) {
  run(computation(fn, false));
}

/** A view's effect (`.onChange`): runs in the flush, after the DOM computations. */
export function userEffect(fn) {
  const c = computation(fn, true);
  schedule(c);
}

/** Runs `fn` without subscribing the computation around it. */
export function untrack(fn) {
  const prev = Listener;
  Listener = null;
  try {
    return fn();
  } finally {
    Listener = prev;
  }
}

/** Runs `fn` when the computation (or root) around it is disposed or re-runs. */
export function onCleanup(fn) {
  if (Owner) Owner.cleanups.push(fn);
}

/** A root that owns what `fn` creates; `fn` gets its `dispose`. */
export function root(fn) {
  const c = computation(() => {}, false);
  const prevOwner = Owner;
  Owner = c;
  try {
    return fn(() => dispose(c));
  } finally {
    Owner = prevOwner;
  }
}

/**
 * `.onChange(of: value) { old, new in }`: `action` runs in the flush after `value()` changes
 * by `equal` (the type's `==`), with the old and the new value. Not on the first value.
 */
export function onChange(value, equal, action) {
  let old = untrack(value);
  userEffect(function watch() {
    const next = value();
    if (equal(old, next)) return;
    const was = old;
    old = next;
    untrack(() => action(was, next));
  });
}

/**
 * `.task { }`: the work starts once the view is drawn, with a signal that aborts when the
 * view goes away (`Task.signal`, as the TypeScript backend's `AbortController`).
 */
export function task(work) {
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  queueMicrotask(() => {
    if (!controller.signal.aborted) void work(controller.signal);
  });
}

/** `task { … }` in a handler: starts the work and goes on. */
export function spawn(work) {
  void work();
}
