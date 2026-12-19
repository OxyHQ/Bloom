// A scroll's edges on the DOM: whether there is more to scroll before its start and after its end (`.onScrollOverflow`), a scroll by
// pages (`.scrollPage`), and a view that brings itself into view in the scroll around it (`.scrollsIntoView`). Android's are `Views.kt`'s
// `ScrollOverflow` and `Modifiers.kt`'s `bloomScrollsIntoView`.

import { bind, element, type Node } from './core';
import type { BloomElement } from './nodes';
import { onCleanup, type Value } from './reactive';

/** How much of a scroll's visible length one page moves: three quarters, so the page before stays in sight at its edge. */
export const SCROLL_PAGE_SHARE = 0.75;

/** How far from an edge of its scroll `.scrollsIntoView` keeps a view: a little room, so it is not flush with the edge. */
export const SCROLL_REVEAL_INSET = 16;

/** A scroll's place along its axis: how far it is scrolled, the visible length and the content's. */
export interface ScrollExtent {
  offset: number;
  visible: number;
  content: number;
}

function horizontal(e: HTMLElement): boolean {
  return e.classList.contains('bl-scroll-area-horizontal') || e.classList.contains('bl-chip-row');
}

/** A scroll's extent along its axis. A right-to-left row's offset is negative going to its end; its size is what counts. */
export function scrollExtent(e: HTMLElement): ScrollExtent {
  return horizontal(e)
    ? { offset: Math.abs(e.scrollLeft), visible: e.clientWidth, content: e.scrollWidth }
    : { offset: e.scrollTop, visible: e.clientHeight, content: e.scrollHeight };
}

/** Whether there is more to scroll before the start and after the end (1 px of slack for fractional offsets). */
export function scrollOverflow({ offset, visible, content }: ScrollExtent): {
  before: boolean;
  after: boolean;
} {
  const max = Math.max(0, content - visible);
  return { before: offset > 1, after: offset < max - 1 };
}

/** The distance `pages` pages move (signed, along the axis's logical direction). */
export function scrollPageDistance({ visible }: ScrollExtent, pages: number): number {
  return Math.round(pages * visible * SCROLL_PAGE_SHARE);
}

function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** The sign that takes a horizontal scroll toward its logical end: -1 in a right-to-left row. */
function endward(e: HTMLElement): number {
  return horizontal(e) && getComputedStyle(e).direction === 'rtl' ? -1 : 1;
}

/** Scrolls `e` by `pages` pages, smoothly unless motion is reduced. */
export function scrollByPages(e: HTMLElement, pages: number): void {
  const distance = scrollPageDistance(scrollExtent(e), pages) * endward(e);
  const behavior: ScrollBehavior = reducedMotion() ? 'auto' : 'smooth';
  if (horizontal(e)) e.scrollBy({ left: distance, behavior });
  else e.scrollBy({ top: distance, behavior });
}

/**
 * Tells `tell` whether there is more to scroll before and after, once the scroll is laid out and on each change: as it scrolls, as it or its
 * content resizes, and as its children change.
 */
export function watchScrollOverflow(
  e: HTMLElement,
  tell: (before: boolean, after: boolean) => unknown,
): void {
  let last: string | undefined;
  const check = () => {
    const extent = scrollExtent(e);
    if (extent.visible <= 0) return;
    const { before, after } = scrollOverflow(extent);
    const key = `${before}|${after}`;
    if (key === last) return;
    last = key;
    void tell(before, after);
  };
  e.addEventListener('scroll', check, { passive: true });
  onCleanup(() => e.removeEventListener('scroll', check));
  if (typeof ResizeObserver !== 'undefined') {
    const sizes = new ResizeObserver(check);
    const observeChildren = () => {
      sizes.disconnect();
      sizes.observe(e);
      for (const child of Array.from(e.children)) sizes.observe(child);
    };
    observeChildren();
    const children =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            observeChildren();
            check();
          })
        : undefined;
    children?.observe(e, { childList: true });
    onCleanup(() => {
      sizes.disconnect();
      children?.disconnect();
    });
  }
  const frame =
    globalThis.requestAnimationFrame ?? ((f: FrameRequestCallback) => setTimeout(() => f(0), 0));
  frame(() => check());
}

