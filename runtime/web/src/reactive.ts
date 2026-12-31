// Bloom's DOM runtime (ADR 0004): fine-grained reactivity, no React.
//
// A `@State` is a signal: reading it inside a computation subscribes that computation, and
// writing it re-runs only the computations that read it. The DOM renderer binds every place a
// view's body reads state (a text, an attribute, a branch's key) with its own computation, so a
// write updates those DOM nodes and nothing else: no virtual tree, no diff, no re-render.
//
// Timing, the same on every backend (ADR 0003): a write schedules one flush in a microtask, so
// the writes of one handler apply together. The flush runs the DOM computations first, in the
// order they were created (a parent's before its children's, a derived value before what reads
// it), then the view's effects (`.onChange`, `effect`), all before the next frame.

import { Observable } from './observable';

/** A getter the runtime binds: a signal's read, or a compiled `$r(() => …)`. */
export type Getter<T> = (() => T) & { readonly $r: true };
/** A value, or a getter of it (what a node's and a modifier's argument is). */
export type Value<T> = T | Getter<T>;

interface Computation {
  readonly id: number;
  fn: () => void;
  readonly user: boolean;
  queued: boolean;
  disposed: boolean;
  /** The signals it read in its last run, each once (a signal's observers say whether it is there). */
  sources: SignalState[];
  /** What it made in its last run and its cleanups: most computations (a text, an attribute) make none, so neither is allocated until used. */
  owned: Computation[] | null;
  cleanups: (() => void)[] | null;
  /** What the mount gave everything under it (the React host), inherited from the owner. */
  context: Context | null;
  /** Where an error this computation throws goes: the nearest `root(…, catcher)` around it (an `ErrorBoundary`). */
  catcher: Catcher | null;
}

/**
 * What takes the error a computation throws while it runs again (a branch, a binding, an effect): an `ErrorBoundary`'s. It may throw the
 * error on, which is what a boundary does while its content is still being built, so that the build itself fails.
 */
export type Catcher = (error: unknown) => void;

/** What a mount gives every node under it. */
export interface Context {
  /** The embedded view's active palette, also inherited by its detached controls. */
  readonly palette?: Getter<string>;
  /** Ask the app palette for the button variant this view actually displays. */
  readonly buttonPaint?: (style: string, tone: string) => void;
  /** The environment values set above (`$provide`, `environment.ts`), by name. */
  readonly env?: ReadonlyMap<string, Value<unknown>>;
}

interface SignalState {
  value: unknown;
  readonly observers: Set<Computation>;
}

let listener: Computation | null = null;
let owner: Computation | null = null;
let nextId = 0;
const queue = new Set<Computation>();
const userQueue: Computation[] = [];
let scheduled = false;

