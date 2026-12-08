// Bloom's DOM runtime (ADR 0004): what a view's body is made of. A node is a DOM element built
// once; a region is a place in its parent whose children a computation builds again (a branch,
// a list); a child is either, a text, or a list of children.

import {
  $signal,
  $v,
  type Context,
  context,
  effect,
  type Getter,
  isGetter,
  onCleanup,
  root,
  untrack,
  type Value,
} from './reactive';
import { releasePrepaint } from './theme-prepaint';

/** A region: children between two markers, built again by its computation. */
export interface Region {
  readonly $region: (parent: globalThis.Node, before: globalThis.Node | null) => void;
}

/** What a view's body draws: an element, a region, a text, or a list of them. */
export type Node =
  | globalThis.Node
  | Region
  | string
  | number
  | false
  | null
  | undefined
  | readonly Node[];

/** A child slot: a node, a getter of one, or a list of children. */
export type Child = Value<Node> | readonly Child[];

export const doc = (): Document => globalThis.document;

/** An element with Bloom's classes. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
): HTMLElementTagNameMap[K] {
  const e = doc().createElement(tag);
  if (cls) e.className = cls;
  return e;
}

/** `value` now, or bound: `apply` runs again when a getter's reads change. */
export function bind<T>(value: Value<T>, apply: (v: T) => void): void {
  if (isGetter(value)) effect(() => apply(value()));
  else apply(value);
}

/** A class from a token (`p-` and `md` is `p-md`), swapped when a getter's value changes. */
export function bindClass(
  e: Element,
  prefix: string,
  value: Value<string | null | undefined>,
): void {
  let current: string | null = null;
  bind(value, (v) => {
    if (current) e.classList.remove(current);
    current = v == null ? null : `${prefix}${v}`;
    if (current) e.classList.add(current);
  });
}

/**
 * One class of a family (`bl-badge-` + a style), swapped as the value changes: its default is set now, so a
 * node's own chain replaces it rather than adding to it.
 */
export function variant(
  e: Element,
  prefix: string,
  initial: string,
): (v: Value<string | null | undefined>) => void {
  let current = `${prefix}${initial}`;
  e.classList.add(current);
  return (value) =>
    bind(value, (v) => {
      e.classList.remove(current);
      current = `${prefix}${v ?? initial}`;
      e.classList.add(current);
    });
}

function isRegion(child: unknown): child is Region {
  return typeof child === 'object' && child !== null && '$region' in child;
}

// A view that takes all the width it is offered (`.frame(width: .full)`, `.frame(maxWidth: .full)`: `bl-fill-w`) makes every stack around
// it as wide as it is offered too (`bl-wide`), as SwiftUI's and Compose's stacks are: a stack is as wide as its widest child, and that child
// takes all there is. A stack with a width of its own (`bl-w`) stops it. Without it the web's `.leading` stack hugs its children and a full
// child is only as wide as its siblings' text.
const STACKS = ['bl-v', 'bl-h', 'bl-z'];
const isWide = (n: globalThis.Node): boolean =>
  n instanceof HTMLElement &&
  (n.classList.contains('bl-fill-w') || n.classList.contains('bl-wide'));

/** Marks the stacks around a view that fills the width as wide, up to one with a width of its own. */
export function widen(parent: globalThis.Node | null): void {
  for (let p = parent; p instanceof HTMLElement; p = p.parentElement) {
    if (!STACKS.some((c) => p.classList.contains(c))) return;
    if (p.classList.contains('bl-w') || p.classList.contains('bl-wide')) return;
    p.classList.add('bl-wide');
  }
}

// The same for the height: a view that takes all the height it is offered (`.frame(height: .full)`, `.frame(maxHeight: .full)`, a paging list:
// `bl-fill-h`) makes every stack around it as tall as it is offered (`bl-tall`), up to one with a height of its own (`bl-own-h`). A screen whose
// content fills the height is then the height its host gives it (the window, a pane) and the scroller in it scrolls by itself (`nodes.css`).
const isTall = (n: globalThis.Node): boolean =>
  n instanceof HTMLElement &&
  (n.classList.contains('bl-fill-h') || n.classList.contains('bl-tall'));

