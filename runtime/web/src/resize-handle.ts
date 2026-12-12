// `ResizeHandle { distance in … }` on the DOM (kit `src/layout/ResizeHandle.tsx`, `resize-handle-css.ts`): the separator between two panes that resizes
// them. It is the room between the two, a flow item of the stack they are in (`.frame(width:)`, the shell's 8 by default), so the panes and the
// handle are laid out by the stack alone; what reaches past that room is its hit strip, drawn inside it.
//
// ```swift
// HStack(spacing: .none) {
//   list.frame(width: width)
//   ResizeHandle { distance in width = start + distance }
//     .onResizeStart { start = width }
//     .onNudge { step in width += step }
//     .label("Resize panes")
//   detail.grow()
// }
// ```
//
// - **The grip** (`.style(.grip)`, the default): a strip `.thickness` deep (20) centred on the room, which shows a 15 by 25 grip (radius 4, a hairline in
//   the border colour on the page's background, three 1 by 13 lines 2 apart in the muted ink) under the pointer, while the keyboard is on it and while it
//   drags (a 150ms fade). The grip follows the pointer along the edge, kept 13 inside its ends.
// - **The pill** (`.style(.pill)`): a split's divider, a 4 by 36 bar (radius 2) centred on the room in the foreground colour, at 32% under the pointer or
//   the keyboard and 55% while it drags, on a strip of the room and 2 of each pane.
// - **A drag** with the primary button (the pointer is captured, so it follows outside the strip) tells the handler the distance from where it started
//   along the inline axis (reversed in a right-to-left page, so a positive distance always widens the pane before it), and once more as it lets go.
//   `.onResizeStart` runs as it starts and `.onResizeEnd` as it ends (or is cancelled).
// - **Keys**: with an `.onNudge`, the handle takes the keyboard's focus; ArrowLeft and ArrowRight (ArrowUp and ArrowDown along `.axis(.horizontal)`)
//   nudge it 16, reversed in a right-to-left page as a drag is.
// - **What it is**: a `separator`, `aria-orientation` its axis (`vertical`, the default, resizes widths), named by `.label` ("Resize panels" by default).

import { bind, el } from './core';
import { space } from './modifiers';
import { type BloomElement, own } from './nodes';
import { callback, onCleanup, type Value } from './reactive';

/** The step of an arrow key, in points (the kit's: no faster with Shift, no Home or End). */
export const NUDGE = 16;
/** The hit strip's depth: the grip's 20, and the pill's room plus 2 of each pane (`RESIZE_HANDLE`). */
const GRIP_THICKNESS = 20;
const PILL_REACH = 2;
/** What the separator is called when the app names it nothing (the kit's `resizePanels`). */
const LABEL = 'Resize panels';

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

/** The grip's strip and its box of three lines (the kit's `DragHandle`), which the Deck's separators draw too. */
export function gripStrip(): HTMLElement {
  const strip = el('span', 'bl-grip-strip');
  const handle = el('span', 'bl-grip');
  for (let i = 0; i < 3; i++) handle.appendChild(el('span', 'bl-grip-line'));
  strip.appendChild(handle);
  return strip;
}

/** While the pointer is over a handle the grip follows it along the edge, kept 13 from its ends (the kit's `--bloom-grip-position`). */
export function followGrip(handle: HTMLElement, axis: () => 'x' | 'y'): void {
  const follow = (event: Event): void => {
    const strip = handle.querySelector<HTMLElement>('.bl-grip-strip');
    if (!strip) return;
    const r = strip.getBoundingClientRect();
    const e = event as PointerEvent;
    const across = axis() === 'y';
    const length = across ? r.width : r.height;
    const at = across ? e.clientX - r.left : e.clientY - r.top;
    strip.style.setProperty('--bl-grip-position', `${clamp(at, 13, Math.max(13, length - 13))}px`);
  };
  handle.addEventListener('pointerenter', () => handle.addEventListener('pointermove', follow));
  handle.addEventListener('pointerleave', () => handle.removeEventListener('pointermove', follow));
}

