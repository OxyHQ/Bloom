// `.restorationKey("deck")` on the DOM (ADR 0004): a scroller that comes back where the person left it.
//
// The document's own scroll is the browser's (`history.scrollRestoration` stays `auto`: it puts the window back on Back and Forward,
// and on a reload). What the browser does not know is a scroller inside the page (a deck, a list, a `ScrollArea`), which is redrawn
// with the screen it is on. A scroller with a key is kept like this:
//
// - **Where it is written.** Each history entry has an id (`history.state.bloomEntry`) and the offsets of its keyed scrollers
//   (`history.state.bloomScroll`, by key). They are read once, when the scroller leaves, never as it scrolls: the navigator saves
//   them just before a push (`leaveScroll`), and a Back or Forward saves the screen it leaves from memory (the departing entry's
//   state can no longer be written). A reload keeps the state of the entry only as it was when the navigation began, so what the
//   page holds when it goes (`pagehide`) is also kept in `sessionStorage`, by entry id, which a reload reads back.
// - **Where it is read.** When a keyed scroller is built under an entry that holds an offset for its key, it goes there once its
//   content is tall enough: at once when it is, else when the browser reports the scroller's size changed (a `ResizeObserver`, which
//   is told, nothing is polled), until it lands, the person scrolls or touches it, or two seconds pass.
//
// A saved offset that is not reached yet is never overwritten: a scroller whose restore is pending keeps what it was given.

import { bind } from './core';
import { onCleanup, type Value } from './reactive';

/** The history state's fields: this entry's id and the offsets of its keyed scrollers. */
const ID = 'bloomEntry';
const OFFSETS = 'bloomScroll';
/** The key of an entry's offsets in `sessionStorage`. */
const stored = (id: string) => `bloom-scroll:${id}`;
/** How long a restore waits for the content to be tall enough, ms. */
const GIVE_UP = 2000;

type Offsets = Record<string, number>;

/** The scrollers drawn now with a key, by element (the key is read when they are saved: it may be a state). */
const live = new Map<HTMLElement, () => string>();
/** The scrollers whose restore has not landed. */
const waiting = new Set<HTMLElement>();
/** The offsets of each entry seen in this document, by its id. */
const memory = new Map<string, Offsets>();
/** The entry whose screen is drawn. */
let entry: string | undefined;
let sequence = 0;
let listening = false;

function state(): Record<string, unknown> {
  const held = globalThis.history?.state as unknown;
  return held !== null && typeof held === 'object' ? (held as Record<string, unknown>) : {};
}

/**
 * Takes the history entry the page is on as the one whose screen is drawn: it gets an id when it has none (the state kept as it
 * is, the address untouched), and what its keyed scrollers were saved at comes back from its state. The navigator calls it after
 * every push, replace and Back; a keyed scroller calls it when it is built before any did.
 */
export function enterScrollEntry(): void {
  const history = globalThis.history;
  if (history === undefined) return;
  const held = state();
  let id = held[ID];
  if (typeof id !== 'string') {
    id = `${Date.now().toString(36)}-${++sequence}`;
    history.replaceState({ ...held, [ID]: id }, '');
  }
  entry = id as string;
  // `sessionStorage` is never older than the state: both are written together, and `pagehide` writes it alone, last.
  if (!memory.has(entry))
    memory.set(entry, { ...(recall(entry) ?? (held[OFFSETS] as Offsets | undefined) ?? {}) });
}

/** What `pagehide` kept of an entry in `sessionStorage` (a reload): `undefined` when it kept nothing or storage is not there. */
function recall(id: string): Offsets | undefined {
  try {
    const text = globalThis.sessionStorage?.getItem(stored(id));
    return text ? (JSON.parse(text) as Offsets) : undefined;
  } catch {
    return undefined;
  }
}

/** Keeps the offsets of the entry the page is on in `sessionStorage`: the state cannot be written as a page unloads. */
function remember(): void {
  const offsets = entry === undefined ? undefined : memory.get(entry);
  if (entry === undefined || offsets === undefined || Object.keys(offsets).length === 0) return;
  try {
    globalThis.sessionStorage?.setItem(stored(entry), JSON.stringify(offsets));
  } catch {}
}

/** Reads each keyed scroller that is drawn into the entry it is on. Never one whose restore is still to land. */
export function saveScroll(): void {
  if (entry === undefined) return;
  const offsets = memory.get(entry) ?? {};
  for (const [element, key] of live) {
    // A scroller out of the document, or hidden (a tab's page is `display: none`), reads 0: that is not where it was.
    if (waiting.has(element) || !element.isConnected || element.clientHeight === 0) continue;
    offsets[key()] = Math.round(element.scrollTop);
  }
  memory.set(entry, offsets);
}

/** Writes the entry's offsets into its history state, once: the navigator before it pushes, the page when it goes. */
export function persistScroll(): void {
  const history = globalThis.history;
  if (history === undefined || entry === undefined) return;
  const offsets = memory.get(entry);
  if (offsets === undefined || Object.keys(offsets).length === 0) return;
  history.replaceState({ ...state(), [ID]: entry, [OFFSETS]: { ...offsets } }, '');
  remember();
}

/** Before the page leaves this entry by a push: its scrollers are saved into it. */
export function leaveScroll(): void {
  saveScroll();
  persistScroll();
}

function listen(): void {
  if (listening || typeof addEventListener !== 'function') return;
  listening = true;
  // Reload, closing the tab, going to another document: the entry the page is on keeps where its scrollers were.
  const leave = () => {
    saveScroll();
    remember();
  };
  addEventListener('pagehide', leave);
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leave();
  });
}

/**
 * `.restorationKey(key)`: `element` is kept by `key` in the history entry it is drawn under, and goes back to its saved offset when it
 * is drawn again.
 */
export function restoreScroll(element: HTMLElement, key: Value<string>): void {
  listen();
  if (entry === undefined) enterScrollEntry();
  let current = '';
  bind(key, (value) => {
    current = String(value);
  });
  live.set(element, () => current);
  const target = memory.get(entry ?? '')?.[current];
  if (target !== undefined && target > 0) land(element, target);
  onCleanup(() => {
    live.delete(element);
    waiting.delete(element);
  });
}

/** Goes to `target` now, or as soon as the scroller is tall enough, until it lands, the person takes over, or time runs out. */
function land(element: HTMLElement, target: number): void {
  waiting.add(element);
  let finish = () => {};
  const attempt = (): boolean => {
    if (!element.isConnected || element.clientHeight === 0) return false;
    element.scrollTo({ top: target, behavior: 'instant' as ScrollBehavior });
    return Math.abs(element.scrollTop - target) <= 1;
  };
  const stop = () => {
    waiting.delete(element);
    finish();
  };
  if (typeof ResizeObserver !== 'function') {
    queueMicrotask(() => {
      attempt();
      stop();
    });
    return;
  }
  // Told when the scroller or what is in it changes size: the first report is its first layout.
  const observer = new ResizeObserver(() => {
    if (attempt()) stop();
  });
  observer.observe(element);
  for (const child of Array.from(element.children)) observer.observe(child);
  const timer = setTimeout(stop, GIVE_UP);
  // The person takes over: the restore never fights a finger, a wheel or a key.
  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  for (const name of events) element.addEventListener(name, stop, { once: true, passive: true });
  finish = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const name of events) element.removeEventListener(name, stop);
    finish = () => {};
  };
  onCleanup(stop);
}
