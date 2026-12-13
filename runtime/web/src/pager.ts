// `Pager($page) { … }` on the DOM: its pages side by side, each as wide as the pager, one in front, swiped one at a time.
//
// The browser does the paging: the pager is a horizontal scroller with mandatory snapping (`scroll-snap-stop: always`, so one
// fling turns one page), the finger and the momentum are the platform's own, and nothing runs per frame. The binding is the page
// in front, both ways: a swipe that settles on another page writes it, and a page written there is scrolled to (smoothly, at
// once when the pager first lays out or changes size).
//
// `.pageTransition(.cube)` turns the pages as the faces of a cube while they move (each about the edge it shares with its
// neighbour, under the pager's perspective), `.fade` fades them across, `.slide` (the default) only slides. The turn is a
// scroll-driven animation of each page over its own way through the pager (`animation-timeline: view(inline)`), played by the
// compositor; where the browser has no such timelines the pages slide. Under reduced motion a cube fades instead.
//
// A vertical drag is not the pager's (`touch-action: pan-x`), so a presentation's drag to dismiss still has it.
//
// The pages turn, and a turned box is not where it rests: the browser would snap to the turned box. So the snap points are a rail
// of the runtime's own, one mark a page wide for each page, laid along the track under them (`.bl-pager-rail`), and the pages
// themselves do not snap.

import { bind, type Child, el, insert, type Node } from './core';
import { type BloomElement, own } from './nodes';
import {
  $r,
  $v,
  catcherAround,
  context,
  effect,
  onCleanup,
  root,
  untrack,
  type Value,
} from './reactive';

type Selection = readonly [Value<number>, (page: number) => unknown];

/** The page whose leading edge is nearest the pager's: its place among the pages. */
function settledIndex(pager: HTMLElement): number {
  const width = pager.clientWidth;
  if (width <= 0) return 0;
  return Math.round(Math.abs(pager.scrollLeft) / width);
}