/** `ResizeHandle(onResize)`: the separator between two panes; `onResize` is told the distance from where the drag started. */
export function ResizeHandle(onResize?: ((distance: number) => unknown) | null): BloomElement {
  const e: BloomElement = el('div', 'bl-resize-handle');
  e.setAttribute('role', 'separator');
  e.setAttribute('aria-orientation', 'vertical');
  e.setAttribute('aria-label', LABEL);
  e.setAttribute('data-style', 'grip');
  const strip = gripStrip();
  const pill = el('span', 'bl-resize-pill');
  strip.appendChild(pill);
  e.appendChild(strip);

  let horizontal = false;
  let pillStyle = false;
  let thickness: string | undefined;
  const resize = callback(onResize);
  let start: (() => unknown) | undefined;
  let end: (() => unknown) | undefined;
  let nudge: ((distance: number) => unknown) | undefined;

  /** The strip's depth: the app's, else the style's (the pill's reaches 2 into each pane). */
  const depth = () =>
    e.style.setProperty(
      '--bl-resize-thickness',
      thickness ?? (pillStyle ? `calc(100% + ${2 * PILL_REACH}px)` : `${GRIP_THICKNESS}px`),
    );
  depth();
  followGrip(e, () => (horizontal ? 'y' : 'x'));

  const rtl = () => !horizontal && getComputedStyle(e).direction === 'rtl';
  const along = (event: PointerEvent) => (horizontal ? event.clientY : event.clientX);

  let drag: { pointer: number; from: number; flip: number } | undefined;
  const finish = () => {
    if (!drag) return;
    const pointer = drag.pointer;
    drag = undefined;
    e.removeAttribute('data-dragging');
    if (e.hasPointerCapture?.(pointer)) e.releasePointerCapture(pointer);
    end?.();
  };
  e.addEventListener('pointerdown', (event) => {
    if (drag || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    e.setPointerCapture?.(event.pointerId);
    drag = { pointer: event.pointerId, from: along(event), flip: rtl() ? -1 : 1 };
    e.setAttribute('data-dragging', '');
    start?.();
  });
  e.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    resize?.((along(event) - drag.from) * drag.flip);
  });
  e.addEventListener('pointerup', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    // The last coordinate too, with any movement coalesced into the release.
    resize?.((along(event) - drag.from) * drag.flip);
    finish();
  });
  e.addEventListener('pointercancel', (event) => {
    if (drag && event.pointerId === drag.pointer) finish();
  });
  e.addEventListener('lostpointercapture', finish);
  e.addEventListener('keydown', (event) => {
    if (!nudge || drag) return;
    const back = horizontal ? 'ArrowUp' : 'ArrowLeft';
    const forth = horizontal ? 'ArrowDown' : 'ArrowRight';
    const step = event.key === back ? -NUDGE : event.key === forth ? NUDGE : 0;
    if (!step) return;
    event.preventDefault();
    nudge(step * (rtl() ? -1 : 1));
  });
  onCleanup(finish);

  return own(e, {
    axis: (v: Value<string>) =>
      bind(v, (a) => {
        horizontal = a === 'horizontal';
        e.setAttribute('aria-orientation', horizontal ? 'horizontal' : 'vertical');
      }),
    style: (v: Value<string>) =>
      bind(v, (s) => {
        pillStyle = s === 'pill';
        e.setAttribute('data-style', pillStyle ? 'pill' : 'grip');
        depth();
      }),
    thickness: (v: Value<string | number | null | undefined>) =>
      bind(v, (t) => {
        thickness = space(t ?? undefined);
        depth();
      }),
    onResizeStart: (handler: (() => unknown) | null | undefined) => {
      start = callback(handler);
    },
    onResizeEnd: (handler: (() => unknown) | null | undefined) => {
      end = callback(handler);
    },
    onNudge: (handler: ((distance: number) => unknown) | null | undefined) => {
      nudge = callback(handler);
      if (nudge) e.tabIndex = 0;
      else e.removeAttribute('tabindex');
    },
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => e.setAttribute('aria-label', l ?? LABEL)),
  });
}
