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
import { DropZones } from './deck-drop';
import { Card } from './display';
import type { BloomElement } from './nodes';
import { $r, $v, onCleanup, type Value } from './reactive';

const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The step of an arrow key on a separator, in points (the kit's), and of Shift + arrow. */
const NUDGE = 16;
const NUDGE_FAST = 64;
/** How near the row's edge a dragged panel starts scrolling it, and the most it scrolls per frame. */
const EDGE = 48;
const EDGE_STEP = 24;
/** The height of a panel's header, along which a dragged panel reorders instead of splitting, in points. */
const HEADER_BAND = 72;
/** The time a panel takes to come or go (the sheet's `380ms`), in milliseconds. */
const CLOSE_MS = 380;
/** A panel's size is the sheet's again: no inline box left from a gesture, and no transition for the frame it takes to hand the size over. */
function settle(panel: HTMLElement): void {
  panel.style.transition = 'none';
  panel.style.flex = '';
  panel.style.width = '';
  panel.style.maxWidth = '';
  requestAnimationFrame(() => requestAnimationFrame(() => (panel.style.transition = '')));
}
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
  // A panel the state took away goes out as it came in: the row keeps its picture (a clone, inert) in its place while it narrows and fades, then lets it go. A panel that
  // only moved (a reorder takes it out and puts it back) is connected again when the records are delivered and is left alone; under reduced motion nothing stays.
  if (typeof MutationObserver !== 'undefined') {
    const watch = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.removedNodes) {
          if (!(node instanceof HTMLElement) || !node.classList.contains('bl-deck-panel') || node.isConnected || node.classList.contains('bl-deck-ghost')) continue;
          if (prefersReducedMotion()) continue;
          const ghost = node.cloneNode(true) as HTMLElement;
          ghost.classList.add('bl-deck-ghost');
          ghost.setAttribute('aria-hidden', 'true');
          ghost.setAttribute('inert', '');
          const after = record.previousSibling && record.previousSibling.parentNode === e ? record.previousSibling.nextSibling : e.firstChild;
          e.insertBefore(ghost, after);
          void ghost.offsetWidth;
          ghost.dataset.closing = '';
          let gone = false;
          const done = () => {
            if (gone) return;
            gone = true;
            ghost.remove();
          };
          ghost.addEventListener('transitionend', (event) => event.propertyName === 'flex-basis' && done());
          setTimeout(done, CLOSE_MS + 120);
        }
    });
    watch.observe(e, { childList: true });
    onCleanup(() => watch.disconnect());
  }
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
            if (panel) {
              // The panel is still coming in: it is brought into view once it has its size (its transitions are done), or it would be in view with no width.
              const motion = panel.getAnimations?.().map((a) => a.finished.catch(() => undefined)) ?? [];
              void Promise.all(motion).then(() =>
                panel.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: prefersReducedMotion() ? 'instant' : 'smooth' }),
              );
            } else if (tries > 0) requestAnimationFrame(() => show(tries - 1));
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
    // The sheet makes the box of these (`flex: grow 0 width`), so a panel that comes or goes, or is resized by a key, can move from one size to the other.
    e.style.setProperty('--bl-pw', `${clamp(wanted, low, high)}px`);
    e.style.setProperty('--bl-pgrow', grows ? '1' : '0');
    if (grows && Number.isFinite(high)) e.style.setProperty('--bl-pmax', `${high}px`);
    else e.style.removeProperty('--bl-pmax');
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
      settle(panel);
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
    settle(panel);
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
  let split: ((target: string, edge: string) => void) | undefined;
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
        lastY: number;
        /** The zones on the panel the pointer is over, and the one it is on. */
        zones?: DropZones;
      }
    | undefined;
  /** The panel (not the dragged one) the pointer is over, if any: by where the panels are at rest, so a panel that makes way for a reorder is not lost from under the pointer. */
  const over = (d: NonNullable<typeof drag>): HTMLElement | undefined => {
    const scrolled = d.row.scrollLeft - d.startScroll;
    return d.panels.find((p, i) => {
      if (i === d.from) return false;
      const r = d.rects[i]!;
      // The zones are in the panel's body: along the header's band a drag reorders (the grip is there), below it the drag is a split.
      return d.lastX >= r.left - scrolled && d.lastX <= r.right - scrolled && d.lastY >= r.top + HEADER_BAND && d.lastY <= r.bottom;
    });
  };
  /** The zones follow the pointer: on the panel it is over, none elsewhere. Over a panel's body the others stay where they are (nothing makes way). */
  const zones = (d: NonNullable<typeof drag>) => {
    const panel = over(d);
    if (d.zones && d.zones.panel !== panel) {
      d.zones.destroy();
      d.zones = undefined;
    }
    const dragged = d.panels[d.from]!;
    for (const p of d.panels) {
      if (p === dragged) continue;
      if (panel) {
        // Instantly: the zone's geometry is read from the panel, which must be where it rests.
        p.style.transition = 'none';
        p.style.transform = '';
      } else p.style.transition = prefersReducedMotion() ? 'none' : `transform ${MOVE_MS}ms ease`;
    }
    if (panel && !d.zones) d.zones = new DropZones(panel, getComputedStyle(panel).direction === 'rtl');
    d.zones?.update({ clientX: d.lastX, clientY: d.lastY });
    dragged.style.opacity = d.zones?.active ? '0.6' : '';
    return panel !== undefined;
  };
  const shift = (d: NonNullable<typeof drag>, dx: number) => {
    const dragged = d.panels[d.from]!;
    dragged.style.transform = `translateX(${dx}px)`;
    if (zones(d)) {
      d.target = d.from;
      return;
    }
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
    d.zones?.destroy();
    d.row.removeAttribute('data-deck-reordering');
    for (const p of d.panels) {
      p.style.transform = '';
      p.style.transition = '';
      p.style.zIndex = '';
      p.style.opacity = '';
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
    // Let go over a zone: the panel is split into the other (its state does it), no landing.
    const zone = d.zones?.active;
    const into = d.zones?.panel.dataset.deckId;
    if (!cancelled && zone && into) {
      clear(d);
      split?.(into, zone);
      return;
    }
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
      lastY: event.clientY,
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
    drag.lastY = event.clientY;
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
    // A panel let go over a zone of another: the other's id and the edge (`start`, `end`, `top`, `bottom`).
    onSplit: (handler: (target: string, edge: string) => void) => {
      split = handler;
    },
  };
  return e;
}