/** Marks the stacks around a view that fills the height as tall, up to one with a height of its own. */
export function heighten(parent: globalThis.Node | null): void {
  for (let p = parent; p instanceof HTMLElement; p = p.parentElement) {
    if (!STACKS.some((c) => p.classList.contains(c))) return;
    if (p.classList.contains('bl-own-h') || p.classList.contains('bl-tall')) return;
    p.classList.add('bl-tall');
  }
}

/** Appends `child` to `parent` (before `before`). */
export function insert(
  parent: globalThis.Node,
  child: Child,
  before: globalThis.Node | null = null,
): void {
  if (child == null || child === false) return;
  if (isGetter(child as Value<Node>)) {
    const getter = child as Getter<Node>;
    dynamic(parent, before, () => getter());
    return;
  }
  if (Array.isArray(child)) {
    for (const c of child as readonly Child[]) insert(parent, c, before);
    return;
  }
  if (isRegion(child)) {
    child.$region(parent, before);
    return;
  }
  if (typeof child === 'object' && !(child instanceof globalThis.Node)) {
    const element = context()?.react?.element?.(child);
    if (element) {
      insert(
        parent,
        $react(element.component, () => element.props),
        before,
      );
      return;
    }
  }
  const node = child instanceof globalThis.Node ? child : doc().createTextNode(String(child));
  parent.insertBefore(node, before);
  if (isWide(node)) widen(parent);
  if (isTall(node)) heighten(parent);
}

/**
 * A spread of a list a view reads (`Text(..runs.map { … })`, a row's `..items`): the nodes the getter gives, built again when what it reads
 * changes. The compiler writes it where a static list is spread (`...list`): a getter cannot be.
 */
export function $nodes(list: Getter<Node>): Region {
  return { $region: (parent, before) => insert(parent, list, before) };
}

/** The nodes between two markers, removed. */
function clear(start: globalThis.Node, end: globalThis.Node): void {
  const parent = end.parentNode;
  if (!parent) return;
  let n = start.nextSibling;
  while (n && n !== end) {
    const next = n.nextSibling;
    parent.removeChild(n);
    n = next;
  }
}

/** A region `build` fills, again when its reads change (each build owns what it creates). */
function dynamic(parent: globalThis.Node, before: globalThis.Node | null, build: () => Node): void {
  const start = doc().createTextNode('');
  const end = doc().createTextNode('');
  parent.insertBefore(start, before);
  parent.insertBefore(end, before);
  const host = context()?.react;
  let portal: ReturnType<NonNullable<typeof host>['portal']> | undefined;
  if (host) onCleanup(() => portal?.remove());
  effect(() => {
    const children = build();
    const element = typeof children === 'object' ? host?.element?.(children) : undefined;
    if (element && host) {
      if (portal) portal.update(element.props);
      else {
        clear(start, end);
        const target = el('div', 'bl-react');
        end.parentNode?.insertBefore(target, end);
        portal = host.portal(target, element.component, element.props);
      }
      return;
    }
    portal?.remove();
    portal = undefined;
    clear(start, end);
    const at = end.parentNode;
    if (at) untrack(() => insert(at, children, end));
  });
}

/**
 * A branch (`if`, `switch`): `index` picks an arm, which is built, and built again only when
 * the index changes (not on every read the index makes). Each arm's computations are disposed
 * with it.
 */
export function $switch(index: number | (() => number), arms: readonly (() => Child)[]): Node {
  // An arm is a child: the compiler's `$r(() => …)` (a getter the runtime binds) is one, and `insert` draws it. A settled
  // branch is handed on as a child too (its parent inserts it).
  if (typeof index === 'number') return untrack(() => arms[index]?.() ?? null) as Node;
  return {
    $region(parent, before) {
      const start = doc().createTextNode('');
      const end = doc().createTextNode('');
      parent.insertBefore(start, before);
      parent.insertBefore(end, before);
      let current: number | undefined;
      let release: (() => void) | undefined;
      onCleanup(() => release?.());
      effect(() => {
        const next = index();
        if (next === current) return;
        current = next;
        release?.();
        clear(start, end);
        const target = end.parentNode;
        if (!target) return;
        // Dispose a departing arm in the same computation that changes the branch.
        // Its bound children may also be queued and can no longer read a narrowed value.
        release = root((dispose) => {
          insert(target, arms[next]?.() ?? null, end);
          return dispose;
        }, true);
      });
    },
  };
}

