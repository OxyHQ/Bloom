// `VirtualList(items) { row in … }` on the DOM (ADR 0004): the rows of a list, kept by their key as `for` keeps
// them (`$each`), in a column that scrolls. Each row keeps its place (its block, in the flow of whatever scrolls the
// screen: the document, a pane, a sheet's body), and only the rows near the screen keep what they draw: a row two
// screens away gives its content back (its DOM, its listeners, its computations) and holds the height it had, and it
// draws again when it comes near (`windowRows`). Off screen a row is `content-visibility: auto`, and
// `.estimatedItemSize` is the size a row that was never drawn holds. `.headerContent`, `.footerContent` and `.emptyState` are views at the list's ends; `.onEndReached`
// runs once each time the scroll reaches the end of a list that has grown since. `.floatingContent` is a view over the rows, held under the screen's top toolbar,
// that takes no room and paints nothing of its own (an "N new posts" pill). `.refreshable` is pull to refresh (`refresh.ts`).

import { $each, bind, type Child, el, element, insert, type Node } from './core';
import type { BloomElement } from './nodes';
import { joinTopContent, pinStack } from './chrome-stack';
import { keyboardRows } from './list-keys';
import { marksAncestors } from './marks';
import { length } from './modifiers';
import {
  $derive,
  $signal,
  $v,
  type Context,
  context,
  effect,
  type Getter,
  onCleanup,
  root,
  untrack,
  type Value,
  callback,
} from './reactive';
import { keepSame, sameValue } from './kept-values';
import { pullToRefresh, type RefreshValue } from './refresh';
import { holdListEnd, TAKEN, yieldScroll } from './scroll-restoration';
import { buildWithRowState, rowState } from './row-state';

/** What a row closure is given: its item and its place in the list. */
export interface ListRow<T> {
  readonly item: T;
  readonly index: number;
}

/** How near the end counts as reaching it, in px. */
const END_REACH = 240;
/** How far past the end of the view the list's end may be and the reader still be at it (`.onAwayFromBottom`): a line's worth. */
const END_AWAY = 48;

/** How far from the screen a row keeps what it draws: two screens above it and two below (the observer's margin). */
const WINDOW_MARGIN = '200%';
/** A batch of rows this long (a page the app read) draws a few at a time, over frames; a shorter one (a chat's new message) at once. */
const BATCH_AT_ONCE = 4;
/** How long rows may take to draw in one frame, in ms, before the rest wait for the next. */
const FRAME_BUDGET_MS = 6;
/** Where the browser sends no `scrollend`: how long a paging list's scroller goes without a scroll before it is at rest, in ms. */
const PAGE_REST_MS = 120;

/** A row's content, drawn or given back: what `windowRows` keeps of each row. */
interface RowContent {
  /** Draws the row's content (once; again after it was given back). */
  readonly draw: () => void;
  /** Gives the content back, the row holding `height` px; a row that must stay (pinned, holding the focus) keeps it. */
  readonly release: (height: number) => void;
  readonly drawn: () => boolean;
}

/**
 * The rows near the screen draw, the others give their content back (FlashList's window, done by the browser's observer: the script reads
 * no scroll position and measures nothing; a row's height is what the observer reports). Rows the observer says are near and are not drawn
 * draw in document order, as many as fit `FRAME_BUDGET_MS` a frame, so a page of rows the app read lands over a few frames, not in one long
 * task. Rows built before it starts (the first screen) are drawn in their build, as they always were.
 */
function windowRows(rootOf: HTMLElement | null) {
  const contents = new WeakMap<Element, RowContent>();
  const waiting = new Set<Element>();
  let scheduled = false;
  const now = () => globalThis.performance?.now() ?? Date.now();
  const pump = () => {
    scheduled = false;
    const start = now();
    for (const slot of waiting) {
      waiting.delete(slot);
      if (slot.isConnected) contents.get(slot)?.draw();
      if (now() - start > FRAME_BUDGET_MS) break;
    }
    if (waiting.size > 0) schedule();
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(pump);
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const content = contents.get(entry.target);
        if (!content) continue;
        if (entry.isIntersecting) {
          if (!content.drawn()) {
            waiting.add(entry.target);
            schedule();
          }
        } else {
          waiting.delete(entry.target);
          if (content.drawn()) content.release(entry.boundingClientRect.height);
        }
      }
    },
    { root: rootOf, rootMargin: WINDOW_MARGIN },
  );
  return {
    watch(slot: Element, content: RowContent) {
      contents.set(slot, content);
      observer.observe(slot);
    },
    stop() {
      observer.disconnect();
      waiting.clear();
    },
  };
}

/** How long a smooth scroll to a row is given before it is checked where the browser sends no `scrollend`, in ms. */
const ROW_SCROLL_MS = 700;
/** How many frames a list waits for the row of an item it holds to be built (its rows start a microtask after the list). */
const ROW_WAIT_FRAMES = 60;

/** Each list's answer to `@Environment(\.scrollTo)` (`scrollListToRow`), while it is built. */
const rowSeekers = new WeakMap<Element, (id: string) => boolean>();

/**
 * `@Environment(\.scrollTo)` in `list`: whether one of its items is the row `id` (its `.itemKey`, else an `Identifiable` item's `id`), in the
 * list's data, so a row far off (its content given back, or not built yet) is found too; if so the list takes it to the top of its view, under the
 * toolbar (the row's scroll margin, `nodes.css`), smoothly (at once under `prefers-reduced-motion: reduce`).
 */
