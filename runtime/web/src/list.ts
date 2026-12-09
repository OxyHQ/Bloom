// `VirtualList(items) { row in … }` on the DOM (ADR 0004): the rows of a list, kept by their key as `for` keeps
// them (`$each`), in a column that scrolls. The browser does the virtualising: every row is `content-visibility:
// auto`, so one off screen is neither laid out nor painted, and `.estimatedItemSize` is the size it holds until
// it is seen. `.headerContent`, `.footerContent` and `.emptyState` are views at the list's ends; `.onEndReached`
// runs once each time the scroll reaches the end of a list that has grown since.

import { $each, bind, type Child, el, insert, type Node } from './core';
import type { BloomElement } from './nodes';
import { watchDock } from './dock';
import { marksAncestors } from './marks';
import { length } from './modifiers';
import {
  $derive,
  $signal,
  $v,
  effect,
  type Getter,
  onCleanup,
  untrack,
  type Value,
  callback,
} from './reactive';

/** What a row closure is given: its item and its place in the list. */
export interface ListRow<T> {
  readonly item: T;
  readonly index: number;
}

/** How near the end counts as reaching it, in px. */
const END_REACH = 240;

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
  header.hidden = footer.hidden = empty.hidden = true;
  e.append(header, body, empty, footer);
  let key: ((item: T, index: number) => unknown) | undefined;
  let reached: (() => unknown) | undefined;
  let reachedAt = -1;
  // `.scrollTargetBehavior(.paging)`: a row a page of the scroller the screen is in (`nodes.css`), and `.scrollPosition(id:)` both ways.
  let paging = false;
  // While a paging list is in the page: what tells it the page in front (the row across its scroller's middle), each row as it is built, and
  // who hears it (`.scrollPosition(id:)`'s writer, the warm pages beside it).
  let front: IntersectionObserver | undefined;
  const fronts: ((row: HTMLElement) => void)[] = [];
  // `.stickyIndices`: the rows held at the chrome's foot as the page scrolls (`FlashList`'s `stickyHeaderIndices`).
  let pinned: Value<readonly number[] | undefined>;
  // The rows start once the node's own chain has been applied (its `.itemKey` is read when a row is first kept), a
  // microtask after it is built.
  const [started, start] = $signal(false);
  queueMicrotask(() => start(true));
  const list = () => (started() ? ($v(items) ?? []) : []);
  // A row is built once for its key: it reads its item and index as they are then, so a move redraws nothing.
  // Each row sits in its own block, named by its item's `id` (an `Identifiable`'s) or its key: `.scrollPosition(id:)` finds the row there, a row
  // that draws nothing (a chat's tail) is still a place to scroll to, and a row that is a view with no box of its own (a context menu's) has one.
  // Each row's name as the app gave it (a number stays a number): what a paging list writes back to `.scrollPosition(id:)`.
  const names = new WeakMap<HTMLElement, unknown>();
  const build = (item: Getter<T>, index: Getter<number>): Node => {
    const slot = el('div', 'bl-vlist-row');
    const value = untrack(() => item());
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
    const held =
      pinned === undefined ? undefined : $derive(() => ($v(pinned) ?? []).includes(index()));
    insert(
      slot,
      untrack(() => row({ item: value, index: untrack(() => index()) })),
    );
    // A pinned row is `display: contents` (`data-pinned`): the row's own content is what sticks (`data-sticky`), and the mark that docks the toolbar is its sibling in the flow,
    // at the place the content has before it is held: a mark inside the sticky box would stick with it, and a view timeline never sees it leave.
    if (!held) return slot;
    effect(() => {
      if (!held()) return;
      const content = untrack(() => slot.firstElementChild);
      slot.setAttribute('data-pinned', '');
      content?.setAttribute('data-sticky', 'top');
      const unmark = watchDock(slot);
      onCleanup(() => {
        unmark();
        // A content another list holds now (a strip a screen hands to each of its kept tabs) is that list's to pin: it keeps its mark.
        if (content?.parentElement === slot) content.removeAttribute('data-sticky');
        slot.removeAttribute('data-pinned');
      });
    });
    return slot;
  };
  insert(body, $each(list, build, (item, index) => (key ? key(item(), index()) : item())) as Child);
  // The empty state shows while there are no rows.
  const toggleEmpty = () => {
    // Read outside whatever is building the list: a list made inside a reactive child (a screen drawn by a member function) would otherwise
    // depend on its own `started`, and rebuild itself for ever.
    const none = untrack(list).length === 0;
    empty.hidden = !none || empty.childNodes.length === 0;
    body.hidden = none;
  };
  const observe = new MutationObserver(toggleEmpty);
  observe.observe(body, { childList: true });
  toggleEmpty();
  onCleanup(() => observe.disconnect());
  // `.onEndReached`: asked once for each length, when the end comes within reach. The browser says so (an observer on a mark at the foot of the list,
  // `END_REACH` early): the script reads no scroll position or size, and a scroll costs it nothing. Where there is no observer (a test's DOM) it reads them on scroll.
  // The list is in the flow of whatever scrolls its screen (`nodes.css`): the window in the document, a bounded host's pane, a sheet's body; or it scrolls by itself (a list the app gave a height).
  const scroller = (): HTMLElement | null => {
    const doc = e.ownerDocument;
    for (
      let up: HTMLElement | null = e;
      up && up !== doc.body && up !== doc.documentElement;
      up = up.parentElement
    ) {
      if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
    }
    return null;
  };
  const page = () =>
    (e.ownerDocument.scrollingElement ?? e.ownerDocument.documentElement) as HTMLElement;
  const check = (near?: boolean) => {
    if (!reached) return;
    const count = untrack(list).length;
    const box = scroller() ?? page();
    const reaching = near ?? box.scrollHeight - box.scrollTop - box.clientHeight <= END_REACH;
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
        return () => target.removeEventListener('scroll', onScroll);
      }
      const end = new IntersectionObserver(([entry]) => entry && check(entry.isIntersecting), {
        root,
        rootMargin: `0px 0px ${END_REACH}px 0px`,
      });
      end.observe(mark);
      return () => end.disconnect();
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
    itemKey: (k: (item: T, index: number) => unknown) => {
      key = k;
    },
    estimatedItemSize: (v: Value<number>) => e.style.setProperty('--bl-vlist-item', `${$v(v)}px`),
    onEndReached: (action: (() => unknown) | null | undefined) => {
      const first = reached === undefined;
      reached = callback(action);
      if (first) watchEnd();
    },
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
        let frames = 0;
        const settle = () => {
          if (frames++ >= 3) return;
          const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
          const own = scroller();
          const box = own ?? page();
          const top = own ? own.getBoundingClientRect().top : 0;
          const off = Math.abs(target.getBoundingClientRect().top - top - margin);
          const max = box.scrollHeight - box.clientHeight;
          if (off > 1 && box.scrollTop < max - 1) go('auto');
          requestAnimationFrame(settle);
        };
        requestAnimationFrame(settle);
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
    refreshable: () => {},
    stickyIndices: (v: Value<readonly number[] | undefined>) => {
      pinned = v;
    },
    // `.restorationKey("feed")` is `modifiers.ts`'s: any scroller is kept by key (`scroll-restoration.ts`).
    restorationKey: () => {},
    headerFitsContent: () => {},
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
        // its middle), so nothing is read while the page scrolls.
        if (typeof IntersectionObserver !== 'undefined') {
          front = new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const row = entry.target as HTMLElement;
                if (!entry.isIntersecting || row.parentElement !== body) continue;
                warm.front(row);
                for (const hear of fronts) hear(row);
              }
            },
            { root, rootMargin: '-50% 0px -50% 0px' },
          );
          for (const row of body.children) front.observe(row);
        }
        return () => {
          front?.disconnect();
          front = undefined;
          release();
          warm.stop();
        };
      });
    },
    scrollDismissesKeyboard: () => {},
    keyboardTaps: () => {},
  };
  return e;
}