function schedule(c: Computation): void {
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

/** More runs than this in one flush is a computation that schedules itself again and again: the page would freeze. */
const FLUSH_LIMIT = 200_000;

function flush(): void {
  scheduled = false;
  let runs = 0;
  const stuck = (batch: Computation[]): never => {
    queue.clear();
    userQueue.length = 0;
    throw new Error(
      `A reactive computation keeps scheduling itself (${runs} runs in one flush): ${batch
        .slice(0, 3)
        .map((c) => String(c.fn).replace(/\s+/g, ' ').slice(0, 240))
        .join(' || ')}`,
    );
  };
  while (queue.size > 0 || userQueue.length > 0) {
    while (queue.size > 0) {
      const batch = [...queue].sort((a, b) => a.id - b.id);
      queue.clear();
      for (const c of batch) {
        if ((runs += 1) > FLUSH_LIMIT) stuck(batch);
        if (!c.disposed) run(c);
      }
    }
    if (userQueue.length > 0) {
      const batch = userQueue.splice(0).sort((a, b) => a.id - b.id);
      for (const c of batch) {
        if ((runs += 1) > FLUSH_LIMIT) stuck(batch);
        c.queued = false;
        if (!c.disposed) run(c);
      }
    }
  }
}

/** Subscribes the running computation to `s`. */
function track(s: SignalState): void {
  if (!listener || s.observers.has(listener)) return;
  s.observers.add(listener);
  listener.sources.push(s);
}

function cleanup(c: Computation): void {
  if (c.sources.length > 0) {
    for (const s of c.sources) s.observers.delete(c);
    c.sources = [];
  }
  const { owned, cleanups } = c;
  c.owned = null;
  c.cleanups = null;
  if (owned) for (const child of owned) dispose(child);
  if (cleanups) for (const f of cleanups) f();
}

function dispose(c: Computation): void {
  c.disposed = true;
  cleanup(c);
}

function run(c: Computation): void {
  cleanup(c);
  const prevListener = listener;
  const prevOwner = owner;
  listener = c;
  owner = c;
  let failure: { readonly error: unknown } | undefined;
  try {
    c.fn();
  } catch (error) {
    // With a boundary around, the error is its (told once the computation is out of the way); with none it is the page's.
    if (!c.catcher) throw error;
    failure = { error };
  } finally {
    listener = prevListener;
    owner = prevOwner;
  }
  if (failure) c.catcher?.(failure.error);
}

function computation(fn: () => void, user: boolean): Computation {
  const c: Computation = {
    id: nextId++,
    fn,
    user,
    queued: false,
    disposed: false,
    sources: [],
    owned: null,
    cleanups: null,
    context: owner?.context ?? null,
    catcher: owner?.catcher ?? null,
  };
  if (owner) {
    owner.owned ??= [];
    owner.owned.push(c);
  }
  return c;
}

/** The context the current computation was made under. */
export function context(): Context | null {
  return owner?.context ?? null;
}

/**
 * The computation running now, as a token: the same one each time it runs again. A view that keeps what it drew while the computation around it
 * draws it again with new values (`TabContent(of: value)`) knows itself by its place in it, as SwiftUI knows a view by its place in the body.
 */
export function currentOwner(): object | null {
  return owner;
}

/** The catcher the current computation was made under (an `ErrorBoundary`'s, or none). */
export function catcherAround(): Catcher | null {
  return owner?.catcher ?? null;
}

/** Marks `fn` as a getter the runtime binds (the compiler's `$r(() => …)`). */
export function $r<T>(fn: () => T): Getter<T> {
  (fn as { $r?: true }).$r = true;
  return fn as Getter<T>;
}

/** Whether `value` is a getter the runtime binds. */
export function isGetter<T>(value: Value<T>): value is Getter<T> {
  return typeof value === 'function' && (value as { $r?: true }).$r === true;
}

/**
 * A callback a node keeps (`.onEndReached`, `.onSubmit`, `.onDismissed`…): the compiler hands a handler that reads state as a getter of it
 * (`$r(() => props.onEnd)`), so the function called is the one the getter gives when it is called, never the getter itself (which would only
 * return the function). A plain function, or `none`, is kept as it is.
 */
export function callback<F extends (...args: never[]) => unknown>(
  fn: F | null | undefined,
): F | undefined {
  if (fn == null || !isGetter(fn)) return fn ?? undefined;
  const get = fn as unknown as () => F | null | undefined;
  return ((...args: Parameters<F>) => untrack(get)?.(...args)) as F;
}

/** `value` now: a getter's value (read in the computation around it), or the value itself. */
export function $v<T>(value: Value<T>): T {
  return isGetter(value) ? value() : value;
}

/** A `@State`: `[read, write]`. A write equal (`Object.is`) to the value is no change. */
export function $signal<T>(value: T): readonly [Getter<T>, (next: T) => void] {
  const s: SignalState = { value, observers: new Set() };
  const read = $r(() => {
    track(s);
    return s.value as T;
  });
  // Scheduling only queues (nothing runs until the flush), so the observers are walked as they are.
  const write = (next: T) => {
    if (Object.is(s.value, next)) return;
    s.value = next;
    for (const o of s.observers) schedule(o);
  };
  return [read, write];
}

/** A DOM computation: runs now, and again in the flush after a signal it read changes. */
export function effect(fn: () => void): void {
  const c = computation(fn, false);
  run(c);
  // One that read no signal and made nothing (a binding of a constant: `$r(() => props.title)` of a plain prop) never runs again and has
  // nothing to dispose: its owner does not keep it.
  const kept = owner?.owned;
  if (
    kept &&
    kept[kept.length - 1] === c &&
    c.sources.length === 0 &&
    c.owned === null &&
    c.cleanups === null
  )
    kept.pop();
}

/** A view's effect: runs in the flush, after the DOM computations, and again on its reads. */
export function userEffect(fn: () => void): void {
  schedule(computation(fn, true));
}

/** Runs `fn` without subscribing the computation around it. */
export function untrack<T>(fn: () => T): T {
  const prev = listener;
  listener = null;
  try {
    return fn();
  } finally {
    listener = prev;
  }
}

/** Runs `fn` when the computation (or root) around it is disposed or runs again. */
export function onCleanup(fn: () => void): void {
  if (!owner) return;
  owner.cleanups ??= [];
  owner.cleanups.push(fn);
}

/**
 * A root that owns what `fn` creates; `fn` gets its `dispose`. A `detached` root is not owned by
 * the computation around it (a list's row outlives the run of the list that built it); its
 * creator disposes it. A `catcher` takes the errors the computations under the root throw when
 * they run again (`ErrorBoundary`); without one they go to the catcher around the root.
 */
export function root<T>(
  fn: (dispose: () => void) => T,
  detached = false,
  given?: Context | null,
  catcher?: Catcher,
): T {
  const parent = owner;
  if (detached) owner = null;
  const c = computation(() => {}, false);
  // A detached root keeps the context and the catcher it was made in; a mount gives its own context.
  c.context = given ?? parent?.context ?? null;
  c.catcher = catcher ?? parent?.catcher ?? null;
  owner = parent;
  const prevOwner = owner;
  const prevListener = listener;
  owner = c;
  listener = null;
  try {
    return fn(() => dispose(c));
  } finally {
    owner = prevOwner;
    listener = prevListener;
  }
}

/** A derived value (a view's `let` that reads state): computed again when what it reads changes. */
export function $derive<T>(fn: () => T): Getter<T> {
  const [read, write] = $signal<T>(undefined as T);
  effect(() => write(fn()));
  return read;
}

/**
 * The name an `if let` binds (`x` of `if let x = v`, where `value` is `v`'s computation, the branch's test `value() != null`): `v` while it
 * holds a value, and the last value it held once it is none. The arm reads `x` through it, so what it draws follows `v` while it is drawn;
 * once `v` is none the arm is going, and whatever still runs in it (a cleanup, a task's cancellation, a closure called after) reads the
 * value it was drawn with, as Swift's bound `x`, never `undefined` through a name typed as present. `value` is any function of it: a
 * computation (`$t`) or the arm's own read (`() => holds ? subject : undefined`).
 */
export function $unwrapped<T>(value: () => T | null | undefined): Getter<T> {
  let held: T | undefined;
  return $r(() => {
    const now = value();
    if (now != null) held = now;
    return held as T;
  });
}

/**
 * What the standard library's `observe…` functions return (`QueryObservation<S>`, a struct of
 * closure fields: its TS object is `{ handle, state, dispose }`).
 */
export interface Observation<S> {
  /** What it shows now. */
  state(): S;
  /** Its end: it stops listening. */
  dispose(): void;
}

/**
 * A view's `@Query` (and its kin) on the DOM: `$observe((prev, onChange) => observeKeyedQuery(…,
 * onChange, prev))`, read as `x()`.
 *
 * - `make` runs now, in a computation: what it reads (a state, a prop) is tracked, and a change
 *   runs it again with the current observation as `prev`. One it returns in `prev`'s place is
 *   that one updated (`reusing:`); a new one replaces it, and the old one is disposed.
 * - `onChange`, the same for the observation's life, is what the observation calls when what it
 *   shows changes: each reader reads `state()` again.
 * - The view going away disposes the current observation; a read after it is `undefined`.
 *
 * Generic over the observation itself, so `prev` keeps its own type (the std's `QueryObservation`,
 * with its `handle`) for the `reusing:` it is given back to.
 */
export function $observe<O extends Observation<unknown>>(
  make: (prev: O | undefined, onChange: () => void) => O,
): Getter<ReturnType<O['state']>> {
  type S = ReturnType<O['state']>;
  const [version, setVersion] = $signal(0);
  let changes = 0;
  let current: O | undefined;
  let disposed = false;
  const onChange = () => {
    if (!disposed) setVersion(++changes);
  };
  effect(() => {
    const prev = current;
    current = make(prev, onChange);
    if (prev !== undefined && prev !== current) untrack(() => prev.dispose());
    // The observation is new or updated: its readers read it again.
    if (prev !== undefined) untrack(onChange);
  });
  onCleanup(() => {
    disposed = true;
    current?.dispose();
    current = undefined;
  });
  return $r(() => {
    version();
    return current === undefined ? (undefined as S) : untrack(() => current!.state() as S);
  });
}

/**
 * `.onChange(of: value) { old, new in }`: `action` runs in the flush after `value()` changes by
 * `equal` (the type's `==`), with the old and the new value. Not on the first value.
 */
export function $onChange<T>(
  value: () => T,
  equal: (a: T, b: T) => boolean,
  action: (old: T, next: T) => unknown,
): void {
  let old = untrack(value);
  userEffect(() => {
    const next = value();
    if (equal(old, next)) return;
    const was = old;
    old = next;
    untrack(() => void action(was, next));
  });
}

/**
 * `.task { }`, `.task(id: v) { }`: the work starts once the view is drawn, with a signal that
 * aborts when the view goes away, or when `id` changes (and the work starts again).
 */
export function $task(
  work: (signal: AbortSignal) => Promise<unknown>,
  id?: () => readonly unknown[],
): void {
  let controller: AbortController | null = null;
  const start = () => {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    queueMicrotask(() => {
      if (!current.signal.aborted) void work(current.signal);
    });
  };
  onCleanup(() => controller?.abort());
  if (!id) {
    start();
    return;
  }
  let last: readonly unknown[] | null = null;
  userEffect(() => {
    const next = id();
    if (last && last.length === next.length && last.every((v, i) => Object.is(v, next[i]))) return;
    last = next;
    untrack(start);
  });
}

/**
 * `effect { }`, `.onAppear`: after the view is drawn; again when what it reads changes (or,
 * with `deps`, when they change: `() => []` is once). What it returns is its cleanup.
 */
export function $effect(fn: () => (() => void) | undefined, deps?: () => readonly unknown[]): void {
  let stop: (() => void) | undefined;
  onCleanup(() => stop?.());
  if (!deps) {
    userEffect(() => {
      stop?.();
      stop = fn() ?? undefined;
    });
    return;
  }
  let last: readonly unknown[] | null = null;
  userEffect(() => {
    const next = deps();
    if (last && last.length === next.length && last.every((v, i) => Object.is(v, next[i]))) return;
    last = next;
    untrack(() => {
      stop?.();
      stop = fn() ?? undefined;
    });
  });
}

/**
 * `.onScreenFocus { }` and `.onScreenBlur { }`: `fn` runs each time the screen comes into focus and what it returns runs each time the screen
 * loses it (and when the screen goes). A screen is in focus while it is the one in front of its stack (the stack keeps the screens under it: one covered by a
 * push, or a tab's page while another tab is chosen, lost it, and is in focus again once it is in front), and while the page is visible: a hidden browser
 * tab is a screen that lost focus, and coming back to it brings the focus back. The stack says whether a screen is in front (`screenActive`, `navigator.ts`).
 * `.onScreenFocus(initial: false) { }` passes `initial` false: the first focus is skipped, and `fn` runs only each time the screen comes into focus again.
 */
export function $screenFocus(fn: () => (() => void) | undefined, initial = true): void {
  const given = screenActiveHere();
  $effect(
    () => watchFocus(given, fn, initial),
    () => [],
  );
}

/**
 * The focus of the screen the current view is drawn in (`.onScreenFocus`'s), watched until the returned end, for what a view builds that is no effect
 * of its own (a keyed query's `refetchOnScreenFocus`, `models.ts`): `fn` each time the screen comes into focus and what it returns each time it loses it
 * (and at the end). With `initial` false the first focus is skipped: `fn` runs only each time the screen is in front again (a pop back to it, its tab
 * chosen again, the page shown again), never at its first appearance, whose own load reads what it shows, nor while it is covered or the page hidden.
 * Called outside a view (or a stack), the screen is the page: in focus while it is visible.
 */
export function watchScreenFocus(
  fn: () => (() => void) | undefined | void,
  initial = true,
): () => void {
  return watchFocus(screenActiveHere(), fn, initial);
}

/** Whether the screen around the current computation is in front, as its stack gives it (`screenActive`); none outside a stack. */
function screenActiveHere(): Value<boolean | undefined> | undefined {
  return context()?.env?.get('screenActive') as Value<boolean | undefined> | undefined;
}

function watchFocus(
  given: Value<boolean | undefined> | undefined,
  fn: () => (() => void) | undefined | void,
  initial: boolean,
): () => void {
  const inFront = () => $v(given) !== false;
  let stop: (() => void) | undefined;
  let focused = false;
  let first = true;
  const enter = () => {
    if (focused) return;
    focused = true;
    const skip = first && !initial;
    first = false;
    if (!skip) stop = fn() ?? undefined;
  };
  const leave = () => {
    if (!focused) return;
    focused = false;
    const cleanup = stop;
    stop = undefined;
    cleanup?.();
  };
  const visible = () => globalThis.document?.visibilityState !== 'hidden';
  const change = () => (visible() && untrack(inFront) ? enter() : leave());
  globalThis.document?.addEventListener('visibilitychange', change);
  // The screen covered, or in front again: watched in a root of its own, which lives until the end.
  let unwatch: (() => void) | undefined;
  if (isGetter(given))
    unwatch = root((dispose) => {
      effect(() => {
        given();
        untrack(change);
      });
      return dispose;
    }, true);
  else change();
  return () => {
    globalThis.document?.removeEventListener('visibilitychange', change);
    unwatch?.();
    leave();
  };
}

let uniqueIds = 0;
/** `@State private var id = UniqueID()`: an id stable for the view's life. */
export function $uniqueId(): { readonly string: string } {
  uniqueIds += 1;
  return { string: `b${uniqueIds.toString(36)}` };
}

/**
 * An `@Observable` model a DOM view holds (`model`, a state, a prop or a constant), read through
 * the getter this returns: it subscribes to `fields` (bloomc emits the fields the view reads), so
 * a `$set` of one of them runs again what read it, and a new model (its state or prop changed) is
 * subscribed in its place. The subscription goes with the view.
 *
 * The model is held by its identity: a prop handed by a parent that observes the same model is the
 * parent's getter, which runs again on every write to the parent's fields. Read through, a write to
 * a field only the parent reads ran again what this view built from the model (oxy's sign-in: its
 * dialog observes every field of the flow, its steps' `switch flow.stage` was built again on each
 * key typed, the field with it, so the browser's focus left after the first character).
 */
export function $observed<M extends ObservedModel | null | undefined>(
  model: () => M,
  fields: readonly string[],
): Getter<M> & { readonly identity: Getter<M> } {
  const [version, setVersion] = $signal(0);
  // The model itself: a write of the same object is no change ($signal's `Object.is`).
  const [current, setCurrent] = $signal<M>(undefined as M);
  effect(() => setCurrent(model()));
  let writes = 0;
  effect(() => {
    const held = current();
    if (held == null) return;
    onCleanup(untrack(() => held.$subscribe(fields, () => setVersion(++writes))));
  });
  const read = $r(() => {
    version();
    return current();
  });
  // A stored constant follows a replacement of the whole model, without
  // subscribing to every mutable field that a sibling reads.
  return Object.assign(read, { identity: current });
}

/** Each model's fields read through `$get`, each a signal its `$set` writes (subscribed once, for the model's life). */
const observedFields = new WeakMap<Observable, Map<string, SignalState>>();

// `model.$get(field)`: the computation reading subscribes to that field, as to a signal (`account.phase` reading `session.isAuthResolved`).
Observable.$reader = (model, field) => {
  if (!listener) return;
  let fields = observedFields.get(model);
  if (!fields) {
    fields = new Map();
    observedFields.set(model, fields);
  }
  let s = fields.get(field);
  if (!s) {
    const state: SignalState = { value: undefined, observers: new Set() };
    model.$subscribe([field], () => {
      for (const o of state.observers) schedule(o);
    });
    fields.set(field, state);
    s = state;
  }
  track(s);
};

/** What `$observed` reads of a model: `Observable`'s subscription (`./observable`). */
interface ObservedModel {
  $subscribe(fields: readonly string[], listener: () => void): () => void;
}
