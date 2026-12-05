// BloomUI's `Deck` on the DOM (ADR 0008): the few nodes the `.bloom` module cannot say with layout alone.
//
// The Deck is `.bloom` (its state, its columns, its header, its add slot); what is here is what only a pointer, a key or the scroll can do:
//
// - `DeckRow`: the row the panels sit in, scrolling along itself (no bar), that scrolls a new panel into view once when told to.
// - `DeckPanel`: a panel, the shared card (`Card`, `.pinned(false)`, clipped, the frame Gemies' shell draws) at the width its state says.
// - `DeckSeparator`: the divider after a panel, `role="separator"`: a drag, or the arrow keys, resize the panel before it.
// - `DeckHandle`: the grip that moves a panel: a drag (the others make way), or the arrow keys, Home and End.
//
// Nothing is measured except while a gesture runs: the layout is the stylesheet's (widths are tokens, the row is a flex row), and a drag writes the one
// width it is changing. The result of a gesture is handed back (`onResize(width)`, `onMove(index)`) for the state to hold.

import { bind, el, type Child, insert } from './core';
import { Card } from './display';
import type { BloomElement } from './nodes';
import { $r, $v, type Value } from './reactive';

const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The step of an arrow key on a separator, in points (the kit's), and of Shift + arrow. */
const NUDGE = 16;
const NUDGE_FAST = 64;
/** How near the row's edge a dragged panel starts scrolling it, and the most it scrolls per frame. */
const EDGE = 48;
const EDGE_STEP = 24;
/** The time a panel takes to land in its slot, and the others to make way (the kit's). */
const MOVE_MS = 150;

const panelsOf = (row: Element): HTMLElement[] =>
  [...row.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.classList.contains('bl-deck-panel'));

/** The visually hidden live region the row announces moves in. */
function announce(row: Element, text: string): void {
  let live = row.querySelector<HTMLElement>(':scope > .bl-deck-live');
  if (!live) {
    live = el('div', 'bl-deck-live');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('role', 'status');
    row.appendChild(live);
  }
  live.textContent = text;
}

/** `DeckRow { panels }`: the panels side by side; wider than the window, it scrolls along itself, with no bar. `.revealPanel(id, key)` brings that panel into view, once per key. */
export function DeckRow(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-deck-row');
  e.setAttribute('role', 'group');
  insert(e, children);
  let revealed: string | undefined;
  e.$own = {
    ...e.$own,
    revealPanel: (id: Value<string | null | undefined>, key: Value<string | null | undefined>) =>
      bind(
        $r(() => `${$v(id) ?? ''}\u0000${$v(key) ?? ''}`),
        (request) => {
          if (request === revealed || request.startsWith('\u0000')) return;
          revealed = request;
          const panelId = request.split('\u0000')[0] ?? '';
          // The panel is drawn after this binding runs (the state changed first): ask once it is there.
          const show = (tries: number) => {
            const panel = [...e.querySelectorAll<HTMLElement>('.bl-deck-panel')].find((p) => p.dataset.deckId === panelId);
            if (panel) panel.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
            else if (tries > 0) requestAnimationFrame(() => show(tries - 1));
          };
          queueMicrotask(() => show(3));
        },
      ),
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => (l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l))),
    // The room between the panels and from the window's edge, and the panels' corners: the Deck's tokens (`--bl-panel-gap`, `--bl-panel-radius`).
    deckGap: (v: Value<number>) => bind(v, (g) => e.style.setProperty('--bl-panel-gap', `${g}px`)),
    deckRadius: (v: Value<number>) => bind(v, (r) => e.style.setProperty('--bl-panel-radius', `${r}px`)),
    // Panels that come to rest with their start edge at the row's (`proximity`: only when a scroll ends near one).
    deckSnap: (v: Value<boolean> = true) => bind(v, (on) => (on ? (e.dataset.deckSnap = '') : delete e.dataset.deckSnap)),
  };
  return e;
}

/**
 * `DeckAdd { button }`: the slot at the end of the row (the app's "add a panel"): out of the flow, at the row's end edge, so it takes no room from the
 * panels; its child shows when the pointer or the focus is over the strip it sits in (64 wide, 96 high), as the original's does.
 */
export function DeckAdd(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-deck-add');
  insert(e, children);
  return e;
}

