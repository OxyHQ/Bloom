import { useLayoutEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { useScreenViewport } from '../screen/context';
import { deckPhase, stackMotion, unfoldAt, wheelTarget } from './motion';
import type { SuggestionStackProps } from './types';

// A sheet's opening transform changes its paint bounds, not its scroll geometry.
// The viewport need not be an offset parent (position: static on the web).
function layoutTop(node: HTMLElement) {
  let top = 0;
  let current: HTMLElement | null = node;
  while (current) {
    top += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  return top;
}

/** The scroll timeline paints the opening. React only changes state at an interaction boundary. */
export function useStackScroll(
  { embedded, items, onReadingChange }: SuggestionStackProps,
  inset: number,
  foot: number,
) {
  const viewport = useScreenViewport();
  const owner = embedded ? 'embedded' : (viewport?.kind ?? 'document');
  const scrollRef = embedded ? null : viewport?.scrollRef;
  const active = embedded || viewport?.active !== false;
  const reduced = usePrefersReducedMotion();
  const deck = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const firstDetail = useRef<HTMLDivElement>(null);
  const readingListener = useRef(onReadingChange);
  const move = useRef<(open: boolean) => void>(undefined);
  const [open, setOpen] = useState(false);
  const [focusOnReveal, setFocusOnReveal] = useState(false);
  const first = items[0]?.id;

  useLayoutEffect(() => {
    readingListener.current = onReadingChange;
  }, [onReadingChange]);

  useLayoutEffect(() => {
    const root = deck.current;
    const cards = stage.current;
    const detail = firstDetail.current;
    if (!root || !cards || !detail || !active || first === undefined) return;
    const doc = root.ownerDocument;
    const box =
      owner === 'embedded'
        ? root
        : owner === 'element'
          ? ((scrollRef?.current as HTMLElement | null) ??
            root.closest<HTMLElement>('[data-bloom-screen-viewport="element"]'))
          : null;
    const scroller = box ?? doc.documentElement;
    const events = box ?? doc;
    // Bind just the nearest Screen. A nested sheet must never claim its parent page.
    scroller.setAttribute('data-bloom-suggestion-scroll', '');
    let requested = false;
    let expanded: boolean | undefined;
    let reading = false;
    let stop = 0;
    let unfold = 0;
    let coverTop = 0;
    let viewportHeight = 0;
    let readingOffset = 0;
    let gliding = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const land = () => {
      gliding = false;
      clearTimeout(timer);
    };
    const scroll = () => {
      // CSS snap can move before ResizeObserver reports the new viewport.
      // A resized viewport's offset belongs to the next measurement.
      if (viewportHeight !== scroller.clientHeight) return;
      const y = scroller.scrollTop;
      readingOffset = Math.max(0, y - stop);
      const phase = deckPhase(y, stop, unfoldAt(y, unfold, reduced));
      const next = phase >= 2;
      if (expanded !== next) {
        expanded = next;
        setOpen(expanded);
        if (!expanded) setFocusOnReveal(false);
      }
      if (phase === 3 && requested) {
        requested = false;
        setFocusOnReveal(true);
      }
      const past = y > coverTop;
      if (reading !== past) {
        reading = past;
        readingListener.current?.(reading);
      }
    };
    const heading = root.querySelector<HTMLElement>('.bl-suggestion-heading');
    const measure = () => {
      const previous = stop;
      // Screen has already measured both bars. Use the remaining space, which
      // can be much shorter than a sheet's viewport while the keyboard is up.
      viewportHeight = scroller.clientHeight;
      const room = viewportHeight - inset - foot;
      root.toggleAttribute('data-compact', room < 218);
      const height = detail.offsetHeight;
      const cover = parseFloat(getComputedStyle(cards).getPropertyValue('--deck-cover')) || 72;
      if (heading) {
        const title =
          heading.offsetHeight + (parseFloat(getComputedStyle(heading).marginBottom) || 0);
        root.style.setProperty('--deck-size', `${title + cover + 12}px`);
      }
      coverTop = layoutTop(cards) - layoutTop(scroller);
      const clearance = parseFloat(getComputedStyle(cards).scrollMarginTop) || inset + 16;
      ({ stop, unfold } = stackMotion(coverTop, clearance, height, cover));
      // A short list can end a fraction before its snap due to per-element rounding.
      const end = scroller.scrollHeight - viewportHeight;
      if (end > 0 && stop > end) {
        stop = end;
        unfold = Math.min(stop, unfold);
      }
      root.style.setProperty('--deck-opening', `${unfold}px`);
      if (expanded && previous && Math.abs(previous - stop) > 1 && !gliding) {
        // Preserve the same line, even if the browser has already snapped.
        scroller.scrollTop = stop + readingOffset;
      }
      scroll();
    };
    const glide = (top: number) => {
      land();
      if (!reduced) {
        gliding = true;
        // A zero-distance or interrupted smooth scroll may have no scrollend.
        timer = setTimeout(land, 700);
      }
      scroller.scrollTo({ top, behavior: reduced ? 'instant' : 'smooth' });
    };
    const wheel = (event: WheelEvent) => {
      if (
        event.ctrlKey ||
        event.defaultPrevented ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
      )
        return;
      const next = wheelTarget(scroller.scrollTop, event.deltaY, stop);
      if (next === null && !gliding) return;
      event.preventDefault();
      if (!gliding && next !== null) glide(next);
    };
    move.current = (opening) => {
      if (opening) measure();
      requested = opening;
      if (!opening) setFocusOnReveal(false);
      glide(opening ? stop : 0);
    };
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    resize?.observe(scroller);
    if (heading) resize?.observe(heading);
    resize?.observe(cards);
    resize?.observe(detail);
    measure();
    events.addEventListener('scroll', scroll, { passive: true });
    events.addEventListener('scrollend', land);
    root.addEventListener('wheel', wheel, { passive: false });
    return () => {
      land();
      move.current = undefined;
      events.removeEventListener('scroll', scroll);
      events.removeEventListener('scrollend', land);
      root.removeEventListener('wheel', wheel);
      resize?.disconnect();
      scroller.removeAttribute('data-bloom-suggestion-scroll');
      if (reading) readingListener.current?.(false);
    };
  }, [active, owner, scrollRef, reduced, inset, foot, first]);

  useLayoutEffect(() => {
    const detail = firstDetail.current;
    if (!focusOnReveal || !open || !detail) return;
    // A tall first card can put its action outside the viewport. Keep its title in view.
    const ownerBox = detail.closest<HTMLElement>('[data-bloom-suggestion-scroll]');
    const action = detail.querySelector<HTMLElement>(
      'button:enabled,[role="button"]:not([aria-disabled="true"])',
    );
    const heading = detail.querySelector<HTMLElement>('h2,[role="heading"]');
    const reserved = parseFloat(deck.current?.style.getPropertyValue('--deck-foot') || '0');
    const bottom =
      ownerBox && ownerBox !== detail.ownerDocument.documentElement
        ? ownerBox.getBoundingClientRect().bottom
        : window.innerHeight;
    const target =
      action && action.getBoundingClientRect().bottom <= bottom - reserved
        ? action
        : (heading ?? detail);
    if (target !== action) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }, [focusOnReveal, open]);

  return {
    deck,
    stage,
    firstDetail,
    owner,
    open: first !== undefined && open,
    focusOnReveal,
    move,
  };
}
