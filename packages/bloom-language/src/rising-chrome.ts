/**
 * A screen's chrome set by any view it draws, as SwiftUI's `navigationTitle` and `toolbar` are
 * preferences that rise from a descendant: `PostDetail().title(post.title)` drawn deep in a
 * screen's body titles the screen. The screen (`ScreenHost`) provides a store; each drawn view
 * whose body (or whose own call) declares chrome writes it there in a layout effect, and the
 * screen reads the store for what its root does not say itself. A write re-renders the screen's
 * chrome only: its content is the same element, which React does not draw again.
 */
import {
  createContext,
  createElement,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useRef,
} from 'react';

import { isNode, type Child, type Node } from './node';

/**
 * The chrome a descendant view may set: the top toolbar's (and where it sits, its Back and what a press
 * on the screen's own destination does), never what a node takes as its own. A host view around a
 * shared screen (a route drawing `ProfileScreen` with the web's slots) gives its screen the overlay
 * top toolbar, the Back and the reselect the shared screen's root declares.
 */
export const RISING_KEYS = [
  'title',
  'titleDisplay',
  'subtitle',
  'toolbar',
  'toolbarLeading',
  'backLabel',
  'scrollEdge',
  'topToolbarPlacement',
  'onBack',
  'onReselect',
  'expandedPanel',
] as const;

/** Nodes whose `title` / `subtitle` are their own (a menu section's, a settings row's). */
const OWN_TITLES: ReadonlySet<string> = new Set([
  'menuSection',
  'menuItem',
  'settingsItem',
  'topToolbar',
  'dialog',
]);

/** Rising keys a node takes as its own (an `AppLayout`'s reselect is its destinations'). */
const OWN_KEYS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['appLayout', new Set(['onReselect'])],
]);

export type RisingValues = Readonly<Record<string, unknown>>;

export interface RisingStore {
  set(token: object, values: RisingValues | undefined): void;
  subscribe(listener: () => void): () => void;
  snapshot(): RisingValues;
}

const NONE: RisingValues = Object.freeze({});

export function createRisingStore(): RisingStore {
  const entries = new Map<object, RisingValues>();
  const listeners = new Set<() => void>();
  let merged: RisingValues = NONE;
  const remerge = () => {
    const next: Record<string, unknown> = {};
    // Layout effects run inner views first: a later (outer) view's value wins, as SwiftUI's
    // outer preference does.
    for (const values of entries.values()) Object.assign(next, values);
    const keys = Object.keys(next);
    const same =
      keys.length === Object.keys(merged).length &&
      keys.every((key) => Object.is(next[key], merged[key]));
    if (same) return;
    merged = keys.length === 0 ? NONE : next;
    for (const listener of listeners) listener();
  };
  return {
    set(token, values) {
      if (values === undefined) {
        // Most views declare no chrome: nothing to do.
        if (!entries.delete(token)) return;
      } else {
        if (entries.get(token) === values) return;
        entries.set(token, values);
      }
      remerge();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => merged,
  };
}

export const RisingContext = createContext<RisingStore | null>(null);

/** The rising chrome a node declares, or none. */
export function risingOf(node: Child): RisingValues | undefined {
  if (!isNode(node) || OWN_TITLES.has(node.kind)) return undefined;
  const own = OWN_KEYS.get(node.kind);
  let out: Record<string, unknown> | undefined;
  for (const modifier of (node as Node).modifiers) {
    if ((RISING_KEYS as readonly string[]).includes(modifier.kind) && !own?.has(modifier.kind)) {
      out ??= {};
      out[modifier.kind] = 'value' in modifier ? modifier.value : true;
    }
  }
  return out;
}

type Action = (...args: unknown[]) => unknown;

/** One key's stable action: it calls the latest function the view gave for that key. */
interface Trampoline {
  latest: Action;
  readonly call: Action;
}

/**
 * `values` with each function (`onBack`, `onReselect`) swapped for its key's trampoline, so a view
 * that re-renders with a new closure writes the same value and the screen's chrome is not drawn
 * again; the trampoline calls the newest closure. `null` (a hidden Back) and the rest stay as given.
 */
function steadied(values: RisingValues, trampolines: Map<string, Trampoline>): RisingValues {
  let out: Record<string, unknown> | undefined;
  for (const key in values) {
    const value = values[key];
    if (typeof value !== 'function') continue;
    let trampoline = trampolines.get(key);
    if (trampoline === undefined) {
      const made: Trampoline = { latest: value as Action, call: (...args) => made.latest(...args) };
      trampoline = made;
      trampolines.set(key, made);
    } else trampoline.latest = value as Action;
    out ??= { ...values };
    out[key] = trampoline.call;
  }
  return out ?? values;
}

/**
 * Writes `values` into the screen above, for as long as the caller is drawn. The caller's token
 * lasts its life, so a new render updates its place in the order and only unmounting removes it.
 */
export function useRisingChrome(values: RisingValues | undefined): void {
  const store = useContext(RisingContext);
  const token = useRef<object>(null);
  token.current ??= {};
  const trampolines = useRef<Map<string, Trampoline>>(null);
  useLayoutEffect(() => {
    if (store === null || token.current === null) return;
    trampolines.current ??= new Map();
    store.set(token.current, values && steadied(values, trampolines.current));
  }, [store, values]);
  useLayoutEffect(() => {
    const own = token.current;
    return () => {
      if (store !== null && own !== null) store.set(own, undefined);
    };
  }, [store]);
}

function Rising({ values, children }: { values: RisingValues; children: ReactNode }): ReactNode {
  useRisingChrome(values);
  return children;
}

/** `element` writing `values` into the screen above while it is drawn. */
export function rising(values: RisingValues, element: ReactNode, key?: string | number): ReactNode {
  return createElement(Rising, { values, key, children: element });
}
