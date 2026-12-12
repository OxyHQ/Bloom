// The reorder gesture of Bloom's lists on the DOM: the one a Deck's grip (`DeckHandle`) runs, and what any list whose items change places uses to
// show it (`SortableChipRow`). Android's is `ui/Reorder.kt`.
//
// - **A drag** (`dragToReorder`): the item follows the pointer along the list's axis while the others make way, each once, as its centre passes
//   theirs (150 ms); near the edge of the window the page scrolls. Letting go lands the item in its slot, and only then is the new order handed to
//   the list (`commit`), once. Escape, a lost pointer or a resized window put everything back and commit nothing.
// - **A key** (`moveToReorder`): the order is committed at once, and the items that changed places glide from where they were to where they are.
// - **A change of order** (`glideAfter`): what the two above end with, and what a list that commits an order its own way uses: each item that moved
//   is drawn where it was, then glides to its new place. The first and the last places are read once each, never while a gesture runs.
//
// Nothing is laid out by script: the items stay where the list's layout puts them, moved only by a transform for as long as the gesture shows them
// somewhere else, and the order itself is the state's, which draws the list again in it (its rows are moved in place, `core.ts`' `moveRow`, so
// nothing in them is drawn again or loses its scroll).

/** The time an item takes to land in its slot, and the others to make way (the kit's). */
export const REORDER_MS = 150;
const EASING = 'cubic-bezier(.4,0,.2,1)';
/** How near the window's edge a dragged item starts scrolling the page, and the most it scrolls per frame. */
const EDGE = 48;
const EDGE_STEP = 24;

export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A list that can be reordered: its items in order along `axis`, and where a new order goes. */
export interface ReorderList {
  /** The element that holds the items: it is `data-reordering` while a gesture runs (the sheet turns its items' transitions off). */
  readonly host: HTMLElement;
  readonly axis: 'x' | 'y';
  /** The items a gesture can move, in their order. */
  items(): HTMLElement[];
  /** The new place of `item` (an index of `items()`), handed over once, when the gesture ends. */
  commit(item: HTMLElement, to: number): void;
  /** The part of the window the items are seen in along the axis (what stays at the start, a sidebar, ends at `start`): the page scrolls when the
   * pointer is near either end. The whole window when not given. */
  bounds?(): { start: number; end: number };
}

/** An item's box along the list's axis: where it starts and how long it is. */
export interface Span {
  readonly start: number;
  readonly size: number;
}

const spanOf = (axis: 'x' | 'y', r: DOMRect): Span =>
  axis === 'x' ? { start: r.left, size: r.width } : { start: r.top, size: r.height };

const translate = (axis: 'x' | 'y', d: number): string =>
  d === 0 ? '' : axis === 'x' ? `translateX(${d}px)` : `translateY(${d}px)`;

/**
 * Where the item at `from`, carried `offset` along the axis, would land, and how far each of the others moves to make way for it: the slot is the
 * one whose centre is nearest the item's own, and the items between its place and that slot move by its size and the gap after it, towards its
 * place. The dragged item's own shift is `offset`; `landing` is the distance from its place to its slot.
 */
export function reorderPreview(
  spans: readonly Span[],
  from: number,
  offset: number,
): { target: number; shifts: number[]; landing: number } {
  const own = spans[from];
  if (!own) return { target: from, shifts: spans.map(() => 0), landing: 0 };
  const centre = own.start + own.size / 2 + offset;
  let target = from;
  let distance = Number.POSITIVE_INFINITY;
  spans.forEach((s, i) => {
    const d = Math.abs(s.start + s.size / 2 - centre);
    if (d < distance) {
      distance = d;
      target = i;
    }
  });
  // The room the item takes: its size and the gap to its neighbour (the gap is the same between every two items).
  const next = spans[from + 1] ?? spans[from - 1];
  const gap = next
    ? next.start > own.start
      ? next.start - (own.start + own.size)
      : own.start - (next.start + next.size)
    : 0;
  const room = own.size + Math.max(0, gap);
  const shifts = spans.map((_, i) => {
    if (i === from) return offset;
    if (from < target && i > from && i <= target) return -room;
    if (from > target && i >= target && i < from) return room;
    return 0;
  });
  const slot = spans[target]!;
  const landing =
    target > from ? slot.start + slot.size - (own.start + own.size) : slot.start - own.start;
  return { target, shifts, landing };
}

/**
 * Commits a change of order and glides each item that moved from where it was to where it is: `change` makes it (the state's move, drawn in a
 * microtask), and in the frame after, before anything is painted, each item still in the list is drawn at its old place and glides to its new one.
 * `from` gives an item's old box when it is not where it is laid out (an item a drag left under the pointer).
 */
export function glideAfter(
  list: Pick<ReorderList, 'items' | 'axis'>,
  change: () => void,
  from?: Map<HTMLElement, DOMRect>,
): void {
  const before = new Map<HTMLElement, DOMRect>();
  for (const item of list.items())
    before.set(item, from?.get(item) ?? item.getBoundingClientRect());
  change();
  if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(() => {
    for (const item of list.items()) {
      const was = before.get(item);
      if (!was || typeof item.animate !== 'function') continue;
      const now = item.getBoundingClientRect();
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      item.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: REORDER_MS,
        easing: EASING,
      });
    }
  });
}