/** The smallest a part of a split panel is dragged to, in points. */
const PART_MIN = 120;

/**
 * `DeckParts { parts and dividers }`: the screens of one panel, side by side or one over the other (`.axis(.horizontal | .vertical)`; a row of parts under a
 * panel narrower than 520 points stacks, by the stylesheet's container query: the axis answers to the panel's width, nothing is measured).
 */
export function DeckParts(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-deck-parts');
  insert(e, children);
  e.$own = {
    ...e.$own,
    axis: (v: Value<string>) => bind(v, (axis) => (e.dataset.axis = String(axis))),
  };
  return e;
}

/** `DeckPart { screen }`: one screen of a split panel, a bounded box that shares the panel by its weight (`.panelWidth` is not it: `.partWeight(n)`). */
export function DeckPart(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-deck-part');
  insert(e, children);
  e.$own = {
    ...e.$own,
    panelId: (v: Value<string>) => bind(v, (id) => (e.dataset.deckPart = String(id))),
    partWeight: (v: Value<number>) => bind(v, (w) => (e.style.flex = `${Math.max(0.01, Number(w))} 1 0`)),
  };
  return e;
}

/**
 * `DeckPartSeparator()`: the divider between two parts of a split panel (`role="separator"`; its orientation is the panel's axis': a line across a stack, a line
 * down a row). A drag, or the arrow keys, trade room between the part before it and the part after it (the pair keeps its total, neither goes under 120
 * points); `.onResizePair(before, after)` receives the two sizes, which are the parts' new weights.
 */
