// Bloom's development tools for a DOM page (`bloom dev web`): what a module compiled with
// `Options::devtools` imports (`@oxy.so/bloom-language/dom/dev`). Only the dev server serves it.
//
// - `$devAt` stamps a drawn element with where it is written (`data-bloom-src`) and the view that
//   draws it (`data-bloom-view`): the inspector's origin of every element.
// - `$devView` makes a view a hot-swappable one: its function is a stable wrapper whose body is
//   replaced when the module is evaluated again, and each call is an instance in a tree the
//   inspector reads.
// - `$devState` is a `@State` the swap keeps: the cell of an instance, found again by the path of
//   the instance (`/App:0/Chat:0`) and the state's name and type.
//
// A swap builds the new body of every live instance of a changed view, puts its element in the
// old one's place and drops the old one; the state, the scroll and the focus are kept. A view
// whose body is not one element is rebuilt as part of the nearest view above that is (the whole
// page when none is), and what cannot be applied asks for a reload.

import {
  context,
  type Context,
  type Getter,
  onCleanup,
  root,
  untrack,
} from '@oxy.so/bloom-language/dom/reactive';
import { $state } from '@oxy.so/bloom-language/dom';
import { capture, reinstate } from './place.js';

type Cell = {
  pair: readonly [Getter<unknown>, (next: unknown) => void];
  key: string;
  owner: Instance;
};

interface Entry {
  readonly id: string;
  readonly name: string;
  origin: string;
  impl: (props: never) => unknown;
  readonly wrapper: (props?: never) => unknown;
  readonly instances: Set<Instance>;
}

export interface Instance {
  readonly entry: Entry;
  readonly props: unknown;
  readonly parent: Instance | null;
  readonly children: Set<Instance>;
  readonly path: string;
  /** The indices its children of each view name hold: the lowest free one names the next. */
  used: Map<string, Set<number>>;
  /** The index set this instance's own index is held in (its parent's, as it was built). */
  slot: { readonly set: Set<number>; readonly index: number } | null;
  readonly cells: Map<string, Cell>;
  readonly ctx: Context & { dev?: Instance };
  element: Element | null;
  dispose: (() => void) | null;
  alive: boolean;
}

const entries = new Map<string, Entry>();
const pending = new Set<Entry>();
const cellsByPath = new Map<string, Cell>();
const rootUsed = new Map<string, Set<number>>();
const roots = new Set<Instance>();
const owners = new WeakMap<Element, Instance[]>();
/** True while a hot swap builds: a state is taken from the live instance it replaces. */
let swapping = false;

/** The lowest index of `name` no live sibling holds: stable as branches come and go. */
const take = (
  used: Map<string, Set<number>>,
  name: string,
): { set: Set<number>; index: number } => {
  let set = used.get(name);
  if (!set) {
    set = new Set();
    used.set(name, set);
  }
  let index = 0;
  while (set.has(index)) index += 1;
  set.add(index);
  return { set, index };
};

/** `Sources/Shell/WelcomeHome.bloom:14:7` as the view's file and name (a line moves; the name does not). */
const idOf = (origin: string, name: string): string => `${origin.replace(/:\d+:\d+$/, '')}#${name}`;

export function $devAt<T>(node: T, origin: string, view: string): T {
  if (node instanceof Element) {
    node.setAttribute('data-bloom-src', origin);
    node.setAttribute('data-bloom-view', view);
  }
  return node;
}

export function $devView<P>(
  name: string,
  origin: string,
  impl: (props: P) => unknown,
): (props?: P) => unknown {
  const id = idOf(origin, name);
  const known = entries.get(id);
  if (known) {
    known.impl = impl as Entry['impl'];
    known.origin = origin;
    pending.add(known);
    return known.wrapper as (props?: P) => unknown;
  }
  const entry: Entry = {
    id,
    name,
    origin,
    impl: impl as Entry['impl'],
    instances: new Set(),
    wrapper: (props: never = {} as never) => instantiate(entry, props),
  };
  Object.defineProperty(entry.wrapper, 'name', { value: name });
  Object.assign(entry.wrapper, impl);
  entries.set(id, entry);
  return entry.wrapper as (props?: P) => unknown;
}

