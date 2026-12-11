// A sheet's drag. The body keeps its native scrolling; a downward gesture at its top moves the sheet.
//
// With detents (`rests`, `sheet-detents.ts`) the sheet also moves up, between its rests: below the tallest a vertical drag anywhere
// moves it (the content's own vertical pan is off there, `dialog.css`), and a drag that reaches the tallest goes on as the content's
// scroll (the hand-off). A flick settles on the next rest its way (down past the smallest closes the sheet); a slow release on the
// nearest rest, or closes the sheet below half the smallest. A frame of the drag writes one property (`--bl-sheet-y`, which
// restyles the panel alone) and reads nothing.

import type { SheetRests } from './sheet-detents';

/** A release faster than this (pixels a second) is a flick: the sheet goes on to its next rest that way. */
const FLICK = 500;
/** A pull past the tallest rest with nothing to scroll follows the finger at this share. */
const OVERDRAG = 0.3;

/** What a press on the toolbar is not a drag of: its controls. */
const CONTROL =
  'button, a, input, textarea, select, [role="button"], [role="link"], [contenteditable="true"]';

/**
 * `grabber` is the sheet's grabber, the top row of its header (`sheet.ts`): the header (the sheet's toolbar and the toolbar of the screen it holds,
 * `.bl-sheet-toolbar` and `[data-sheet-header]`) is the sheet's handle (a drag on it moves the sheet whatever the body has scrolled, and up to a
 * taller rest), except its controls.
 */
