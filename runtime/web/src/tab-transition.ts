// How `TabContent` (`navigator.ts`) moves from one kept tab to another on the DOM: the switch is at once (the tab leaving is out of the layout and the
// one chosen in its place in the same frame, so a press never waits on a motion), and the tab that comes then fades in from the side it is on (Material's
// shared axis X, its incoming half), so only one tab is ever in the layout (nothing overlaps, nothing is laid out twice, nothing shifts). The views the
// screen built once and hands to every tab (a profile's summary and strip at the head of each tab's list) are the same nodes in both and never move: only
// the parts of a tab beside them do, and never a box that holds one (a transform on it would move it, and break a sticky one). Transforms and opacity
// only, on the compositor; a new choice draws what runs at rest and goes on from there; under reduced motion it is a short fade, no movement.
//
// Where a tab is scrolled to: while the screen's head is in sight the page stays where it is for every tab (the head never jumps); under a pinned strip
// each tab opens with its content at the strip, and a tab shown again comes back where it was left, never above the strip.

/** Material's shared axis: how far the coming tab travels, and how long it takes, in px and ms. */
const TRAVEL = 30;
const IN = 210;
/** Material 3's emphasized decelerate curve. */
const DECELERATE = 'cubic-bezier(0.05, 0.7, 0.1, 1)';

const still = (): boolean =>
  globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const rtl = (): number => (globalThis.document?.documentElement.dir === 'rtl' ? -1 : 1);

/**
 * The parts of `page` that move: the largest boxes that hold none of the views every tab shares (`shared`: a view and everything in it). A box that holds
 * one is gone through, so the views beside it move and it does not.
 */
export function movingParts(page: Element, shared: (part: Element) => boolean): HTMLElement[] {
  const moving: HTMLElement[] = [];
  const visit = (part: Element) => {
    if (shared(part)) return;
    let holds = false;
    for (const inner of part.querySelectorAll('*'))
      if (shared(inner)) {
        holds = true;
        break;
      }
    if (!holds) {
      if (part instanceof HTMLElement && typeof part.animate === 'function') moving.push(part);
    } else for (const child of part.children) visit(child);
  };
  for (const child of page.children) visit(child);
  return moving;
}

/** The coming tab's motion running: what a new choice stops before it goes on. */
export interface TabMotion {
  /** Stops it where it is drawn: what it moved is drawn at rest. */
  stop(): void;
}

/** The tab coming fades in from `side` (1: from the trailing side) to its place. */
export function enterTab(parts: readonly HTMLElement[], side: number): TabMotion {
  const reduced = still();
  const motions = parts.map((part) =>
    part.animate(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { transform: `translateX(${TRAVEL * side * rtl()}px)`, opacity: 0 },
            { transform: 'none', opacity: 1 },
          ],
      { duration: reduced ? 120 : IN, easing: DECELERATE },
    ),
  );
  return { stop: () => motions.forEach((motion) => motion.finish()) };
}

/** What scrolls the tabs: the nearest ancestor of `from` that scrolls, else the page. */
export function scrollerOf(from: Element): HTMLElement {
  const doc = from.ownerDocument;
  for (
    let up = from.parentElement;
    up && up !== doc.body && up !== doc.documentElement;
    up = up.parentElement
  )
    if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
  return (doc.scrollingElement ?? doc.documentElement) as HTMLElement;
}

/**
 * Where `scroller` is scrolled when the strip pinned in `page` docks (its dock mark, `dock.ts`, sits in the flow where the strip is before it is held, and
 * the strip holds `top` px under the scroller's edge); none for a tab with nothing pinned.
 */
export function dockAt(page: Element, scroller: HTMLElement): number | undefined {
  const mark = [...page.querySelectorAll<HTMLElement>('.bl-dock-mark')].find(
    (m) => !m.hidden && m.getClientRects().length > 0,
  );
  if (!mark) return undefined;
  const pinned = mark.nextElementSibling;
  const held = pinned ? Number.parseFloat(getComputedStyle(pinned).top) || 0 : 0;
  const doc = scroller.ownerDocument;
  const edge =
    scroller === (doc.scrollingElement ?? doc.documentElement)
      ? 0
      : scroller.getBoundingClientRect().top;
  return Math.max(
    0,
    Math.round(mark.getBoundingClientRect().top - edge + scroller.scrollTop - held),
  );
}

/** Writes a place at once, whatever the scroller's `scroll-behavior`. */
export function scrollTo(scroller: HTMLElement, top: number): void {
  if (Math.abs(scroller.scrollTop - top) < 1) return;
  if (typeof scroller.scrollTo === 'function')
    scroller.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
  else scroller.scrollTop = top;
}