export function scrollListToRow(list: Element, id: string): boolean {
  return rowSeekers.get(list)?.(id) ?? false;
}

/** The tag of the mark at a list's foot. */
const END_TAG = 'bl-vlist-end';
type EndMark = HTMLElement & { watch?: () => () => void };

/** The paging lists each scroller holds: while it holds one it snaps a page at a time (`nodes.css`'s `[data-bl-paging]`). */
const pagers = new WeakMap<HTMLElement, Set<HTMLElement>>();
/** `list` pages in `host` (the window's root, a pane, a sheet's body) until the answer is called. */
function holdPaging(host: HTMLElement, list: HTMLElement): () => void {
  let held = pagers.get(host);
  if (!held) pagers.set(host, (held = new Set()));
  held.add(list);
  host.setAttribute('data-bl-paging', '');
  return () => {
    held.delete(list);
    if (held.size === 0) host.removeAttribute('data-bl-paging');
  };
}
/** A view that gets ready before it is shown (a `Video`, `video.ts`): marked `data-bl-warm`, told by a paging list when its page is near the front. */
type Warmable = HTMLElement & { $warm?: (near: boolean) => void };

/**
 * A paging list's pages near the front (the front page and the one on each side, as Android's pager keeps them, `Paging.kt`'s `LocalVideoWarm`):
 * each warmable view in them is told it is near, and told it is not once its page is two away, so a swipe finds the next video ready. The front
 * is the row the list's observer last saw cross its scroller's middle (`fronts`); before one has crossed it the first. Rows added later, or a
 * view built later inside a row, are told too. The answer is the listener for the front, and what stops it.
 */
function warmNearFront(body: HTMLElement): { front: (row: HTMLElement) => void; stop: () => void } {
  let front: Element | null = null;
  let warm = new Set<Warmable>();
  const pass = () => {
    const rows = [...body.children];
    const at = Math.max(0, front ? rows.indexOf(front) : 0);
    const next = new Set<Warmable>();
    for (const row of rows.slice(Math.max(0, at - 1), at + 2))
      for (const view of row.querySelectorAll<Warmable>('[data-bl-warm]')) next.add(view);
    for (const view of warm) if (!next.has(view)) view.$warm?.(false);
    for (const view of next) if (!warm.has(view)) view.$warm?.(true);
    warm = next;
  };
  const rows = new MutationObserver(pass);
  rows.observe(body, { childList: true, subtree: true });
  pass();
  return {
    front: (row) => {
      front = row;
      pass();
    },
    stop: () => {
      rows.disconnect();
      for (const view of warm) view.$warm?.(false);
      warm = new Set();
    },
  };
}

/** What scrolls `view`: itself when it scrolls, else the nearest ancestor that scrolls (a bounded host's pane, a sheet's body); `null` the window. */
function scrollerOf(view: HTMLElement): HTMLElement | null {
  const doc = view.ownerDocument;
  for (
    let up: HTMLElement | null = view;
    up && up !== doc.body && up !== doc.documentElement;
    up = up.parentElement
  ) {
    if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
  }
  return null;
}

/**
 * `ScrollView`'s `.onEndReached(load, threshold)` (`nodes.ts`): `load` is asked once each time the end of the view's content comes within
 * `threshold` of what shows (2 viewports by default), once for each length of the content (Android's `ScrollView` asks once for each length it
 * scrolls). The browser says so, and the script reads no scroll position or size: an observer whose root is the scroller the view is in watches
 * the content's last view against a band that starts `threshold` below what shows and runs far down; the end is in reach when that view has
 * left the band (wholly above it), and out of reach when it is in it again (content that arrived). The view's last child changing (a page
 * appended) is observed anew, which says where it is now (a short page lands in reach). The list's mark at the foot (`bl-vlist-end`) is only
 * the signal that the view is in the page, and draws nothing (`nodes.css`: no box, so no gap after the content).
 */
export function watchScrollEnd(
  view: HTMLElement,
  action: Value<(() => unknown) | null | undefined>,
  threshold?: Value<number | null | undefined>,
): void {
  if (typeof IntersectionObserver === 'undefined') return;
  const mark = endMark(view.ownerDocument);
  mark.classList.add('bl-scroll-end');
  // Where the content ended when it was last asked for more (from the observer's own geometry): a length is asked for once.
  let askedAt = Number.NaN;
  let follow: (() => void) | undefined;
  mark.watch = () => {
    const root = scrollerOf(view);
    const win = view.ownerDocument.defaultView;
    const within = Math.max(0, untrack(() => $v(threshold)) ?? 2);
    const end = new IntersectionObserver(
      ([entry]) => {
        const load = untrack(() => $v(action));
        if (!entry || entry.isIntersecting || typeof load !== 'function') return;
        const at = Math.round(
          entry.boundingClientRect.bottom -
            (entry.rootBounds?.top ?? 0) +
            (root ? root.scrollTop : (win?.scrollY ?? 0)),
        );
        if (at === askedAt) return;
        askedAt = at;
        void load();
      },
      // The band: from `threshold` below the root's foot (its top moved down by its height and the threshold) to far below it.
      { root, rootMargin: `-${100 + within * 100}% 0px 10000% 0px` },
    );
    let watched: Element | null = null;
    follow = () => {
      const last = mark.previousElementSibling;
      if (watched) end.unobserve(watched);
      watched = last;
      if (last) end.observe(last);
    };
    follow();
    const content = new MutationObserver(() => {
      if (mark.previousElementSibling !== watched) follow?.();
    });
    content.observe(view, { childList: true });
    return () => {
      follow = undefined;
      content.disconnect();
      end.disconnect();
    };
  };
  view.appendChild(mark);
  onCleanup(() => mark.remove());
  // A handler that comes back (none while a page is read) is told where the end is again.
  effect(() => {
    $v(action);
    untrack(() => follow?.());
  });
}