export function installSheetDrag(
  panel: HTMLElement,
  grabber: HTMLElement,
  disabled: () => boolean,
  dismiss: () => void,
  rests?: SheetRests,
) {
  const win = panel.ownerDocument.defaultView!;
  const events = new win.AbortController();
  const signal = events.signal;
  let gesture:
    | {
        x: number;
        y: number;
        lastY: number;
        lastTime: number;
        velocity: number;
        claimed: boolean;
        /** Detents: the rest the drag began at, the panel's height then, and the scroller a drag past the tallest hands off to. */
        rest: number;
        track: number;
        /** Whether an upward drag is the sheet's: it has a taller rest to reach, or it began on the header. */
        up: boolean;
        scroller: Element | null;
        scrollFrom: number;
        /** How far the scroller can go on from where the drag found it (read once, when the drag is claimed). */
        scrollRoom: number;
        /** Where the panel is drawn now, down from the top of the window's room (`--bl-sheet-y`). */
        drawn: number;
      }
    | undefined;
  let offset = 0;
  let suppressClick = false;
  /** Whether `target` is on the sheet's header (its grabber, its toolbars), off its controls. */
  const onHandle = (target: Element) => {
    if (target === grabber) return true;
    const header = target.closest('.bl-sheet-toolbar, [data-sheet-header]');
    return !!header && panel.contains(header) && !target.closest(CONTROL);
  };

  /** The nearest scroller from `target` up to the panel, or the panel's body. */
  function scrollerOf(target: Element): Element | null {
    for (let el: Element | null = target; el && el !== panel; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 1) {
        const overflow = win.getComputedStyle(el).overflowY;
        if (overflow === 'auto' || overflow === 'scroll') return el;
      }
    }
    return panel.querySelector('.bl-dialog-body');
  }

  function begin(target: EventTarget | null, x: number, y: number, time: number) {
    gesture = undefined;
    suppressClick = false;
    if (disabled() && !rests) return;
    if (!(target instanceof win.Element)) return;
    if (target.closest('input, textarea, select, [contenteditable="true"], [role="slider"]'))
      return;
    const heights = rests?.heights() ?? [];
    const index = rests?.index() ?? 0;
    // Below the tallest rest the content does not scroll: the drag is the sheet's wherever it starts.
    const belowTop = !!rests && index < heights.length - 1;
    if (!belowTop) {
      for (let el: Element | null = target; el && el !== panel; el = el.parentElement) {
        if (el.scrollTop > 1 && !onHandle(target)) return;
      }
    }
    const track = rests?.track() ?? 0;
    const rest = heights[index] ?? 0;
    gesture = {
      x,
      y,
      lastY: y,
      lastTime: time,
      velocity: 0,
      claimed: false,
      rest,
      track,
      up: belowTop || (heights.length > 1 && onHandle(target)),
      scroller: rests ? scrollerOf(target) : null,
      scrollFrom: 0,
      scrollRoom: 0,
      drawn: track - rest,
    };
  }

  /** Where the panel is drawn for `offset` (down from its rest, in pixels). */
  function place(pan: NonNullable<typeof gesture>) {
    if (!rests) {
      panel.style.translate = `0 ${offset}px`;
      return;
    }
    // Above the tallest rest: the content scrolls on, or the sheet follows at a share when there is nothing to scroll.
    const top = -(pan.track - pan.rest);
    let y = offset;
    if (y < top) {
      const past = top - y;
      const scroller = pan.scroller;
      const room = pan.scrollRoom;
      if (scroller && room > 0) {
        scroller.scrollTop = pan.scrollFrom + Math.min(room, past);
        y = top - Math.max(0, past - room) * OVERDRAG;
      } else {
        y = top - past * OVERDRAG;
      }
    }
    pan.drawn = pan.track - pan.rest + y;
    panel.style.setProperty('--bl-sheet-y', `${pan.drawn}px`);
  }

  function move(x: number, y: number, time: number) {
    if (!gesture) return false;
    const dy = y - gesture.y;
    if (!gesture.claimed) {
      if (Math.max(Math.abs(x - gesture.x), Math.abs(dy)) < 6) return false;
      const vertical = Math.abs(dy) > Math.abs(x - gesture.x);
      // Up moves the sheet only where it has a taller rest to reach (or from the header); down, always.
      if (!vertical || (dy < 0 && !gesture.up)) {
        gesture = undefined;
        return false;
      }
      gesture.claimed = true;
      const scroller = gesture.scroller;
      gesture.scrollFrom = scroller?.scrollTop ?? 0;
      gesture.scrollRoom = scroller
        ? scroller.scrollHeight - scroller.clientHeight - gesture.scrollFrom
        : 0;
      panel.dataset.dragging = '';
    }
    const dt = time - gesture.lastTime;
    if (dt > 0) gesture.velocity = ((y - gesture.lastY) * 1000) / dt;
    gesture.lastY = y;
    gesture.lastTime = time;
    offset = rests ? dy : Math.max(0, dy);
    place(gesture);
    return true;
  }

  function end(cancelled: boolean, time: number) {
    const pan = gesture;
    gesture = undefined;
    if (!pan?.claimed) return;
    const velocity = time - pan.lastTime < 100 ? pan.velocity : 0;
    suppressClick = true;
    delete panel.dataset.dragging;
    if (rests) {
      const heights = rests.heights();
      const from = rests.index();
      offset = 0;
      if (cancelled) return rests.settle(from);
      // How much of the sheet is shown. A flick goes on to the next rest its way (down past the smallest closes the sheet); a slow
      // release settles on the nearest, or closes it below half the smallest.
      const shown = pan.track - pan.drawn;
      const smallest = heights[0] ?? 0;
      let target: number | undefined;
      if (Math.abs(velocity) > FLICK) {
        if (velocity > 0) {
          for (let i = heights.length - 1; i >= 0; i--)
            if (heights[i]! < shown - 1) {
              target = i;
              break;
            }
        } else {
          target = heights.findIndex((h) => h > shown + 1);
          if (target < 0) target = heights.length - 1;
        }
      } else if (shown >= smallest / 2) {
        target = 0;
        for (let i = 1; i < heights.length; i++) {
          if (Math.abs(heights[i]! - shown) < Math.abs(heights[target]! - shown)) target = i;
        }
      }
      if (target === undefined) {
        if (disabled()) return rests.settle(0);
        // Back to where it was while it leaves (or stays, when its owner keeps it open).
        rests.settle(from);
        dismiss();
        return;
      }
      rests.settle(target);
      return;
    }
    const close =
      !cancelled &&
      (velocity > 900 || (velocity > -300 && offset > Math.min(140, panel.offsetHeight * 0.25)));
    panel.style.removeProperty('translate');
    offset = 0;
    if (close && !disabled()) dismiss();
  }

  panel.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'touch' && e.button === 0 && e.isPrimary)
        begin(e.target, e.clientX, e.clientY, e.timeStamp);
    },
    { signal },
  );
  win.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'touch' && e.isPrimary && move(e.clientX, e.clientY, e.timeStamp)) {
        if (!panel.hasPointerCapture(e.pointerId)) panel.setPointerCapture(e.pointerId);
        e.preventDefault();
      }
    },
    { signal },
  );
  win.addEventListener(
    'pointerup',
    (e) => {
      if (e.pointerType !== 'touch' && e.isPrimary) end(false, e.timeStamp);
    },
    { signal },
  );
  win.addEventListener(
    'pointercancel',
    (e) => {
      if (e.pointerType !== 'touch') end(true, e.timeStamp);
    },
    { signal },
  );
  panel.addEventListener(
    'touchstart',
    (e) => {
      const touch = e.touches[0];
      if (e.touches.length === 1 && touch)
        begin(e.target, touch.clientX, touch.clientY, e.timeStamp);
      else end(true, e.timeStamp);
    },
    { signal, passive: true },
  );
  panel.addEventListener(
    'touchmove',
    (e) => {
      const touch = e.touches[0];
      if (touch && e.cancelable && move(touch.clientX, touch.clientY, e.timeStamp))
        e.preventDefault();
    },
    { signal, passive: false },
  );
  panel.addEventListener('touchend', (e) => end(false, e.timeStamp), { signal });
  panel.addEventListener('touchcancel', (e) => end(true, e.timeStamp), { signal });
  panel.addEventListener(
    'click',
    (e) => {
      if (!suppressClick || e.detail === 0) return;
      suppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true, signal },
  );
  // A press on the grabber of a sheet with detents moves it to its next rest, the tallest back to the smallest (UIKit's grabber).
  if (rests)
    grabber.addEventListener(
      'click',
      () => {
        const count = rests.heights().length;
        if (count > 1) rests.settle((rests.index() + 1) % count);
      },
      { signal },
    );
  return () => events.abort();
}