export function $devState<T>(key: string, init: T): readonly [Getter<T>, (next: T) => void] {
  const instance = (context() as { dev?: Instance } | null)?.dev;
  if (!instance) return $state(key, init);
  const full = `${instance.path}#${key}`;
  const found = cellsByPath.get(full);
  if (found && swapping) {
    // The instance this one replaces: its state carries over (the same type, by the key).
    found.owner.cells.delete(key);
    found.owner = instance;
    instance.cells.set(key, found);
    return found.pair as readonly [Getter<T>, (next: T) => void];
  }
  // In a `VirtualList` row the cell is the row's (`row-state.ts`), as in a production build: the row drawn again finds it.
  const cell: Cell = { pair: $state(key, init) as Cell['pair'], key, owner: instance };
  instance.cells.set(key, cell);
  if (!found) cellsByPath.set(full, cell);
  return cell.pair as readonly [Getter<T>, (next: T) => void];
}

function instantiate(entry: Entry, props: unknown): unknown {
  const parentContext = context() as (Context & { dev?: Instance }) | null;
  const parent = parentContext?.dev ?? null;
  const slot = take(parent ? parent.used : rootUsed, entry.name);
  const instance: Instance = {
    entry,
    props,
    parent,
    children: new Set(),
    path: `${parent?.path ?? ''}/${entry.name}:${slot.index}`,
    used: new Map(),
    slot,
    cells: new Map(),
    ctx: undefined as never,
    element: null,
    dispose: null,
    alive: true,
  };
  (instance as { ctx: Instance['ctx'] }).ctx = { ...(parentContext ?? {}), dev: instance };
  entry.instances.add(instance);
  if (parent) parent.children.add(instance);
  else roots.add(instance);
  onCleanup(() => retire(instance));
  return build(instance, false);
}

/** Runs the view's body under its instance; `detached` for a swap, which no computation owns. */
function build(instance: Instance, detached: boolean): unknown {
  instance.used = new Map();
  let node: unknown;
  const dispose = root(
    (dispose) => {
      node = instance.entry.impl(instance.props as never);
      return dispose;
    },
    detached,
    instance.ctx,
  );
  instance.dispose = dispose;
  claim(instance, node);
  return node;
}

function claim(instance: Instance, node: unknown): void {
  instance.element = node instanceof Element ? node : null;
  if (instance.element) {
    const list = owners.get(instance.element) ?? [];
    list.push(instance);
    owners.set(instance.element, list);
  }
}

function retire(instance: Instance): void {
  if (!instance.alive) return;
  instance.alive = false;
  // A swapped body has its own detached root. Removing its parent's branch must still
  // abort its tasks, stop its effects and retire any children before the slot is reused.
  instance.dispose?.();
  instance.dispose = null;
  instance.slot?.set.delete(instance.slot.index);
  instance.entry.instances.delete(instance);
  instance.parent?.children.delete(instance);
  roots.delete(instance);
  for (const [key, cell] of instance.cells) {
    const full = `${instance.path}#${key}`;
    if (cell.owner === instance && cellsByPath.get(full) === cell) cellsByPath.delete(full);
  }
  instance.cells.clear();
}

// ---- the swap ----------------------------------------------------------------------------------

/** Builds the instance again in place: `false` when its body is not one element in the page. */
function rebuild(instance: Instance): boolean {
  const old = instance.element;
  if (!old?.parentNode || !instance.alive) return false;
  const kept = capture(old, false);
  const previous = instance.dispose;
  const cells = new Map(instance.cells);
  instance.cells.clear();
  let node: unknown;
  try {
    node = build(instance, true);
  } catch (error) {
    instance.dispose?.();
    for (const [key, cell] of cells) {
      cell.owner = instance;
      instance.cells.set(key, cell);
    }
    instance.dispose = previous;
    instance.element = old;
    throw error;
  }
  if (!(node instanceof Element)) {
    instance.dispose?.();
    for (const [key, cell] of cells) {
      cell.owner = instance;
      instance.cells.set(key, cell);
    }
    instance.dispose = previous;
    instance.element = old;
    return false;
  }
  old.replaceWith(node);
  // The views that share this element (a view whose body is another view) now share the new one.
  const sharing = owners.get(old) ?? [];
  for (const other of sharing)
    if (other !== instance && other.element === old) other.element = node;
  owners.set(node, [
    ...(owners.get(node) ?? []),
    ...sharing.filter((o) => o !== instance && o.alive),
  ]);
  owners.delete(old);
  previous?.();
  // A removed @State (or one whose type changed) must not come back on a later edit.
  for (const [key, cell] of cells) {
    const full = `${instance.path}#${key}`;
    if (!instance.cells.has(key) && cellsByPath.get(full) === cell) cellsByPath.delete(full);
  }
  reinstate(node, kept);
  return true;
}