export function DeckPartSeparator(): BloomElement {
  const e: BloomElement = el('div', 'bl-deck-part-separator');
  e.setAttribute('role', 'separator');
  e.tabIndex = 0;
  e.appendChild(el('span', 'bl-deck-separator-grip'));
  let commit: ((before: number, after: number) => void) | undefined;
  const horizontal = () => e.parentElement?.dataset.axis === 'horizontal' && getComputedStyle(e.parentElement).flexDirection === 'row';
  const pair = (): { a: HTMLElement; b: HTMLElement } | undefined => {
    const a = e.previousElementSibling;
    const b = e.nextElementSibling;
    return a instanceof HTMLElement && b instanceof HTMLElement && a.classList.contains('bl-deck-part') && b.classList.contains('bl-deck-part') ? { a, b } : undefined;
  };
  const size = (n: HTMLElement) => (horizontal() ? n.getBoundingClientRect().width : n.getBoundingClientRect().height);
  const set = (p: { a: HTMLElement; b: HTMLElement }, first: number, second: number) => {
    p.a.style.flex = `${first} 1 0`;
    p.b.style.flex = `${second} 1 0`;
  };
  const sync = (first: number) => {
    e.setAttribute('aria-orientation', horizontal() ? 'vertical' : 'horizontal');
    e.setAttribute('aria-valuenow', String(Math.round(first)));
    e.setAttribute('aria-valuemin', String(PART_MIN));
  };
  let drag: { pointer: number; start: number; first: number; total: number; a: HTMLElement; b: HTMLElement; flex: [string, string] } | undefined;
  const finish = (cancelled: boolean) => {
    if (!drag) return;
    const { a, b, flex } = drag;
    const first = size(a);
    const second = size(b);
    drag = undefined;
    e.removeAttribute('data-dragging');
    if (cancelled) {
      a.style.flex = flex[0];
      b.style.flex = flex[1];
    } else commit?.(first, second);
  };
  e.addEventListener('pointerdown', (event) => {
    const p = pair();
    if (event.button !== 0 || !event.isPrimary || !p || drag) return;
    event.preventDefault();
    e.setPointerCapture?.(event.pointerId);
    const first = size(p.a);
    drag = { pointer: event.pointerId, start: horizontal() ? event.clientX : event.clientY, first, total: first + size(p.b), a: p.a, b: p.b, flex: [p.a.style.flex, p.b.style.flex] };
    e.setAttribute('data-dragging', '');
    sync(first);
  });
  e.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const at = (horizontal() ? event.clientX : event.clientY) - drag.start;
    const first = clamp(drag.first + at, PART_MIN, drag.total - PART_MIN);
    set(drag, first, drag.total - first);
    sync(first);
  });
  e.addEventListener('pointerup', (event) => {
    if (drag && event.pointerId === drag.pointer) finish(false);
  });
  for (const name of ['pointercancel', 'lostpointercapture'] as const) e.addEventListener(name, () => finish(name === 'pointercancel'));
  e.addEventListener('focus', () => {
    const p = pair();
    if (p) sync(size(p.a));
  });
  e.addEventListener('keydown', (event) => {
    const p = pair();
    if (!p || drag) return;
    const along = horizontal() ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    const step = event.shiftKey ? NUDGE_FAST : NUDGE;
    const first = size(p.a);
    const total = first + size(p.b);
    let next: number | undefined;
    if (event.key === along[0]) next = first - step;
    else if (event.key === along[1]) next = first + step;
    else if (event.key === 'Home') next = PART_MIN;
    else if (event.key === 'End') next = total - PART_MIN;
    if (next === undefined) return;
    event.preventDefault();
    next = clamp(next, PART_MIN, total - PART_MIN);
    set(p, next, total - next);
    sync(next);
    commit?.(next, total - next);
  });
  e.$own = {
    ...e.$own,
    onResizePair: (handler: (before: number, after: number) => void) => {
      commit = handler;
    },
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => (l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l))),
  };
  return e;
}