/** A mark at a list's foot: it runs `watch` while it is in the page (the browser says when, `connectedCallback`), and stops it when it is taken out. */
function endMark(doc: Document): EndMark {
  const registry = doc.defaultView?.customElements;
  if (registry && !registry.get(END_TAG)) {
    registry.define(
      END_TAG,
      class extends (doc.defaultView as Window & typeof globalThis).HTMLElement {
        private stop: (() => void) | undefined;
        connectedCallback(this: EndMark & { stop?: () => void }): void {
          this.stop = this.watch?.();
        }
        disconnectedCallback(this: EndMark & { stop?: () => void }): void {
          this.stop?.();
          this.stop = undefined;
        }
      },
    );
  }
  const mark = doc.createElement(END_TAG) as EndMark;
  mark.className = 'bl-vlist-end';
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

/**
 * `.floatingContentAnchor()`: the view is top content of its screen's top chrome stack, for the floating view of the list its row is in (`.floatingContent`, an
 * "N new posts" pill): while that row is on screen the floating view hangs from the row's foot, never over it, and once the row has gone up under the row the
 * stack holds (or the toolbar), from the stack's foot. The stack marks its row and its list (`data-chrome`: no `:has()` over a list's rows, `marks.ts`); the
 * stylesheet places the line from them (`nodes.css`, anchor positioning and the stack's held height), nothing measured. Outside a list it does nothing.
 */
export function m$floatingContentAnchor(node: Node): BloomElement {
  const e = element(node);
  e.setAttribute('data-floating-anchor', '');
  // A member of the screen's top chrome stack (ADR 0020): the stack is the one place that knows it, its row and its list (`chrome-stack.ts`).
  onCleanup(joinTopContent(e));
  return e;
}

export function VirtualList<T>(
  items: Value<readonly T[]>,
  row: (row: ListRow<T>) => Node,
): BloomElement {
  const e: BloomElement = el('div', 'bl-vlist');
  // The stacks above a list hold a scroller (`marks.ts`).
  marksAncestors(e);
  const header = el('div', 'bl-vlist-header');
  const body = el('div', 'bl-vlist-body');
  const empty = el('div', 'bl-vlist-empty');
  const footer = el('div', 'bl-vlist-footer');
  // `.floatingContent(view)`: a line 0 high where the rows start, held at the chrome's foot, or at the foot of the row the list pins (`nodes.css`, anchor positioning),
  // the view hanging from it over the rows.
  const floating = el('div', 'bl-vlist-floating');
  header.hidden = footer.hidden = empty.hidden = floating.hidden = true;
  e.append(header, floating, body, empty, footer);
  // Where a row holds a view that is top chrome for the floating view (`.floatingContentAnchor()`): a rail from the pinned row's height above that row's foot to the
  // rows' end, and a line sticky at the chrome's foot inside it, which the floating line hangs from (`nodes.css`). Shown by the stylesheet only where a row says so.
  const rail = el('div', 'bl-vlist-rail');
  rail.setAttribute('aria-hidden', 'true');
  rail.append(el('div', 'bl-vlist-line'));
  // How many of its rows the list pins now (`.stickyIndices`).
  let pinnedRows = 0;
  let key: ((item: T, index: number) => unknown) | undefined;
  let reached: (() => unknown) | undefined;
  let reachedAt = -1;
  // `.onEndReached`'s handler as the app gave it (a getter of it when it reads state), and what puts the end's observer in front of the mark again
  // (`watchEnd`): the next page is asked for when the end is near *and* there is a handler to ask, and either may come second.
  let endHandler: Value<(() => unknown) | null | undefined>;
  let rearmEnd: (() => void) | undefined;
  let endTracked = false;
  let endReady = false;
  const settleEnd = () => {
    const now = typeof $v(endHandler) === 'function';
    // A page being read (no handler): whatever length it was asked for at, the page that lands may bring no row, and the end is asked about again then.
    if (!now && endReady) reachedAt = -1;
    if (now && !endReady) rearmEnd?.();
    endReady = now;
  };
  // `.onAwayFromTop { away in … }`: told when the scroller the list is in leaves its top and comes back to it.
  let awayFromTop: ((away: boolean) => unknown) | undefined;
  // `.onAwayFromBottom { away in … }`: told when the list's end leaves the screen and comes back (a conversation's "new messages").
  let awayFromBottom: ((away: boolean) => unknown) | undefined;
  // `.scrollTargetBehavior(.paging)`: a row a page of the scroller the screen is in (`nodes.css`), and `.scrollPosition(id:)` both ways.
  let paging = false;
  // While a paging list is in the page: what tells it the page in front (the row across its scroller's middle), each row as it is built, and
  // who hears it (`.scrollPosition(id:)`'s writer, the warm pages beside it).
  let front: IntersectionObserver | undefined;
  const fronts: ((row: HTMLElement) => void)[] = [];
  // `.stickyIndices`: the rows held at the chrome's foot as the page scrolls (`FlashList`'s `stickyHeaderIndices`).
  let pinned: Value<readonly number[] | undefined>;
  // The window of rows that draw (`windowRows`), once the list is in the page; until then every row draws in its build. Each row's content, for it to
  // watch; the rows built in one pass (a page the app read), drawn a few at a time when there are many; the height a row never drawn holds.
  let windowed: ReturnType<typeof windowRows> | undefined;
  const rows = new Map<Element, RowContent>();
  let batch: { slot: HTMLElement; content: RowContent }[] = [];
  // The list's first rows (the pass that first gives it any) draw in their build, the screen's first frame; later passes go through the window.
  let shown = false;
  let heights = 0;
  let measured = 0;
  // `.keyboardNavigation(.rows)`: the rows are one roving focus group (`list-keys.ts`), told when a row draws.
  let keys: ReturnType<typeof keyboardRows> | undefined;
  const estimate = () =>
    measured > 0
      ? heights / measured
      : parseFloat(e.style.getPropertyValue('--bl-vlist-item')) || 64;
  // The rows start once the node's own chain has been applied (its `.itemKey` is read when a row is first kept), a
  // microtask after it is built.
  const [started, start] = $signal(false);
  queueMicrotask(() => start(true));
  // Without `.itemKey` a row is kept by its item: an item equal to the one before is that one (`keepSame`), so a list of values made
  // again on each pass (a screen's `rows()` reading its query) keeps the rows that did not change, a search field among them.
  let kept: readonly T[] = [];
  const list = () => {
    if (!started()) return [];
    const now = $v(items) ?? [];
    return key ? now : (kept = keepSame(kept, now));
  };
  // A key keeps the row's block and state. A move alone redraws nothing.
  // Each row sits in its own block, named by its item's `id` (an `Identifiable`'s) or its key: `.scrollPosition(id:)` finds the row there, a row
  // that draws nothing (a chat's tail) is still a place to scroll to, and a row that is a view with no box of its own (a context menu's) has one.
  // Each row's name as the app gave it (a number stays a number): what a paging list writes back to `.scrollPosition(id:)`.
  const names = new WeakMap<HTMLElement, unknown>();
  const build = (item: Getter<T>, index: Getter<number>): Node => {
    const slot = el('div', 'bl-vlist-row');
    let value = untrack(() => item());
    const named =
      (value as { id?: unknown } | null)?.id ??
      (key
        ? key(
            value,
            untrack(() => index()),
          )
        : undefined);
    if (named !== undefined && typeof named !== 'object') {
      slot.dataset.blId = String(named);
      names.set(slot, named);
    }
    front?.observe(slot);
    // A pinned row is marked by its place, so a move of the list moves the mark with the row's index. While it is held it tells its screen's
    // toolbar when it docks (`dock.ts`); the observer lasts as long as the row is pinned, not as long as its index stays the same. A list with no
    // `.stickyIndices` (its chain has run when the rows start) gives its rows nothing to watch.
    const pin =
      pinned === undefined ? undefined : $derive(() => ($v(pinned) ?? []).includes(index()));
    // The row's content, in a root of its own: given back when the row is far from the screen, drawn again when it comes near, in the context it was
    // built in. A pinned row, and one holding the focus, keeps it. Its `@State`s are the row's for its key (`row-state.ts`): drawn again, it is
    // as it was left.
    const state = rowState();
    const given: Context = { ...context(), rowState: state } as Context;
    let release: (() => void) | undefined;
    const content: RowContent = {
      drawn: () => release !== undefined,
      draw: () => {
        if (release) return;
        slot.style.removeProperty('height');
        release = root(
          (dispose) => {
            insert(
              slot,
              untrack(() =>
                buildWithRowState(state, () => row({ item: value, index: untrack(() => index()) })),
              ),
            );
            return dispose;
          },
          true,
          given,
        );
        keys?.drawn(slot);
      },
      release: (height) => {
        if (!release || (pin && untrack(pin)) || slot.contains(slot.ownerDocument.activeElement))
          return;
        if (height > 0) {
          heights += height;
          measured++;
          slot.style.height = `${height}px`;
        }
        release();
        release = undefined;
        slot.replaceChildren();
      },
    };
    // A key survives a change of value (e.g. a message marked read). Rebuild only the
    // affected content, retaining the slot, its observers and its @State. A windowed-out
    // row picks up the latest value when drawn, without being brought back early.
    if (key) {
      effect(() => {
        const next = item();
        if (sameValue(value, next)) return;
        value = next;
        if (!release) return;
        release();
        release = undefined;
        slot.replaceChildren();
        content.draw();
      });
    }
    rows.set(slot, content);
    onCleanup(() => {
      rows.delete(slot);
      release?.();
    });
    if (windowed && shown && !(pin && untrack(pin))) {
      batch.push({ slot, content });
      if (batch.length === 1) queueMicrotask(settleBatch);
    } else {
      content.draw();
      if (windowed) batch.push({ slot, content });
      if (batch.length === 1) queueMicrotask(settleBatch);
    }
    // A pinned row is `display: contents` (`data-pinned`): the row's own content is what sticks (`data-sticky`), and it is a member of its screen's top chrome stack
    // (`chrome-stack.ts`), whose mark is its sibling in the flow, at the place the content has before it is held: a mark inside the sticky box would stick with it, and a
    // view timeline never sees it leave.
    if (!pin) return slot;
    effect(() => {
      if (!pin()) return;
      const content = untrack(() => slot.firstElementChild);
      slot.setAttribute('data-pinned', '');
      content?.setAttribute('data-sticky', 'top');
      // The list says it pins a row (`data-pins`): its floating view hangs from that row's foot (`nodes.css`).
      if (pinnedRows++ === 0) e.setAttribute('data-pins', '');
      const unmark = pinStack(slot);
      onCleanup(() => {
        if (--pinnedRows === 0) e.removeAttribute('data-pins');
        unmark();
        // A content another list holds now (a strip a screen hands to each of its kept tabs) is that list's to pin: it keeps its mark.
        if (content?.parentElement === slot) content.removeAttribute('data-sticky');
        slot.removeAttribute('data-pinned');
      });
    });
    return slot;
  };
  // The rows a pass built once the window watches: a few (a chat's new message) draw before the frame, as they always did; a page of them holds the
  // estimated height and draws as the window reaches it, a few a frame.
  function settleBatch() {
    const built = batch;
    batch = [];
    shown = true;
    for (const { slot, content } of built) {
      if (built.length < BATCH_AT_ONCE) content.draw();
      else if (!content.drawn()) slot.style.height = `${estimate()}px`;
      windowed?.watch(slot, content);
    }
  }
  insert(body, $each(list, build, (item, index) => (key ? key(item(), index()) : item())) as Child);
  // `@Environment(\.scrollTo)`: the list holds the row when one of its items is named `id` as its row is (`build`), read in its data, not in
  // what is drawn. The newest request is the one followed; the person's finger, wheel or key ends it.
  let seeking = 0;
  rowSeekers.set(e, (id) => {
    const now = untrack(() => $v(items) ?? []);
    const holds = now.some((item, index) => {
      const named = (item as { id?: unknown } | null)?.id ?? (key ? key(item, index) : undefined);
      return named !== undefined && typeof named !== 'object' && String(named) === id;
    });
    if (holds) goToRow(id, ++seeking);
    return holds;
  });
  onCleanup(() => rowSeekers.delete(e));
  const goToRow = (id: string, ticket: number) => {
    const doc = e.ownerDocument;
    const current = () => ticket === seeking && e.isConnected;
    // The screen's restoration (a conversation held at its end) gives the scroll up to the request.
    yieldScroll(e);
    const taken = () => {
      if (ticket === seeking) seeking++;
    };
    for (const type of TAKEN) doc.addEventListener(type, taken, { passive: true, once: true });
    const done = () => {
      for (const type of TAKEN) doc.removeEventListener(type, taken);
    };
    const reduced =
      doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    let waited = 0;
    const start = () => {
      if (!current()) return done();
      const target = [...body.children].find(
        (row): row is HTMLElement => (row as HTMLElement).dataset?.blId === id,
      );
      if (!target) {
        // An item the app just gave: its row is built in the list's next pass.
        if (waited++ < ROW_WAIT_FRAMES) requestAnimationFrame(start);
        else done();
        return;
      }
      // Drawn before it is gone to, so its place is its real height's, not an estimate's.
      rows.get(target)?.draw();
      const go = (behavior: ScrollBehavior) => target.scrollIntoView({ block: 'start', behavior });
      // Once the scroll has come to rest the place is held over a few frames (`holdRow`): the rows on the way were only estimated.
      if (reduced) {
        go('auto');
        holdRow(target, go, current, done);
        return;
      }
      go('smooth');
      const scrolling: EventTarget = scroller() ?? doc;
      let rest: ReturnType<typeof setTimeout> | undefined;
      const rested = () => {
        clearTimeout(rest);
        scrolling.removeEventListener('scrollend', rested);
        holdRow(target, go, current, done);
      };
      scrolling.addEventListener('scrollend', rested, { once: true });
      rest = setTimeout(rested, ROW_SCROLL_MS);
    };
    start();
  };
  // The empty state shows while there are no rows.
  const toggleEmpty = () => {
    // Read outside whatever is building the list: a list made inside a reactive child (a screen drawn by a member function) would otherwise
    // depend on its own `started`, and rebuild itself for ever.
    const none = untrack(list).length === 0;
    empty.hidden = !none || empty.childNodes.length === 0;
    body.hidden = none;
  };
  const observe = new MutationObserver(() => {
    toggleEmpty();
    // A line that arrives while the reader is at the end of a list that starts from its end: the end stays in view (CSS's anchor does it, but not
    // from the very top of the page, where the browser keeps none).
    if (e.dataset.anchor === 'bottom' && e.hasAttribute('data-at-end') && e.isConnected)
      holdListEnd(e);
    // Rows came or went: the end may be in reach of a list that was too short to leave it (a page of two posts), and no scroll will say so.
    rearmEnd?.();
  });
  observe.observe(body, { childList: true });
  toggleEmpty();
  onCleanup(() => observe.disconnect());
  // `.onEndReached`: asked once for each length, when the end comes within reach. The browser says so (an observer on a mark at the foot of the list,
  // `END_REACH` early): the script reads no scroll position or size, and a scroll costs it nothing. Where there is no observer (a test's DOM) it reads them on scroll.
  // The list is in the flow of whatever scrolls its screen (`nodes.css`): the window in the document, a bounded host's pane, a sheet's body; or it scrolls by itself (a list the app gave a height).
  const scroller = (): HTMLElement | null => scrollerOf(e);
  const scrollRange = (box: HTMLElement) => box.scrollHeight - box.clientHeight;
  const page = () =>
    (e.ownerDocument.scrollingElement ?? e.ownerDocument.documentElement) as HTMLElement;
  // A row gone to (`.scrollPosition(id:)`, `@Environment(\.scrollTo)`): rows off screen are `content-visibility: auto` and only estimated until they
  // are seen, so the place moves as the rows near it are laid out. It is checked over the next frames, and put right at once where it missed,
  // while `going` (the request is still the one followed); `done` once it is left.
  const holdRow = (
    target: HTMLElement,
    go: (behavior: ScrollBehavior) => void,
    going: () => boolean = () => true,
    done: () => void = () => {},
  ) => {
    let frames = 0;
    const settle = () => {
      if (!going() || frames++ >= 3) return done();
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      const own = scroller();
      const box = own ?? page();
      const top = own ? own.getBoundingClientRect().top : 0;
      const off = Math.abs(target.getBoundingClientRect().top - top - margin);
      const max = scrollRange(box);
      const atEnd = box.scrollTop >= max - 1;
      // A jump to the last row can reach the end in the very frame the
      // keyboard or a column resize changes both boxes. The intersection
      // callback comes *after* ResizeObserver. Publish an end already
      // reached in this pass, using the offset we measured to settle the row.
      if (atEnd && own === e && e.dataset.anchor === 'bottom' && target === body.lastElementChild) {
        e.toggleAttribute('data-at-end', true);
      } else if (off > 1 && !atEnd) go('auto');
      requestAnimationFrame(settle);
    };
    // Check an explicit request for the bottom before a pending resize
    // can change the row and the viewport on the very next frame.
    if (e.dataset.anchor === 'bottom' && target === body.lastElementChild) settle();
    else requestAnimationFrame(settle);
  };
  const check = (near?: boolean) => {
    // No handler to ask now (a feed's next page is none while a read is in flight): nothing is asked for, and nothing is marked as asked, so
    // the handler that comes back asks for this length (`rearmEnd`).
    if (!reached || !untrack(() => $v(endHandler))) return;
    const count = untrack(list).length;
    const box = scroller() ?? page();
    const reaching = near ?? scrollRange(box) - box.scrollTop <= END_REACH;
    if (reaching && count !== reachedAt) {
      reachedAt = count;
      void reached();
    }
  };
  // The mark at the list's foot is an element of its own (`bl-vlist-end`): the browser says when it is put in the page, and only then is the scroller the list is in known, so
  // what watches that scroller (the end's observer, a paging list's snap and page in front) starts then, given it (`null`: the window), and stops when the list is taken out.
  const placed: ((root: HTMLElement | null, mark: EndMark) => () => void)[] = [];
  const whenPlaced = (watch: (root: HTMLElement | null, mark: EndMark) => () => void) => {
    placed.push(watch);
    if (placed.length > 1) return;
    const mark = endMark(e.ownerDocument);
    mark.watch = () => {
      const root = scroller();
      const stops = placed.map((start) => start(root, mark));
      return () => {
        for (const stop of stops) stop();
      };
    };
    e.appendChild(mark);
    onCleanup(() => mark.remove());
  };
  const watchEnd = () =>
    whenPlaced((root, mark) => {
      if (typeof IntersectionObserver === 'undefined') {
        const target: EventTarget = root ?? e.ownerDocument;
        const onScroll = () => check();
        target.addEventListener('scroll', onScroll, { passive: true });
        queueMicrotask(() => check());
        rearmEnd = () => queueMicrotask(() => check());
        return () => {
          rearmEnd = undefined;
          target.removeEventListener('scroll', onScroll);
        };
      }
      const end = new IntersectionObserver(([entry]) => entry && check(entry.isIntersecting), {
        root,
        rootMargin: `0px 0px ${END_REACH}px 0px`,
      });
      end.observe(mark);
      // An observer says what the mark's place is when it starts observing it and again whenever it changes, never in between: a mark that stays in
      // reach (a list too short to leave it) is told once, when there may be no handler yet. Observing it again is told its place now.
      rearmEnd = () => {
        end.unobserve(mark);
        end.observe(mark);
      };
      return () => {
        rearmEnd = undefined;
        end.disconnect();
      };
    });
  // `.onAwayFromTop`: the scroller the list is in (the window, a Deck's panel, a pane) is away from its top once it has moved more than a point from
  // it, as a reader who has scrolled down is reading (Mention's Deck columns hold their updates then). It reads the scroller's offset on each of its
  // scrolls, nothing else, and says it only when it changes: first when the list is put in the page already away (a restored place).
  const watchTop = () =>
    whenPlaced((root) => {
      const doc = e.ownerDocument;
      const target: EventTarget = root ?? doc;
      const offset = () => (root ?? page()).scrollTop;
      let away = false;
      const check = () => {
        const now = offset() > 1;
        if (now === away) return;
        away = now;
        void awayFromTop?.(now);
      };
      target.addEventListener('scroll', check, { passive: true });
      queueMicrotask(check);
      return () => target.removeEventListener('scroll', check);
    });
  // `.onAwayFromBottom`: the list's end (its mark, `bl-vlist-end`) is out of the scroller's view, which the browser says (an observer on the mark,
  // the scroller the list is in its root): the script reads no offset. Said only when it changes.
  // The same observer marks a list that starts at its end while its end is in view (`data-at-end`): there the end is the scroll's anchor, away
  // from it the rows are (`nodes.css`).
  let watchingBottom = false;
  const watchBottom = () => {
    if (watchingBottom) return;
    watchingBottom = true;
    whenPlaced((root, mark) => {
      if (typeof IntersectionObserver === 'undefined') return () => {};
      let away: boolean | undefined;
      const observer = new IntersectionObserver(
        ([entry]) => {
          const now = !(entry?.isIntersecting ?? true);
          e.toggleAttribute('data-at-end', !now);
          if (now === away) return;
          away = now;
          void awayFromBottom?.(now);
        },
        { root, rootMargin: `0px 0px ${END_AWAY}px 0px` },
      );
      observer.observe(mark);
      return () => observer.disconnect();
    });
  };
  // The window starts once the list is in the page (its scroller known): the rows drawn so far are watched, and give their content back when far.
  if (typeof IntersectionObserver !== 'undefined')
    whenPlaced((rootOf) => {
      const watching = windowRows(rootOf);
      windowed = watching;
      for (const [slot, content] of rows) watching.watch(slot, content);
      // Out of the page the rows stay as they are; put back, a new window draws those near the screen.
      return () => {
        watching.stop();
        if (windowed === watching) windowed = undefined;
      };
    });
  const view = (target: HTMLElement) => (content: Child) => {
    insert(target, content);
    target.hidden = false;
    toggleEmpty();
  };
  e.$own = {
    ...e.$own,
    headerContent: view(header),
    footerContent: view(footer),
    emptyState: view(empty),
    // `.floatingContentAnchor()` in a row: the line hangs from the rail's sticky line (`nodes.css`), which goes before it in the list only where there is a line to hang.
    floatingContent: (content: Child) => {
      if (!rail.isConnected) e.insertBefore(rail, floating);
      view(floating)(content);
    },
    itemKey: (k: (item: T, index: number) => unknown) => {
      key = k;
    },
    estimatedItemSize: (v: Value<number>) => e.style.setProperty('--bl-vlist-item', `${$v(v)}px`),
    onEndReached: (action: (() => unknown) | null | undefined) => {
      const first = reached === undefined;
      endHandler = action;
      reached = callback(action);
      if (first) watchEnd();
      // A handler that comes back (the next page was being read, and is none until it lands) is asked of the end again, whichever length was
      // asked for before: the page that landed may have brought no row, and the end is still in reach.
      if (!endTracked) {
        endTracked = true;
        effect(settleEnd);
      } else untrack(settleEnd);
    },
    onAwayFromTop: (action: ((away: boolean) => unknown) | null | undefined) => {
      const first = awayFromTop === undefined;
      awayFromTop = callback(action) ?? (() => undefined);
      if (first) watchTop();
    },
    onAwayFromBottom: (action: ((away: boolean) => unknown) | null | undefined) => {
      awayFromBottom = callback(action) ?? (() => undefined);
      watchBottom();
    },
    // `.defaultScrollAnchor(.bottom)` (SwiftUI's): the list starts at its end, as a conversation does, in CSS (`nodes.css`: the rows at the foot of
    // their room, the scroll's first place at the end mark and its anchor there while the end is in view). `.top` is the default.
    defaultScrollAnchor: (v: Value<string>) =>
      bind(v, (anchor) => {
        if (anchor === 'bottom') {
          e.dataset.anchor = 'bottom';
          // At its end from the first frame, before the browser first says so.
          e.toggleAttribute('data-at-end', true);
          watchBottom();
          // Put in a page already drawn (the app's navigation), its screen is placed at the end by the scroll restoration.
          whenPlaced((root) => {
            holdListEnd(e);
            // A self-scrolling thread can lose visible space after it opens
            // (a portrait title, the keyboard or a growing composer). Keep
            // the last row visible only while the reader is following it.
            if (root !== e || typeof ResizeObserver === 'undefined') return () => {};
            const size = new ResizeObserver(() => {
              if (e.hasAttribute('data-at-end') && e.dataset.anchor === 'bottom') {
                e.scrollTop = scrollRange(e);
              }
            });
            size.observe(e);
            // The end clearance of an overlay toolbar is part of the body’s
            // border box. Its content height stays the same as the editor grows.
            size.observe(body, { box: 'border-box' });
            return () => size.disconnect();
          });
        } else delete e.dataset.anchor;
      }),
    contentMargins: (v: Value<string | number>) => {
      const px = $v(v);
      e.style.padding = typeof px === 'number' ? `${px}px` : `var(--space-${px}, ${px})`;
    },
    // `.contentMaxWidth(664)`: the rows' widest, each centred in the list (a chat's reading column). Without it a row is as wide as the
    // list, the column the screen gives it: a grid of media spans a wide page.
    contentMaxWidth: (v: Value<string | number>) =>
      bind(v, (width) => {
        const css = width === 'none' ? undefined : length(width);
        if (css === undefined) e.style.removeProperty('--bl-vlist-column');
        else e.style.setProperty('--bl-vlist-column', css);
      }),
    // `.scrollPosition(id: $current)`: the row whose id is written there scrolls to the top, then `none` is written back, so
    // writing the same id again scrolls again; an id no row has yet waits for the rows. A paging list's binding goes both ways, as
    // SwiftUI's and Android's pager's do: the page the list settles on is written there, and an id written that is not that page is
    // scrolled to.
    scrollPosition: (
      position: Value<{
        readonly id: readonly [Value<unknown>, (id: unknown) => unknown];
      }>,
    ) => {
      const [current, write] = $v(position).id;
      let shown = false;
      // The page the list last settled on or scrolled to: a write of it back is the list's own.
      let settled: string | null = null;
      const seek = () => {
        const id = $v(current);
        if (id == null || id === 'none') return;
        if (paging && String(id) === settled) return;
        const target = [...body.querySelectorAll<HTMLElement>('[data-bl-id]')].find(
          (n) => n.dataset.blId === String(id),
        );
        if (!target) return;
        if (paging) settled = String(id);
        // Rows off screen are `content-visibility: auto` and only estimated until they are seen, so the place moves as the rows near it are laid out:
        // go there, and again over the next frames until it holds. The first time the list is shown it goes there at once, not by a long scroll.
        // The browser finds the place (`scrollIntoView` honours the row's scroll margin: the room of a toolbar, `nodes.css`) in whichever scroller holds it.
        const go = (behavior: ScrollBehavior) =>
          target.scrollIntoView({ block: 'start', behavior });
        go(shown ? 'smooth' : 'auto');
        shown = true;
        holdRow(target, go);
        if (!paging) void write(null);
      };
      bind(current, seek);
      const waiting = new MutationObserver(seek);
      waiting.observe(body, { childList: true, subtree: true });
      onCleanup(() => waiting.disconnect());
      // The page in front (`fronts`, the row across the scroller's middle) is written back.
      fronts.push((row) => {
        const id = row.dataset.blId;
        if (id === undefined || id === settled) return;
        settled = id;
        void write(names.has(row) ? names.get(row) : id);
      });
    },
    // What the list keeps of a host's: where it restores to, whether it grows in a screen, and its edges.
    contentGrows: () => {},
    itemType: () => {},
    columns: () => {},
    itemLayout: () => {},
    // `.refreshable({ refreshing, onRefresh, onPull })`: the list's pull, a finger or a trackpad past the top of its scroller (`refresh.ts`);
    // the app's own view shows it with `onPull`, else the standard disc, held at the chrome's foot.
    refreshable: (v: Value<RefreshValue | null | undefined>) => pullToRefresh(e, scroller, v),
    stickyIndices: (v: Value<readonly number[] | undefined>) => {
      pinned = v;
    },
    // `.restorationKey("feed")` is `modifiers.ts`'s: any scroller is kept by key (`scroll-restoration.ts`).
    restorationKey: () => {},
    // `.headerFitsContent()`: the header is its content's height and the list's width, its container neither growing nor shrinking and stretched
    // across (`nodes.css`), so the row after it (a sticky one) starts under it.
    headerFitsContent: () => header.setAttribute('data-fits-content', ''),
    tuning: () => {},
    screen: () => {},
    scrollbar: (v: Value<string>) =>
      bind(v, (mode) => e.setAttribute('data-scrollbar', String(mode))),
    // A paging list is a screen's pages in the flow of whatever scrolls the screen (`nodes.css`): while it is in the page, that scroller snaps a page at a time.
    scrollTargetBehavior: (v: Value<string>) => {
      bind(v, (mode) => {
        paging = mode === 'paging';
        e.toggleAttribute('data-paging', paging);
      });
      whenPlaced((root) => {
        if (!paging) return () => {};
        const release = holdPaging(root ?? page(), e);
        // The videos of the pages beside the front get ready (`warmNearFront`).
        const warm = warmNearFront(body);
        // The page in front is the one across the middle of the scroller the screen is in (the window, a pane, a sheet's body), as the old kit's
        // pager rounded its offset to a page: the browser says when a row crosses that line (an observer whose root is the scroller narrowed to
        // its middle), so nothing is read while the page scrolls. It is told once the scroll comes to rest on it (`scrollend`: the finger
        // lifted and the snap done), as Android's pager tells its settled page: the pages' players change (the one that plays, the warm ones
        // beside it) after the swipe, never in a frame of it.
        if (typeof IntersectionObserver !== 'undefined') {
          const target: EventTarget = root ?? e.ownerDocument;
          const view = e.ownerDocument.defaultView;
          let crossed: HTMLElement | null = null;
          let told: HTMLElement | null = null;
          let scrolling = false;
          let rest: ReturnType<typeof setTimeout> | undefined;
          const tell = () => {
            const row = crossed;
            if (!row || row === told || row.parentElement !== body) return;
            told = row;
            warm.front(row);
            for (const hear of fronts) hear(row);
          };
          const settled = () => {
            scrolling = false;
            clearTimeout(rest);
            tell();
          };
          // Where the browser does not say when a scroll ends, it has ended once no scroll has come for a moment.
          const endless = !view || !('onscrollend' in view);
          const moved = () => {
            scrolling = true;
            if (endless) {
              clearTimeout(rest);
              rest = setTimeout(settled, PAGE_REST_MS);
            }
          };
          target.addEventListener('scroll', moved, { passive: true });
          target.addEventListener('scrollend', settled);
          front = new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const row = entry.target as HTMLElement;
                if (!entry.isIntersecting || row.parentElement !== body) continue;
                crossed = row;
                // At rest already (the first page, a row put across the middle with no scroll): told at once.
                if (!scrolling) tell();
              }
            },
            { root, rootMargin: '-50% 0px -50% 0px' },
          );
          for (const row of body.children) front.observe(row);
          return () => {
            front?.disconnect();
            front = undefined;
            target.removeEventListener('scroll', moved);
            target.removeEventListener('scrollend', settled);
            clearTimeout(rest);
            release();
            warm.stop();
          };
        }
        return () => {
          release();
          warm.stop();
        };
      });
    },
    scrollDismissesKeyboard: () => {},
    keyboardTaps: () => {},
    // `.keyboardNavigation(.rows)`: j/k, and ↓/↑ from a row, move the focus row by row; Enter opens the row (`list-keys.ts`).
    keyboardNavigation: (v: Value<string>) =>
      bind(v, (mode) => {
        keys?.stop();
        keys = undefined;
        if (mode !== 'rows') return;
        const started = keyboardRows({
          list: e,
          body,
          draw: (row) => rows.get(row)?.draw(),
        });
        keys = started;
        for (const row of rows.keys()) started.drawn(row as HTMLElement);
        onCleanup(() => {
          started.stop();
          if (keys === started) keys = undefined;
        });
      }),
  };
  return e;
}