/** `DeckPanel { screen }`: a panel of the Deck: the shared card at `.panelWidth(w)` (between `.resizeRange`), `.deckActive()` ringed. */
export function DeckPanel(...children: Child[]): BloomElement {
  const e = Card(...children);
  e.classList.add('bl-deck-panel');
  e.setAttribute('role', 'region');
  const card = e.$own ?? {};
  (card.pinned as (v: boolean) => void)(false);
  (card.clipped as (v: boolean) => void)(true);
  (card.elevation as (v: string) => void)('none');
  let low = 0;
  let high = Number.POSITIVE_INFINITY;
  let wanted = 0;
  let grows = false;
  // A panel that was not resized takes its share of the room that is left, from its width up to the Deck's widest (as the original's panels do); one that
  // was, keeps its width. Neither shrinks: a Deck wider than the window scrolls.
  const fit = () => {
    if (wanted <= 0) return;
    const base = clamp(wanted, low, high);
    e.style.flex = grows ? `1 0 ${base}px` : 'none';
    e.style.width = grows ? '' : `${base}px`;
    e.style.maxWidth = grows && Number.isFinite(high) ? `${high}px` : '';
  };
  e.$own = {
    ...card,
    panelId: (v: Value<string>) => bind(v, (id) => (e.dataset.deckId = id)),
    panelWidth: (v: Value<number>) =>
      bind(v, (w) => {
        wanted = Number(w);
        fit();
      }),
    resizeRange: (min: Value<number>, max: Value<number>) =>
      bind(
        $r(() => [$v(min), $v(max)] as const),
        ([a, b]) => {
          low = Number(a);
          high = Number(b);
          fit();
        },
      ),
    panelGrow: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        grows = !!on;
        fit();
      }),
    deckActive: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        if (on) e.dataset.deckActive = '';
        else delete e.dataset.deckActive;
      }),
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => (l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l))),
  };
  return e;
}

/**
 * `DeckSeparator()`: the divider after a panel. `.resizeRange(min, max)` bounds the width of the panel before it; a drag with the primary button (the pointer is
 * captured, so it follows outside the divider), or the arrow keys (16 points, 64 with Shift; Home and End go to the ends), hand the new width to
 * `.onResize(width)`. While it drags, only that panel's width is written, so nothing renders until the drag ends.
 */
export function DeckSeparator(): BloomElement {
  const e: BloomElement = el('div', 'bl-deck-separator');
  e.setAttribute('role', 'separator');
  e.setAttribute('aria-orientation', 'vertical');
  e.tabIndex = 0;
  const grip = el('span', 'bl-deck-separator-grip');
  e.appendChild(grip);
  let low = 0;
  let high = Number.POSITIVE_INFINITY;
  let commit: ((width: number) => void) | undefined;
  const target = (): HTMLElement | null => {
    const before = e.previousElementSibling;
    return before instanceof HTMLElement && before.classList.contains('bl-deck-panel') ? before : null;
  };
  const sync = (width: number) => {
    e.setAttribute('aria-valuenow', String(Math.round(width)));
    e.setAttribute('aria-valuemin', String(low));
    e.setAttribute('aria-valuemax', Number.isFinite(high) ? String(high) : '');
  };
  const rtl = () => getComputedStyle(e).direction === 'rtl';

  let drag:
    | { pointer: number; startX: number; startWidth: number; panel: HTMLElement; row: Element | null; flex: string; width: string; maxWidth: string }
    | undefined;
  const finish = (cancelled: boolean) => {
    if (!drag) return;
    const { panel, row, flex, width: kept, maxWidth } = drag;
    const width = panel.getBoundingClientRect().width;
    drag = undefined;
    e.removeAttribute('data-dragging');
    row?.removeAttribute('data-deck-resizing');
    if (cancelled) {
      panel.style.flex = flex;
      panel.style.width = kept;
      panel.style.maxWidth = maxWidth;
    } else {
      sync(width);
      commit?.(width);
    }
  };
  e.addEventListener('pointerdown', (event) => {
    const panel = target();
    if (event.button !== 0 || !event.isPrimary || !panel || drag) return;
    event.preventDefault();
    e.setPointerCapture?.(event.pointerId);
    const row = e.parentElement;
    drag = {
      pointer: event.pointerId,
      startX: event.clientX,
      startWidth: panel.getBoundingClientRect().width,
      panel,
      row,
      flex: panel.style.flex,
      width: panel.style.width,
      maxWidth: panel.style.maxWidth,
    };
    e.setAttribute('data-dragging', '');
    row?.setAttribute('data-deck-resizing', '');
  });
  e.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const dx = (event.clientX - drag.startX) * (rtl() ? -1 : 1);
    // A panel that shares the room is held at the width it is dragged to while it drags: it stops growing.
    drag.panel.style.flex = 'none';
    drag.panel.style.maxWidth = '';
    drag.panel.style.width = `${clamp(drag.startWidth + dx, low, high)}px`;
  });
  e.addEventListener('pointerup', (event) => {
    if (drag && event.pointerId === drag.pointer) finish(false);
  });
  for (const name of ['pointercancel', 'lostpointercapture'] as const)
    e.addEventListener(name, () => finish(name === 'pointercancel'));
  e.addEventListener('focus', () => {
    const panel = target();
    if (panel) sync(panel.getBoundingClientRect().width);
  });
  e.addEventListener('keydown', (event) => {
    const panel = target();
    if (!panel || drag) return;
    const step = event.shiftKey ? NUDGE_FAST : NUDGE;
    const direction = rtl() ? -1 : 1;
    const width = panel.getBoundingClientRect().width;
    let next: number | undefined;
    if (event.key === 'ArrowRight') next = width + step * direction;
    else if (event.key === 'ArrowLeft') next = width - step * direction;
    else if (event.key === 'Home') next = low;
    else if (event.key === 'End') next = Number.isFinite(high) ? high : undefined;
    if (next === undefined) return;
    event.preventDefault();
    next = clamp(next, low, high);
    panel.style.flex = 'none';
    panel.style.maxWidth = '';
    panel.style.width = `${next}px`;
    sync(next);
    commit?.(next);
  });
  e.$own = {
    ...e.$own,
    resizeRange: (min: Value<number>, max: Value<number>) =>
      bind(
        $r(() => [$v(min), $v(max)] as const),
        ([a, b]) => {
          low = Number(a);
          high = Number(b);
        },
      ),
    onResize: (handler: (width: number) => void) => {
      commit = handler;
    },
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => (l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l))),
  };
  return e;
}