interface Row {
  /** The row's markers: everything between them is the row, whatever its regions draw. */
  readonly start: globalThis.Node;
  readonly end: globalThis.Node;
  readonly dispose: () => void;
  readonly setItem: (v: unknown) => void;
  readonly setIndex: (i: number) => void;
}

/** Moves a row's nodes (its markers and all between) before `before`. */
function moveRow(r: Row, parent: globalThis.Node, before: globalThis.Node): void {
  let n: globalThis.Node | null = r.start;
  while (n) {
    const next: globalThis.Node | null = n === r.end ? null : n.nextSibling;
    parent.insertBefore(n, before);
    n = next;
  }
}

function removeRow(r: Row): void {
  r.dispose();
  clear(r.start, r.end);
  r.start.parentNode?.removeChild(r.start);
  r.end.parentNode?.removeChild(r.end);
}

/**
 * `for x in xs { row }`: one row per item, kept by its key (the row's `.id()`, else the item):
 * a kept row stays (moved only when out of place) and reads its item's new value; a new one is
 * built; a gone one is disposed.
 */
export function $each<T>(
  list: () => readonly T[],
  row: (item: Getter<T>, index: Getter<number>) => Node,
  key?: (item: Getter<T>, index: Getter<number>) => unknown,
): Node {
  return {
    $region(parent, before) {
      const start = doc().createTextNode('');
      const end = doc().createTextNode('');
      parent.insertBefore(start, before);
      parent.insertBefore(end, before);
      let rows = new Map<unknown, Row>();
      onCleanup(() => {
        for (const r of rows.values()) r.dispose();
      });
      effect(() => {
        const items = list();
        untrack(() => {
          const p = end.parentNode;
          if (!p) return;
          const next = new Map<unknown, Row>();
          const order: Row[] = [];
          items.forEach((item, i) => {
            const k = key ? key(constant(item), constant(i)) : item;
            let r = next.has(k) ? undefined : rows.get(k);
            if (r) {
              r.setItem(item);
              r.setIndex(i);
            } else {
              r = buildRow(row, item, i);
            }
            if (!next.has(k)) next.set(k, r);
            order.push(r);
          });
          for (const [k, r] of rows) if (next.get(k) !== r) removeRow(r);
          // Walk the rows in their new order; move only those out of place.
          let cursor: globalThis.Node | null = start.nextSibling;
          for (const r of order) {
            if (r.start === cursor) {
              cursor = r.end.nextSibling;
            } else {
              moveRow(r, p, cursor ?? end);
            }
          }
          rows = next;
        });
      });
    },
  };
}

function constant<T>(value: T): Getter<T> {
  const g = (() => value) as Getter<T>;
  (g as { $r?: true }).$r = true;
  return g;
}

function buildRow<T>(
  row: (item: Getter<T>, index: Getter<number>) => Node,
  item: T,
  i: number,
): Row {
  return root((dispose) => {
    const [getItem, setItem] = $signal(item);
    const [getIndex, setIndex] = $signal(i);
    const frag = doc().createDocumentFragment();
    const start = doc().createTextNode('');
    const end = doc().createTextNode('');
    frag.appendChild(start);
    frag.appendChild(end);
    insert(frag, row(getItem, getIndex), end);
    return { start, end, dispose, setItem: setItem as (v: unknown) => void, setIndex };
  }, true);
}

/**
 * Mounts a view into `parent`: `view(props)` is called once, its nodes appended. The returned
 * function removes them and disposes every computation the view made. `given` reaches every node
 * under it (the React host, for TS components).
 */
