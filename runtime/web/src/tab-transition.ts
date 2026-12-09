// Where `TabContent` (`navigator.ts`) puts a kept tab when it is shown again on the DOM. The switch itself is at once and has no motion: the tab
// leaving is out of the layout and the one chosen in its place in the same frame, and nothing fades or slides, so the head and the strip a screen
// draws in each tab stay as they were and only the tab's own content changes (a motion of the tab moved them too, and the whole screen flickered).
//
// Where a tab is scrolled to: while the screen's head is in sight the page stays where it is for every tab (the head never jumps); under a pinned strip
// each tab opens with its content at the strip, and a tab shown again comes back where it was left, never above the strip.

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