/** Moves `item` to place `to` of the list at once (a key), its neighbours gliding into their new places. */
export function moveToReorder(list: ReorderList, item: HTMLElement, to: number): boolean {
  const items = list.items();
  const from = items.indexOf(item);
  const next = Math.min(items.length - 1, Math.max(0, to));
  if (from < 0 || next === from) return false;
  // The list's own transitions stay off until the new order is styled (an item that becomes the first, and loses its start margin, does not slide).
  list.host.setAttribute('data-reordering', '');
  glideAfter(list, () => list.commit(item, next));
  requestAnimationFrame(() =>
    requestAnimationFrame(() => list.host.removeAttribute('data-reordering')),
  );
  return true;
}

/** The element that scrolls the page. */
const pageScroller = (): Element => document.scrollingElement ?? document.documentElement;

/**
 * Starts a drag of `item` from the press `down` on `handle` (which captures the pointer). Returns false when there is nothing to drag (a secondary
 * button, one item). `onEnd` hears the drag end, `moved` whether an order was committed.
 */
export function dragToReorder(
  list: ReorderList,
  item: HTMLElement,
  handle: HTMLElement,
  down: PointerEvent,
  onEnd?: (moved: boolean) => void,
): boolean {
  const items = list.items();
  const from = items.indexOf(item);
  if (down.button !== 0 || !down.isPrimary || from < 0 || items.length < 2) return false;
  down.preventDefault();
  try {
    handle.setPointerCapture(down.pointerId);
  } catch {
    // A synthetic pointer has nothing to capture.
  }
  const { axis, host } = list;
  const client = (e: { clientX: number; clientY: number }) =>
    axis === 'x' ? e.clientX : e.clientY;
  const page = pageScroller();
  const scrolled = () => (axis === 'x' ? page.scrollLeft : page.scrollTop);
  const spans = items.map((i) => spanOf(axis, i.getBoundingClientRect()));
  const start = client(down);
  const startScroll = scrolled();
  const reduced = prefersReducedMotion();
  let last = start;
  let target = from;
  let frame = 0;
  let landingAnimation: Animation | undefined;
  let finished = false;

  host.setAttribute('data-reordering', '');
  item.setAttribute('data-reorder-dragging', '');
  for (const i of items)
    i.style.transition = i === item || reduced ? 'none' : `transform ${REORDER_MS}ms ease`;

  const show = () => {
    const preview = reorderPreview(spans, from, last - start + (scrolled() - startScroll));
    target = preview.target;
    items.forEach((i, n) => {
      i.style.transform = translate(axis, preview.shifts[n]!);
    });
    return preview;
  };
  // Near the window's edge the page scrolls, and the item stays under the pointer.
  const follow = () => {
    const seen = list.bounds?.() ?? {
      start: 0,
      end:
        axis === 'x' ? document.documentElement.clientWidth : document.documentElement.clientHeight,
    };
    const step =
      last - seen.start < EDGE
        ? -Math.min(EDGE_STEP, (seen.start + EDGE - last) / 2)
        : seen.end - last < EDGE
          ? Math.min(EDGE_STEP, (last - seen.end + EDGE) / 2)
          : 0;
    if (step !== 0) {
      page.scrollBy(
        axis === 'x' ? { left: step, behavior: 'instant' } : { top: step, behavior: 'instant' },
      );
      show();
    }
    frame = requestAnimationFrame(follow);
  };
  frame = requestAnimationFrame(follow);

  /** The items as the list lays them out again: no transform, their own transitions back two frames later (after the new order is styled). */
  const release = () => {
    cancelAnimationFrame(frame);
    landingAnimation?.cancel();
    for (const i of items) {
      i.style.transform = '';
      i.style.transition = '';
    }
    item.removeAttribute('data-reorder-dragging');
    requestAnimationFrame(() =>
      requestAnimationFrame(() => host.removeAttribute('data-reordering')),
    );
  };
  const detach = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', up);
    handle.removeEventListener('pointercancel', cancel);
    handle.removeEventListener('lostpointercapture', cancel);
    window.removeEventListener('keydown', escape, true);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('resize', cancel);
  };
  const end = (commit: boolean) => {
    if (finished) return;
    finished = true;
    detach();
    if (!commit || target === from) {
      release();
      onEnd?.(false);
      return;
    }
    // It lands in its slot; then the order is the state's, drawn in the same frame the transforms come off.
    const { landing } = show();
    const done = () => {
      list.commit(item, target);
      release();
      onEnd?.(true);
    };
    const offset = last - start + (scrolled() - startScroll);
    if (reduced || typeof item.animate !== 'function' || Math.abs(landing - offset) < 0.5)
      return done();
    item.style.transform = translate(axis, landing);
    landingAnimation = item.animate(
      [
        { transform: translate(axis, offset) || 'none' },
        { transform: translate(axis, landing) || 'none' },
      ],
      { duration: REORDER_MS, easing: EASING },
    );
    landingAnimation.finished.then(done, done);
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== down.pointerId) return;
    last = client(event);
    show();
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId === down.pointerId) end(true);
  };
  const cancel = () => end(false);
  const escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    end(false);
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', cancel);
  handle.addEventListener('lostpointercapture', cancel);
  window.addEventListener('keydown', escape, true);
  window.addEventListener('blur', cancel);
  window.addEventListener('resize', cancel);
  return true;
}