export function mount<P>(
  view: (props: P) => Node,
  parent: Element,
  props?: P,
  given?: Context,
): () => void {
  return root(
    (dispose) => {
      const start = doc().createTextNode('');
      const end = doc().createTextNode('');
      parent.appendChild(start);
      parent.appendChild(end);
      insert(
        parent,
        untrack(() => view((props ?? {}) as P)),
        end,
      );
      // After the colour the app names for the page (`scopeTo`'s microtask, queued while the view was built).
      queueMicrotask(releasePrepaint);
      return () => {
        dispose();
        clear(start, end);
        start.remove();
        end.remove();
      };
    },
    true,
    given ?? null,
  );
}

/**
 * A TS React component in a DOM view: an element the React host that mounted the view draws it
 * into, through a portal (so the app's providers reach it). `props` is read again when what it
 * reads changes. Temporary, as the host is: a component written in Bloom draws on the DOM.
 */
export function $react(component: unknown, props: () => Record<string, unknown>): Node {
  const host = context()?.react;
  if (!host) {
    throw new Error(
      'A TS component in a DOM view needs the React host: mount the view with BloomDomHost.',
    );
  }
  const target = el('div', 'bl-react');
  let portal: ReturnType<typeof host.portal> | null = null;
  effect(() => {
    const next = props();
    untrack(() => {
      if (portal) portal.update(next);
      else portal = host.portal(target, component, next);
    });
  });
  onCleanup(() => portal?.remove());
  return target;
}

/** A Bloom view given to a TS component (a prop, its children): a React element holding its nodes. */
export function $slot(build: () => Node): unknown {
  const host = context()?.react;
  if (!host) throw new Error('A TS component in a DOM view needs the React host.');
  const made = context();
  return host.slot(() => ({ build, context: made }));
}

/**
 * A Bloom view that may be nothing (`View?`) given to a TS component: `null`, which React draws as
 * nothing, or a slot holding its node. Read in the component's props, so a change gives it again.
 */
export function $optionalSlot(value: () => Node | null | undefined): unknown {
  const node = value();
  return node == null ? null : $slot(() => node);
}

/**
 * A view with TS hooks (`View.$hooks`), drawn by another view: React runs hooks, so it is drawn
 * through the React host, as the React component that mounts it (`BloomDomHost`), its props
 * read again when what they read changes. Only inside a React app: the compiler rejects a TS hook
 * on a page without React (B0961).
 */
export function $hooked<P extends object>(
  view: ((props: P) => Node) & { $hooks?: unknown },
  props: P,
): Node {
  const host = context()?.react;
  if (!host) {
    throw new Error(
      `${view.name || 'A view'} runs TS hooks, which need React: mount the view that draws it with BloomDomHost.`,
    );
  }
  return $react(host.view(view), () => ({ ...props }) as Record<string, unknown>);
}

export { $v };

/** A view another module exports, as a module compiled inside a React app exports it. */
type ExportedView<P> = ((props: P) => unknown) & {
  readonly $dom?: (props: P) => Node;
  readonly displayName?: string;
};

/**
 * Another module's view, called by a view (ADR 0004's migration, `react_exports`): inside a React
 * app a module exports each view as a React component that mounts it, its DOM function beside it
 * (`$reactView`'s `$dom`). A view of a module built for React has none: drawing it from a DOM view
 * is an error naming it, never a silent fallback.
 */
export function $dom<P>(view: ExportedView<P>): (props: P) => Node {
  if (typeof view.$dom === 'function') {
    const dom = view.$dom as ((props: P) => Node) & { $hooks?: unknown };
    // Its TS hooks run in React: drawn through the host (`$hooked`).
    return dom.$hooks ? (props: P) => $hooked(dom as never, props as never) : dom;
  }
  const name = view.displayName ?? view.name ?? 'a view';
  throw new Error(
    `${name} is built for React, so a view built for the DOM cannot draw it: build its module for the DOM too (withBloomLanguage's \`dom\`).`,
  );
}