/** The nearest scroll around `e` (a ScrollArea, a chip row, a page's scroll), if any. */
function scrollAround(e: HTMLElement): HTMLElement | undefined {
  return (
    e.parentElement?.closest<HTMLElement>('.bl-scroll-area, .bl-chip-row, .bl-scroll') ?? undefined
  );
}

/**
 * The offset that brings the span `start`…`end` (in the scroll's content, along its axis) into view with `inset` clear of each edge, or
 * none when it already is. Within `inset` of an end it goes all the way, so no sliver is left to scroll.
 */
export function revealOffset(
  extent: ScrollExtent,
  start: number,
  end: number,
  inset: number,
): number | undefined {
  const { offset, visible, content } = extent;
  if (visible <= 0) return undefined;
  const max = Math.max(0, content - visible);
  let target: number | undefined;
  if (start - inset < offset) target = start - inset;
  else if (end + inset > offset + visible) target = end + inset - visible;
  if (target === undefined) return undefined;
  let clamped = Math.min(Math.max(0, target), max);
  if (clamped > offset && clamped > max - inset) clamped = max;
  if (clamped < offset && clamped < inset) clamped = 0;
  return Math.abs(clamped - offset) < 1 ? undefined : clamped;
}

/** Brings `e` into view in the scroll around it, the least that scroll must move; `smooth` animates unless motion is reduced. */
function reveal(e: HTMLElement, smooth: boolean): void {
  const scroll = scrollAround(e);
  if (!scroll) return;
  const across = horizontal(scroll);
  const box = scroll.getBoundingClientRect();
  const own = e.getBoundingClientRect();
  const extent = scrollExtent(scroll);
  const rtl = across && getComputedStyle(scroll).direction === 'rtl';
  // The view's span in the scroll's content, along its logical direction.
  const start = across
    ? rtl
      ? box.right - own.right + extent.offset
      : own.left - box.left + extent.offset
    : own.top - box.top + extent.offset;
  const length = across ? own.width : own.height;
  const target = revealOffset(extent, start, start + length, SCROLL_REVEAL_INSET);
  if (target === undefined) return;
  const behavior: ScrollBehavior = smooth && !reducedMotion() ? 'smooth' : 'auto';
  if (across) scroll.scrollTo({ left: rtl ? -target : target, behavior });
  else scroll.scrollTo({ top: target, behavior });
}

/**
 * `.scrollsIntoView(on)`: while `on` is true (as the view appears with it, at once, and each time it turns true, smoothly), the scroll around
 * the view brings it into view, the least it must, 16 clear of its edges. Nothing moves while it stays true or is false.
 */
export function m$scrollsIntoView(node: Node, on: Value<boolean>): BloomElement {
  const e = element(node);
  let first = true;
  let was = false;
  bind(on, (now) => {
    const appearing = first;
    first = false;
    const turnedOn = !!now && !was;
    was = !!now;
    if (!turnedOn) return;
    const frame =
      globalThis.requestAnimationFrame ?? ((f: FrameRequestCallback) => setTimeout(() => f(0), 0));
    frame(() => {
      if (e.isConnected) reveal(e, !appearing);
    });
  });
  return e;
}

/** `.scrollPage($pages)` on a scroll: written a number of pages, it scrolls that far, then 0 is written back. */
export function scrollPageRequest(
  e: HTMLElement,
  binding: readonly [Value<number>, (pages: number) => unknown],
): void {
  bind(binding[0], (pages) => {
    const n = Number(pages ?? 0);
    if (!n) return;
    scrollByPages(e, n);
    void binding[1](0);
  });
}