const ancestors = (instance: Instance): Instance[] => {
  const list: Instance[] = [];
  for (let at = instance.parent; at; at = at.parent) list.push(at);
  return list;
};

export type Applied = { ok: true; rebuilt: number } | { ok: false; reason: string };

/**
 * The views whose modules were evaluated again since the last call: each live instance is built
 * again, outermost first. An instance that cannot be swapped in place is rebuilt as part of the
 * nearest one above it that can; when none is, the page has to reload.
 */
export function applyUpdate(views?: readonly string[]): Applied {
  // Re-evaluating a module re-registers all its wrappers. For a view-only edit, siblings
  // and parents declared beside the changed view keep their existing effects and DOM.
  const updated = [...pending].filter((entry) => !views || views.includes(entry.name));
  pending.clear();
  let todo = new Set<Instance>();
  for (const entry of updated) for (const instance of entry.instances) todo.add(instance);
  let rebuilt = 0;
  swapping = true;
  try {
    for (;;) {
      // A rebuilt ancestor builds its descendants again: they are not rebuilt on their own.
      const outer = [...todo].filter((i) => i.alive && !ancestors(i).some((a) => todo.has(a)));
      if (outer.length === 0) break;
      const failed = new Set<Instance>();
      for (const instance of outer) {
        if (!instance.alive) continue;
        if (rebuild(instance)) rebuilt += 1;
        else failed.add(instance);
      }
      todo = new Set();
      for (const instance of failed) {
        if (!instance.parent)
          return { ok: false, reason: `${instance.entry.name} is not one element` };
        todo.add(instance.parent);
      }
    }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  } finally {
    swapping = false;
  }
  return { ok: true, rebuilt };
}

// ---- what the inspector reads ------------------------------------------------------------------

export interface Inspected {
  name: string;
  origin: string;
  path: string;
  element: Element | null;
  children: Inspected[];
  state: [string, unknown][];
  props: [string, unknown][];
  environment: [string, unknown][];
}

// A prop can be a builder (`get main() { return Screen(...) }`). Reading it outside its owner
// would mount an extra root, with real effects and tasks, every time the inspector opens.
// Only state cells are known signal reads. Leave other accessors and reactive values deferred.
const preview = (value: unknown): unknown =>
  typeof value === 'function' && (value as { $r?: true }).$r ? '(reactive)' : value;

export function inspectProperty(object: object, name: string): unknown {
  const field = Object.getOwnPropertyDescriptor(object, name);
  return field?.get ? '(getter)' : preview(field?.value);
}

export function inspect(instance: Instance): Inspected {
  const state: [string, unknown][] = [];
  for (const [key, cell] of instance.cells)
    state.push([key.split(':')[0] ?? key, untrack(cell.pair[0])]);
  const props: [string, unknown][] = [];
  const raw = (instance.props ?? {}) as Record<string, unknown>;
  for (const name of Object.keys(raw)) props.push([name, inspectProperty(raw, name)]);
  const environment: [string, unknown][] = [];
  const env = instance.ctx.env;
  if (env) for (const [name, value] of env) environment.push([name, preview(value)]);
  return {
    name: instance.entry.name,
    origin: instance.entry.origin,
    path: instance.path,
    element: instance.element,
    children: [...instance.children].map(inspect),
    state,
    props,
    environment,
  };
}

/** The page's view tree: each root instance and what it drew. */
export const viewTree = (): Inspected[] => [...roots].map(inspect);

/** The views that drew `element` (the innermost first), or the nearest above it that drew one. */
export function viewsOf(element: Element | null): Instance[] {
  for (let at = element; at; at = at.parentElement) {
    const list = owners.get(at);
    if (list) {
      const alive = list.filter((i) => i.alive && i.element === at);
      if (alive.length) return alive;
    }
  }
  return [];
}

export const instanceOf = (element: Element | null): Inspected | null => {
  const [first] = viewsOf(element);
  return first ? inspect(first) : null;
};

(globalThis as { __bloomDev?: unknown }).__bloomDev = {
  applyUpdate,
  viewTree,
  instanceOf,
  viewsOf,
};
