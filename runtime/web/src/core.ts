// Bloom's DOM runtime (ADR 0004): what a view's body is made of. A node is a DOM element built
// once; a region is a place in its parent whose children a computation builds again (a branch,
// a list); a child is either, a text, or a list of children.

import {
  $derive,
  $signal,
  $v,
  type Context,
  effect,
  type Getter,
  isGetter,
  onCleanup,
  root,
  untrack,
  type Value,
} from './reactive';
import type { BloomElement } from './nodes';
import { releasePrepaint } from './theme-prepaint';
import { installRenditionFallback } from './rendition-fallback';
import { installInputModality } from './input-modality';
import { childrenChanged } from './marks';
import { keepSame } from './kept-values';

/** A region: children between two markers, built again by its computation. */
export interface Region {
  readonly $region: (parent: globalThis.Node, before: globalThis.Node | null) => void;
  /**
   * A `for`'s rows as nodes, built from its list as it is now (a tracked read): what a control that reads its options from its children
   * (a picker's `Option`s written in a `for` over the screen's data) takes them from, as it never inserts them. `within` builds each row
   * (under an environment the region was given).
   */
  readonly $rows?: (within?: <T>(build: () => T) => T) => readonly Node[];
}

/** What a view's body draws: an element, a region, a text, or a list of them. */
export type Node =
  globalThis.Node | Region | string | number | false | null | undefined | readonly Node[];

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

/**
 * The element a modifier chain's node is (an SVG mark is one: its frame, colour and padding are its own); anything else (a view's nodes, a
 * region) wrapped in a column.
 */