function reducedMotion(win: Window | null): boolean {
  return win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** `Pager($page, pages…)`: the pages side by side, the one at `page` in front. */
export function Pager(selection: Selection, ...children: Child[]): BloomElement {
  const pager: BloomElement = el('div', 'bl-pager');
  pager.dataset.transition = 'slide';
  pager.setAttribute('role', 'group');
  pager.setAttribute('aria-roledescription', 'carousel');
  insert(pager, children);
  const rail = el('div', 'bl-pager-rail');
  rail.setAttribute('aria-hidden', 'true');
  pager.appendChild(rail);
  const [page, setPage] = selection;
  const win = pager.ownerDocument.defaultView;
  /** The page the pager shows or is scrolling to. */
  let shown = -1;
  let laidOut = false;

  const pages = (): HTMLElement[] =>
    (Array.from(pager.children) as HTMLElement[]).filter((child) => child !== rail);
  const pageAt = (index: number): HTMLElement | undefined => pages()[index];
  // One snap mark per page, the rail kept last (a page added later is inserted before it).
  const markRail = () => {
    const count = pages().length;
    if (pager.lastElementChild !== rail) pager.appendChild(rail);
    rail.style.width = `${count * 100}%`;
    while (rail.childElementCount < count) rail.appendChild(el('span', 'bl-pager-mark'));
    while (rail.childElementCount > count) rail.lastElementChild?.remove();
  };
  markRail();
  const MutationWatch = win?.MutationObserver;
  if (MutationWatch) {
    const watch = new MutationWatch(markRail);
    watch.observe(pager, { childList: true });
    onCleanup(() => watch.disconnect());
  }

  /** A scroll the pager started itself: its end is not a swipe's. */
  let ownScroll = false;
  const show = (index: number, smooth: boolean) => {
    const target = pageAt(index);
    if (!target || pager.clientWidth <= 0) return;
    shown = index;
    const behavior: ScrollBehavior = smooth && !reducedMotion(win) ? 'smooth' : 'instant';
    // The page's leading edge at the pager's: the browser's own reading of the writing direction.
    const left = target.offsetLeft - (pageAt(0)?.offsetLeft ?? 0);
    if (Math.abs(pager.scrollLeft - left) < 1) return;
    ownScroll = true;
    pager.scrollTo({ left, behavior });
  };

  // A page written to the binding is scrolled to; the first one at once.
  bind(page, (index) => {
    const wanted = Math.max(0, Math.floor(index ?? 0));
    if (wanted === shown) return;
    show(wanted, laidOut);
  });

  // When a swipe settles, the page it settled on is the binding's.
  const settle = () => {
    if (ownScroll) {
      ownScroll = false;
      return;
    }
    const index = settledIndex(pager);
    shown = index;
    if (index !== Math.floor($v(page) ?? 0)) setPage(index);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (win && 'onscrollend' in win) pager.addEventListener('scrollend', settle);
  else
    pager.addEventListener('scroll', () => {
      clearTimeout(timer);
      timer = setTimeout(settle, 120);
    });

  // The first layout shows the binding's page at once, and a new size keeps the page in front (a turned phone).
  const Observer = win?.ResizeObserver;
  if (Observer) {
    const observer = new Observer(() => {
      laidOut = pager.clientWidth > 0;
      show(Math.max(0, Math.floor($v(page) ?? 0)), false);
    });
    observer.observe(pager);
    onCleanup(() => observer.disconnect());
  }
  onCleanup(() => clearTimeout(timer));

  return own(
    pager,
    {
      pageTransition: (value: Value<string>) =>
        bind(value, (name) => {
          pager.dataset.transition = name || 'slide';
        }),
    },
    'pager',
  );
}

/** The pages on each side of the one in front that `PagerPages` draws: the one a turn shows next. */
const NEAR = 1;

/**
 * `Pager($page, count) { index in … }` (Compose's `HorizontalPager(pageCount) { page -> … }`): a page for each index below `count`, side by
 * side as `Pager`'s are, of which the closure draws only the one in front and the one on each side of it (the page a turn shows is ready), each
 * built under its own root when it comes near and let go when it is far again. Every page is the pager's own box (`.bl-pager-page`), which
 * holds a far page's room with nothing in it: a story viewer of fifty people draws three.
 */
export function PagerPages(
  selection: Selection,
  count: Value<number>,
  page: (index: number) => Node,
): BloomElement {
  const pager = Pager(selection);
  const rail = pager.querySelector(':scope > .bl-pager-rail');
  // The pages are built where the pager is: under its environment and its catcher.
  const given = context();
  const catcher = catcherAround() ?? undefined;
  const slots: HTMLElement[] = [];
  const drawn = new Map<number, () => void>();
  const release = (index: number) => {
    drawn.get(index)?.();
    drawn.delete(index);
    slots[index]?.replaceChildren();
  };
  const draw = (index: number) => {
    const slot = slots[index];
    if (!slot || drawn.has(index)) return;
    root(
      (dispose) => {
        // Read where it is drawn, as a view a builder calls is (`$nodes($r(…))`): a page that changes what it draws (a person whose stories
        // came, who was a skeleton) is drawn again.
        insert(
          slot,
          $r(() => page(index)),
        );
        drawn.set(index, dispose);
      },
      true,
      given,
      catcher,
    );
  };
  effect(() => {
    const total = Math.max(0, Math.floor($v(count) ?? 0));
    const [front] = selection;
    const at = Math.max(0, Math.floor($v(front) ?? 0));
    while (slots.length > total) {
      release(slots.length - 1);
      slots.pop()?.remove();
    }
    while (slots.length < total) {
      const slot = el('div', 'bl-pager-page');
      pager.insertBefore(slot, rail);
      slots.push(slot);
    }
    untrack(() => {
      for (const index of [...drawn.keys()]) if (Math.abs(index - at) > NEAR) release(index);
      for (let index = Math.max(0, at - NEAR); index <= Math.min(total - 1, at + NEAR); index++)
        draw(index);
    });
  });
  onCleanup(() => {
    for (const index of [...drawn.keys()]) release(index);
  });
  return pager;
}