/**
 * `DeckHandle()`: the grip that moves a panel (put it in the panel's header). A drag moves the panel with the pointer and the others make way; letting go
 * lands it in the slot nearest its centre; near the row's edge the row scrolls. The arrow keys (Left and Right, swapped in a right-to-left page), Home and
 * End move it one place or to the end. `.panelId(id)` names the panel (the grip is found again after a move), `.label(name)` is what it is called, and
 * `.onMove(index)` receives the place the panel goes to.
 */
export function DeckHandle(): BloomElement {
  const e: BloomElement = el('button', 'bl-deck-handle');
  (e as HTMLButtonElement).type = 'button';
  e.setAttribute('aria-roledescription', 'reorder handle');
  e.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-2 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10-14a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-2 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm2 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z"/></svg>';
  let name = '';
  let id = '';
  let move: ((index: number) => void) | undefined;
  const place = () => {
    const panel = e.closest<HTMLElement>('.bl-deck-panel');
    const row = panel?.parentElement ?? null;
    return panel && row ? { panel, row, panels: panelsOf(row) } : undefined;
  };
  /** After the state moved the panel the grip may be a new node: focus the one that is its. */
  const refocus = () =>
    queueMicrotask(() =>
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`.bl-deck-handle[data-deck-handle="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }),
      ),
    );
  const to = (index: number) => {
    const where = place();
    if (!where) return;
    const from = where.panels.indexOf(where.panel);
    const next = clamp(index, 0, where.panels.length - 1);
    if (next === from) return;
    announce(where.row, `${name}, position ${next + 1} of ${where.panels.length}`);
    move?.(next);
    refocus();
  };

  let drag:
    | {
        pointer: number;
        startX: number;
        startScroll: number;
        from: number;
        rects: DOMRect[];
        panels: HTMLElement[];
        row: HTMLElement;
        target: number;
        frame: number;
        lastX: number;
      }
    | undefined;
  const shift = (d: NonNullable<typeof drag>, dx: number) => {
    const dragged = d.panels[d.from]!;
    dragged.style.transform = `translateX(${dx}px)`;
    const centre = d.rects[d.from]!.left + d.rects[d.from]!.width / 2 + dx;
    let best = d.from;
    let distance = Number.POSITIVE_INFINITY;
    d.rects.forEach((r, i) => {
      const gap = Math.abs(r.left + r.width / 2 - centre);
      if (gap < distance) {
        distance = gap;
        best = i;
      }
    });
    d.target = best;
    const room = d.rects[d.from]!.width + (d.rects[1] && d.rects[0] ? Math.max(0, d.rects[1].left - d.rects[0].right) : 0);
    d.panels.forEach((p, i) => {
      if (i === d.from) return;
      const left = d.from < best && i > d.from && i <= best;
      const right = d.from > best && i >= best && i < d.from;
      p.style.transform = left ? `translateX(${-room}px)` : right ? `translateX(${room}px)` : '';
    });
  };
  const clear = (d: NonNullable<typeof drag>) => {
    cancelAnimationFrame(d.frame);
    d.row.removeAttribute('data-deck-reordering');
    for (const p of d.panels) {
      p.style.transform = '';
      p.style.transition = '';
      p.style.zIndex = '';
    }
  };
  const end = (cancelled: boolean) => {
    const d = drag;
    if (!d) return;
    drag = undefined;
    e.removeAttribute('data-dragging');
    window.removeEventListener('keydown', escape, true);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('resize', cancel);
    if (cancelled || d.target === d.from) return clear(d);
    // Lands in its slot, then the state holds it.
    const dragged = d.panels[d.from]!;
    const landing = d.target > d.from ? d.rects[d.target]!.right - d.rects[d.from]!.right : d.rects[d.target]!.left - d.rects[d.from]!.left;
    const done = () => {
      clear(d);
      to(d.target);
    };
    if (prefersReducedMotion() || !dragged.animate) return done();
    dragged.style.transition = `transform ${MOVE_MS}ms cubic-bezier(.4,0,.2,1)`;
    dragged.style.transform = `translateX(${landing}px)`;
    setTimeout(done, MOVE_MS);
  };
  const cancel = () => end(true);
  const escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !drag) return;
    event.preventDefault();
    end(true);
  };
  const follow = () => {
    const d = drag;
    if (!d) return;
    const bounds = d.row.getBoundingClientRect();
    const near = d.lastX - bounds.left < EDGE ? -Math.min(EDGE_STEP, (bounds.left + EDGE - d.lastX) / 2) : bounds.right - d.lastX < EDGE ? Math.min(EDGE_STEP, (d.lastX - bounds.right + EDGE) / 2) : 0;
    if (near !== 0) {
      d.row.scrollBy({ left: near, behavior: 'instant' });
      shift(d, d.lastX - d.startX + (d.row.scrollLeft - d.startScroll));
    }
    d.frame = requestAnimationFrame(follow);
  };
  e.addEventListener('pointerdown', (event) => {
    const where = place();
    if (event.button !== 0 || !event.isPrimary || !where || where.panels.length < 2 || drag) return;
    event.preventDefault();
    e.setPointerCapture?.(event.pointerId);
    e.focus({ preventScroll: true });
    const from = where.panels.indexOf(where.panel);
    drag = {
      pointer: event.pointerId,
      startX: event.clientX,
      startScroll: where.row.scrollLeft,
      from,
      rects: where.panels.map((p) => p.getBoundingClientRect()),
      panels: where.panels,
      row: where.row,
      target: from,
      frame: 0,
      lastX: event.clientX,
    };
    where.row.setAttribute('data-deck-reordering', '');
    where.panel.style.zIndex = '3';
    e.setAttribute('data-dragging', '');
    for (const p of where.panels) p.style.transition = p === where.panel || prefersReducedMotion() ? 'none' : `transform ${MOVE_MS}ms ease`;
    window.addEventListener('keydown', escape, true);
    window.addEventListener('blur', cancel);
    window.addEventListener('resize', cancel);
    drag.frame = requestAnimationFrame(follow);
  });
  e.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    drag.lastX = event.clientX;
    shift(drag, event.clientX - drag.startX + (drag.row.scrollLeft - drag.startScroll));
  });
  e.addEventListener('pointerup', (event) => {
    if (drag && event.pointerId === drag.pointer) end(false);
  });
  e.addEventListener('pointercancel', () => end(true));
  e.addEventListener('lostpointercapture', () => drag && end(true));
  e.addEventListener('keydown', (event) => {
    const where = place();
    if (!where || drag) return;
    const from = where.panels.indexOf(where.panel);
    const direction = getComputedStyle(e).direction === 'rtl' ? -1 : 1;
    if (event.key === 'ArrowLeft') to(from - direction);
    else if (event.key === 'ArrowRight') to(from + direction);
    else if (event.key === 'Home') to(0);
    else if (event.key === 'End') to(where.panels.length - 1);
    else return;
    event.preventDefault();
  });
  e.$own = {
    ...e.$own,
    panelId: (v: Value<string>) =>
      bind(v, (value) => {
        id = String(value);
        e.dataset.deckHandle = id;
      }),
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => {
        name = l ?? '';
        e.setAttribute('aria-label', `Reorder ${name}`);
        e.title = `Reorder ${name}`;
      }),
    onMove: (handler: (index: number) => void) => {
      move = handler;
    },
  };
  return e;
}