export function element(node: Node): BloomElement {
  if (node instanceof HTMLElement || node instanceof SVGElement) return node as BloomElement;
  const e: BloomElement = el('div', 'bl-v');
  insert(e, node);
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
// child is only as wide as its siblings' text. A list is greedy too (SwiftUI's List): it is the width it is offered, never its rows' (a feed's skeleton
// is narrower than its posts), and so are the stacks around it.
const STACKS = ['bl-v', 'bl-h', 'bl-z'];
const isWide = (n: globalThis.Node): boolean =>
  n instanceof HTMLElement &&
  (n.classList.contains('bl-fill-w') ||
    n.classList.contains('bl-wide') ||
    n.classList.contains('bl-vlist'));

/** Marks the stacks around a view that fills the width as wide, up to one with a width of its own. */
export function widen(parent: globalThis.Node | null): void {
  for (let p = parent; p instanceof HTMLElement; p = p.parentElement) {
    // A button's label around it takes the button's free room (the kit's content span, `flexGrow: 1`); the button keeps its own size.
    if (p.classList.contains('bl-button-label')) {
      p.classList.add('bl-wide');
      return;
    }
    // A Group is its parent's layout (`display: contents`): it passes the width on, marked so the stack above it sees through it (`nodes.css`).
    if (p.classList.contains('bl-group-contents')) {
      p.classList.add('bl-wide');
      continue;
    }
    if (!STACKS.some((c) => p.classList.contains(c))) return;
    if (p.classList.contains('bl-w') || p.classList.contains('bl-wide')) return;
    p.classList.add('bl-wide');
  }
}

// The same for the height: a view that takes all the height it is offered (`.frame(height: .full)`, `.frame(maxHeight: .full)`:
// `bl-fill-h`) makes every stack around it as tall as it is offered (`bl-tall`), up to one with a height of its own (`bl-own-h`). A screen whose
// content fills the height is then the height its host gives it (the window, a pane) and the scroller in it scrolls by itself (`nodes.css`).
const isTall = (n: globalThis.Node): boolean =>
  n instanceof HTMLElement &&
  (n.classList.contains('bl-fill-h') || n.classList.contains('bl-tall'));

/** Marks the stacks around a view that fills the height as tall, up to one with a height of its own. */
export function heighten(parent: globalThis.Node | null): void {
  for (let p = parent; p instanceof HTMLElement; p = p.parentElement) {
    // A Group passes the height on as it does the width (`widen`).
    if (p.classList.contains('bl-group-contents')) {
      p.classList.add('bl-tall');
      continue;
    }
    if (!STACKS.some((c) => p.classList.contains(c))) return;
    if (p.classList.contains('bl-own-h') || p.classList.contains('bl-tall')) return;
    p.classList.add('bl-tall');
  }
}

/** A button's label that holds a view that grows is the button's row (`bl-wide`): the grown view takes the room its siblings leave. */
export function growInLabel(parent: globalThis.Node | null): void {
  if (parent instanceof HTMLElement && parent.classList.contains('bl-button-label'))
    parent.classList.add('bl-wide');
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
  const node = child instanceof globalThis.Node ? child : doc().createTextNode(String(child));
  parent.insertBefore(node, before);
  if (node.nodeType !== 1) return;
  if (isWide(node)) widen(parent);
  // A view that grows in a button's label (a search bar's placeholder: `Button { Icon(.search); Text("Search").grow() }`) makes the label the
  // button's row, as a view that fills the width does (`nodes.css`, `.bl-button-label.bl-wide`): it takes what the glyph leaves.
  else if ((node as Element).hasAttribute('data-grows')) growInLabel(parent);
  if (isTall(node)) heighten(parent);
  childrenChanged(parent);
  // Its own children are all there now, including those a modifier put in it directly (a padding's wrapper around a painted view).
  childrenChanged(node);
}

/**
 * A spread of a list a view reads (`Text(..runs.map { … })`, a row's `..items`): the nodes the getter gives, built again when what it reads
 * changes. The compiler writes it where a static list is spread (`...list`): a getter cannot be.
 */
export function $nodes(list: Getter<Node>): Region {
  return { $region: (parent, before) => insert(parent, list, before) };
}

/**
 * A container whose branches' elements appear and leave with a motion (a toolbar's items, `top-toolbar.ts`): `enter` plays on an element a change
 * of branch brings, `leave` on one it takes, which stays where it was, out of the branch, until `done`. Only a change plays: a first build is
 * drawn as it is, so a screen's toolbar does not play its items in as the screen comes.
 */
export interface Presence {
  enter(node: Element): void;
  leave(node: Element, done: () => void): void;
}
const presences = new WeakMap<globalThis.Node, Presence>();

/** The motion the branches drawn directly in `container` play as they change (see `Presence`). */
export function presence(container: globalThis.Node, motion: Presence): void {
  presences.set(container, motion);
}

/** The way an item of a list comes and goes (`.transition(.reveal)`, `transition.ts`), by its element: `$each` plays it on a change. */
const itemPresences = new WeakMap<globalThis.Node, Presence>();

/** The motion `node` plays as an item of a list when the list brings it in or takes it out (see `Presence`). */
export function itemPresence(node: Element, motion: Presence | null): void {
  if (motion) itemPresences.set(node, motion);
  else itemPresences.delete(node);
}

/** The empty texts that bound the regions (a branch, a list, a row): a region whose children follow another's end needs no start of its own. */
const markers = new WeakSet<globalThis.Node>();
function marker(): Text {
  const t = doc().createTextNode('');
  markers.add(t);
  return t;
}

/**
 * Where a region's children start, exclusive: the end of the region before it when that is what precedes it (it stays where it is for as long
 * as both live, and nothing else is ever put between them), else a start of its own. A feed's branches follow one another, so most share it.
 */
function startOf(
  parent: globalThis.Node,
  before: globalThis.Node | null,
): readonly [start: globalThis.Node, own: boolean] {
  const previous = before ? before.previousSibling : parent.lastChild;
  if (previous && markers.has(previous)) return [previous, false];
  const start = marker();
  parent.insertBefore(start, before);
  return [start, true];
}

/** The elements between two markers. */
function elementsBetween(start: globalThis.Node, end: globalThis.Node): Element[] {
  const out: Element[] = [];
  for (let n = start.nextSibling; n && n !== end; n = n.nextSibling)
    if (n.nodeType === 1) out.push(n as Element);
  return out;
}

/** The nodes between two markers, removed. */
function clear(start: globalThis.Node, end: globalThis.Node): void {
  const parent = end.parentNode;
  if (!parent) return;
  let n = start.nextSibling;
  let elements = false;
  while (n && n !== end) {
    const next = n.nextSibling;
    if (n.nodeType === 1) elements = true;
    parent.removeChild(n);
    n = next;
  }
  if (elements) childrenChanged(parent);
}

/** A region `build` fills, again when its reads change (each build owns what it creates). */
function dynamic(parent: globalThis.Node, before: globalThis.Node | null, build: () => Node): void {
  const [start] = startOf(parent, before);
  const end = marker();
  parent.insertBefore(end, before);
  effect(() => {
    const children = build();
    // The same node again (a view that keeps what it drew, `TabContent(of: value)`): it stays where it is, not taken out and put back, which would
    // lay all of it out again and lose the place the page was scrolled to.
    if (
      children instanceof globalThis.Node &&
      children.parentNode === end.parentNode &&
      start.nextSibling === children &&
      children.nextSibling === end
    )
      return;
    // Removing an active control may run a blur handler synchronously.
    // Its reads belong to the event, never to the slot being replaced.
    untrack(() => {
      clear(start, end);
      const at = end.parentNode;
      if (at) insert(at, children, end);
    });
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
      let [start, ownStart] = startOf(parent, before);
      const end = marker();
      parent.insertBefore(end, before);
      let current: number | undefined;
      let release: (() => void) | undefined;
      onCleanup(() => release?.());
      effect(() => {
        const next = index();
        if (next === current) return;
        // A change (not the first build) in a container with a motion: what the old arm drew leaves, what the new one draws enters.
        const motion =
          current !== undefined && end.parentNode ? presences.get(end.parentNode) : undefined;
        current = next;
        release?.();
        // What leaves stays before the branch: before a start of the branch's own, never inside the region before it.
        if (motion && !ownStart) {
          const own = marker();
          end.parentNode?.insertBefore(own, start.nextSibling);
          start = own;
          ownStart = true;
        }
        const leaving = motion ? elementsBetween(start, end) : [];
        clear(start, end);
        const target = end.parentNode;
        if (!target) return;
        // Dispose a departing arm in the same computation that changes the branch.
        // Its bound children may also be queued and can no longer read a narrowed value.
        release = root((dispose) => {
          insert(target, arms[next]?.() ?? null, end);
          return dispose;
        }, true);
        if (!motion) return;
        for (const node of elementsBetween(start, end)) motion.enter(node);
        // The departing elements (their arm is disposed: they are still pictures) stay where they were, before the branch, until they have left.
        for (const node of leaving) {
          target.insertBefore(node, start);
          motion.leave(node, () => node.remove());
        }
      });
    },
  };
}

/**
 * A function whose view is a branch (`func tabList(_ key: String) -> View { if let shown = name() { … } else { … } }`): the arm `index` picks,
 * which the computation around the call (the region a view draws the call in) builds again only when the index changes, as `$switch` does in a
 * body. What the tests read is read by the index's own computation, and the arm is built untracked, its views following what they draw through
 * their getters: a write the tests read that picks the same arm (a store of every person read, written by a read of anyone) leaves the arm
 * drawn as it is. The arm's node is the call's own, so a modifier on the call (`tabList(key).frame(width: .full)`) is on it, as it was.
 */
export function $choose(index: () => number, arms: readonly (() => Child)[]): Node {
  const at = $derive(index)();
  const drawn = untrack(() => arms[at]?.() ?? null);
  // An arm that is a region of its own (a function's view that reads state, `$r(() => summary(account))`) is read where the call is, as the
  // call drew it before: it is built again for what it reads.
  return (isGetter(drawn as Value<Node>) ? (drawn as Getter<Node>)() : drawn) as Node;
}

interface Row {
  /** The row's markers: everything between them is the row, whatever its regions draw. A row that is one element (a list's row in its box) is
   * that element, both its start and its end, with no marker. */
  readonly start: globalThis.Node;
  readonly end: globalThis.Node;
  readonly dispose: () => void;
  readonly setItem: (v: unknown) => void;
  readonly setIndex: (i: number) => void;
}

/** A parent that can move a child it already holds without taking it out of the document (`Node.moveBefore`, the DOM's state-preserving move). */
type MovingParent = globalThis.Node & {
  moveBefore?: (node: globalThis.Node, child: globalThis.Node | null) => void;
};

/** Whether `node` can be moved within the document where it is, keeping what it holds as it is. */
function movesInPlace(parent: globalThis.Node, node: globalThis.Node): boolean {
  return (
    typeof (parent as MovingParent).moveBefore === 'function' &&
    parent.isConnected &&
    node.isConnected
  );
}

/** The elements of a row that are scrolled (their own scroll position), with where they are. */
function scrolledIn(r: Row): [Element, number, number][] {
  const out: [Element, number, number][] = [];
  for (let n: globalThis.Node | null = r.start; n; n = n === r.end ? null : n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const walker = doc().createTreeWalker(n, 1);
    for (let e = walker.currentNode as Element | null; e; e = walker.nextNode() as Element | null)
      if (e.scrollTop !== 0 || e.scrollLeft !== 0) out.push([e, e.scrollTop, e.scrollLeft]);
  }
  return out;
}

/**
 * Moves a row's nodes (its markers and all between) before `before`. A row that is in the document moves where it is (`moveBefore`): it is never taken
 * out, so it keeps its scroll positions, its focus, its playing media and its style (a CSS entry, `@starting-style`, does not play again as if it had
 * just come). Where the DOM cannot move in place, a row is taken out and put back, and the positions its scrollers were at are put back with it.
 */
function moveRow(r: Row, parent: globalThis.Node, before: globalThis.Node): void {
  const inPlace = movesInPlace(parent, r.start);
  const places = inPlace || !r.start.isConnected ? [] : scrolledIn(r);
  let n: globalThis.Node | null = r.start;
  while (n) {
    const next: globalThis.Node | null = n === r.end ? null : n.nextSibling;
    if (inPlace) (parent as MovingParent).moveBefore!(n, before);
    else parent.insertBefore(n, before);
    n = next;
  }
  for (const [e, top, left] of places) {
    e.scrollTop = top;
    e.scrollLeft = left;
  }
}

/** The places in `sources` (each a row's place before, -1 for a new row) of a longest run that rises: the rows that can stay where they are. */
function staying(sources: readonly number[]): Set<number> {
  // Patience sorting: `tails[k]` is the place in `sources` of the smallest end of a rising run k + 1 long, `back[i]` the place before `i` in its run.
  const tails: number[] = [];
  const back = new Array<number>(sources.length).fill(-1);
  sources.forEach((value, i) => {
    if (value < 0) return;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (sources[tails[mid]!]! < value) low = mid + 1;
      else high = mid;
    }
    if (low > 0) back[i] = tails[low - 1]!;
    tails[low] = i;
  });
  const out = new Set<number>();
  for (let i = tails.length > 0 ? tails[tails.length - 1]! : -1; i >= 0; i = back[i]!) out.add(i);
  return out;
}

function removeRow(r: Row, renewed = false): void {
  // An item with a way out (`.transition`) stays where it was, a still picture out of the list, until it has left.
  const motion = r.start === r.end && !renewed ? itemPresences.get(r.start) : undefined;
  if (motion) {
    r.dispose();
    const node = r.start as Element;
    motion.leave(node, () => {
      const parent = node.parentNode;
      if (!parent) return;
      parent.removeChild(node);
      childrenChanged(parent);
    });
    return;
  }
  r.dispose();
  const parent = r.start.parentNode;
  if (r.start !== r.end) {
    clear(r.start, r.end);
    r.end.parentNode?.removeChild(r.end);
  }
  parent?.removeChild(r.start);
  if (r.start === r.end) childrenChanged(parent);
}

/**
 * `for x in xs { row }`: one row per item, kept by its key (the row's `.id()`, else the item, an
 * item equal to the one before counting as it: `keepSame`): a kept row stays and reads its item's
 * new value; a new one is built; a gone one is disposed.
 * A new order moves the fewest rows it can (all but a longest run already in order), each where
 * it is (`moveRow`): a row moved one place is one move, and nothing it holds is drawn again.
 */
export function $each<T>(
  list: () => readonly T[],
  row: (item: Getter<T>, index: Getter<number>) => Node,
  key?: (item: Getter<T>, index: Getter<number>) => unknown,
): Node {
  return {
    $rows: (within = (build) => build()) =>
      list().map((item, i) => within(() => untrack(() => row(constant(item), constant(i))))),
    $region(parent, before) {
      const [start] = startOf(parent, before);
      const end = marker();
      parent.insertBefore(end, before);
      let rows = new Map<unknown, Row>();
      onCleanup(() => {
        for (const r of rows.values()) r.dispose();
      });
      // Kept by the item itself: an item equal to the one before is that one (`keepSame`), so its row stays.
      let kept: readonly T[] = [];
      // Only a change plays an item's way in: the rows the list first draws are drawn as they are.
      let drawn = false;
      effect(() => {
        const items = key ? list() : (kept = keepSame(kept, list()));
        untrack(() => {
          const p = end.parentNode;
          if (!p) return;
          const next = new Map<unknown, Row>();
          const order: Row[] = [];
          const entering: Element[] = [];
          const stayed = new Set<Row>();
          items.forEach((item, i) => {
            const id = key ? key(constant(item), constant(i)) : item;
            // Only the first occurrence owns the key. Keep later rows under private keys so
            // the next pass retires their DOM and listeners, even for repeated primitives.
            const k = next.has(id) ? Symbol() : id;
            let r = rows.get(k);
            if (r) {
              r.setItem(item);
              r.setIndex(i);
              stayed.add(r);
            } else {
              r = buildRow(row, item, i);
              if (drawn && r.start === r.end) entering.push(r.start as Element);
            }
            next.set(k, r);
            order.push(r);
          });
          // A list none of whose items stayed (a page turned, another filter) is a new list: drawn as it is, its rows neither coming nor going.
          const renewed = rows.size > 0 && order.length > 0 && order.every((r) => !stayed.has(r));
          for (const [k, r] of rows) if (next.get(k) !== r) removeRow(r, renewed);
          // Where each row is now (a new one is in no place), then the rows that can stay: a longest run already in order. The others are put in place
          // in order, first to last (a row's elements are connected in the order of the list), each before the next row that stays.
          const at = new Map<globalThis.Node, number>();
          let place = 0;
          for (let n = start.nextSibling; n && n !== end; n = n.nextSibling) at.set(n, place++);
          const stay = staying(order.map((r) => at.get(r.start) ?? -1));
          const anchors = new Array<globalThis.Node>(order.length);
          let anchor: globalThis.Node = end;
          for (let i = order.length - 1; i >= 0; i--) {
            anchors[i] = anchor;
            if (stay.has(i)) anchor = order[i]!.start;
          }
          let moved = false;
          order.forEach((r, i) => {
            if (stay.has(i)) return;
            moveRow(r, p, anchors[i]!);
            moved = true;
          });
          rows = next;
          // The rows are put in place directly, not through `insert`: the stack they are in reads its marks again.
          if (moved) childrenChanged(p);
          if (!renewed) for (const node of entering) itemPresences.get(node)?.enter(node);
          drawn = true;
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
    const start = marker();
    const end = marker();
    frag.appendChild(start);
    frag.appendChild(end);
    insert(frag, row(getItem, getIndex), end);
    // A row that drew one element and no region of its own is that element: it needs no markers.
    const only = start.nextSibling;
    if (only && only.nextSibling === end && only.nodeType === 1) {
      frag.removeChild(start);
      frag.removeChild(end);
      return {
        start: only,
        end: only,
        dispose,
        setItem: setItem as (v: unknown) => void,
        setIndex,
      };
    }
    return { start, end, dispose, setItem: setItem as (v: unknown) => void, setIndex };
  }, true);
}

/**
 * Whether this page is a `Browser.openAuthSession` popup back at the address the page that opened it waits for
 * (`stdlib/Bloom/browser-window.ts`, the slot `__bloomAuthSession` on that page's window): it takes the address and closes
 * the popup, so the app is never drawn here and never finishes the sign-in itself. False for any other page, and for an
 * opener of another origin (reading it throws).
 */
function handedToAuthSessionOpener(): boolean {
  try {
    const page = globalThis as {
      opener?: Record<string, unknown> | null;
      location?: { href?: unknown };
    };
    const take = page.opener?.__bloomAuthSession;
    return typeof take === 'function' && take(page.location?.href) === true;
  } catch {
    return false;
  }
}

const mounted: (() => void)[] = [];
let mounting = 0;

/** Run after insertion, before mount returns. Outside a mount the view is already built. */
export function afterMount(run: () => void): void {
  if (mounting) mounted.push(run);
  else run();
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
  // An auth session's popup back at the address its opener waits for: the address is the opener's, and the window closes.
  if (handedToAuthSessionOpener()) return () => {};
  installRenditionFallback();
  installInputModality();
  // The page's boot guard said the app could not start (an error before anything was drawn, `dom.rs`' BOOT_GUARD): it drew after all, so the line goes.
  for (const failure of Array.from(parent.children)) {
    if (failure.hasAttribute('data-bloom-boot-failure')) failure.remove();
  }
  return mountRegion(() => view((props ?? {}) as P), parent, given);
}

/** A nested surface owns just this range, even when the toolbar moves it into a scrolling container. */
export function mountRegion(
  build: () => Child,
  parent: Element,
  given?: Context,
  before: globalThis.Node | null = null,
): () => void {
  return root(
    (dispose) => {
      const start = doc().createTextNode('');
      const end = doc().createTextNode('');
      parent.insertBefore(start, before);
      parent.insertBefore(end, before);
      // A nested mount has its own callbacks. Leave the outer mount's for its insertion.
      const first = mounted.length;
      mounting++;
      try {
        insert(parent, untrack(build), end);
        for (let i = first; i < mounted.length; i++) mounted[i]!();
      } finally {
        mounting--;
        mounted.length = first;
      }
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

export { $v };
