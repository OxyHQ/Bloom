// BloomUI's `Deck` on the DOM (ADR 0009): the few nodes the `.bloom` module cannot say with layout alone.
//
// The Deck is `.bloom` (its state, its columns, its header, its add slot); what is here is what only a pointer, a key or the scroll can do:
//
// - `DeckRow`: the row the panels sit in, scrolling along itself (no bar), that scrolls a new panel into view once when told to.
// - `DeckPanel`: a column of the row at the width its state says, holding one card or, while an engagement panel is open on it, two with a gap between.
// - `DeckPart`: one card of a column (the shared card: `Card`, `.pinned(false)`, clipped, the frame Gemies' shell draws).
// - `DeckSeparator`, `DeckPartSeparator`: the handle between two columns, or between the two cards of one (`role="separator"`; a drag or the arrow keys resize).
// - `DeckHandle`: the grip that moves a panel: a drag (the others make way), or the arrow keys, Home and End (`reorder.ts`, the gesture Bloom's lists share).
//
// The layout is the stylesheet's (a flex row). A wide panel also knows how much room the sidebar takes, and a drag writes the one
// width it is changing. The result of a gesture is handed back (`onResize(width)`, `onMove(index)`) for the state to hold.

import { bind, el, type Child, insert } from './core';
import { Card } from './display';
import type { BloomElement } from './nodes';
import { cancelDeckReveal, revealDeckPanel } from './panel-layout';
import { dragToReorder, moveToReorder, prefersReducedMotion, type ReorderList } from './reorder';
import { followGrip, gripStrip, NUDGE } from './resize-handle';
import { pathSvg } from './svg-icon';
import { bloomWord } from './bloom-words';
import { $r, $v, onCleanup, type Value, callback } from './reactive';

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

/** The time a panel or a card takes to come or go (the sheet's `380ms`), in milliseconds, and its curve. */
const CLOSE_MS = 380;
const EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';
/** A panel's size is the sheet's again: no inline box left from a gesture, and no transition for the frame it takes to hand the size over. */
function settle(panel: HTMLElement): void {
  panel.style.transition = 'none';
  panel.style.flex = '';
  panel.style.width = '';
  panel.style.maxWidth = '';
  requestAnimationFrame(() => requestAnimationFrame(() => (panel.style.transition = '')));
}

/** The panels of the row a grip can move: a fixed one (`.panelGrow(false)`: the shell's main screen, first in the row) is never moved, and nothing is moved past it. */
const panelsOf = (row: Element): HTMLElement[] =>
  [...row.children].filter(
    (c): c is HTMLElement =>
      c instanceof HTMLElement &&
      c.classList.contains('bl-deck-panel') &&
      !c.classList.contains('bl-deck-ghost') &&
      !c.hasAttribute('data-deck-fixed'),
  );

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

/** The size a panel, or a card, comes in from and goes out to (the sheet's `[data-closing]`). */
const NOTHING: Record<string, Keyframe> = {
  'bl-deck-panel': { flexBasis: '0px', maxWidth: '0px', marginInlineStart: '0px', opacity: 0 },
  'bl-deck-part': { flexGrow: 0.0001, opacity: 0 },
};

/**
 * What comes and what goes in `holder` (its children of class `kind`), and only that: a child the state brings grows from nothing; a child it takes
 * away leaves an inert picture of itself that narrows and fades (the sheet's, `[data-closing]`) and is let go at the end of the transition. A child
 * that is only moved (a new order: taken out and put back, or moved in place, in one go) neither comes nor goes. Nothing plays before `ready()` (what
 * a row is first drawn with is there from the first frame), nor under reduced motion.
 */
function presence(holder: HTMLElement, kind: string, ready: () => boolean): void {
  if (typeof MutationObserver === 'undefined') return;
  const watch = new MutationObserver((records) => {
    const added = new Set<Node>();
    const removed = new Set<Node>();
    for (const record of records) {
      for (const node of record.addedNodes) added.add(node);
      for (const node of record.removedNodes) removed.add(node);
    }
    if (prefersReducedMotion()) return;
    for (const node of added) {
      if (
        !(node instanceof HTMLElement) ||
        !node.classList.contains(kind) ||
        node.classList.contains('bl-deck-ghost') ||
        removed.has(node) ||
        node.parentNode !== holder ||
        !ready() ||
        typeof node.animate !== 'function'
      )
        continue;
      node.animate([{ ...NOTHING[kind], offset: 0 }], { duration: CLOSE_MS, easing: EASE });
    }
    // What each removed node came after: a row goes node by node (its markers, its panel, its handle), so the node a panel came after may be gone too;
    // its own record says what that one came after, back to a node that is still there.
    const before = new Map<Node, Node | null>();
    for (const record of records)
      for (const node of record.removedNodes) before.set(node, record.previousSibling);
    const anchor = (node: Node | null): Node | null => {
      let at = node;
      while (at && at.parentNode !== holder) at = before.has(at) ? (before.get(at) ?? null) : null;
      return at;
    };
    for (const record of records)
      for (const node of record.removedNodes) {
        if (
          !(node instanceof HTMLElement) ||
          !node.classList.contains(kind) ||
          node.isConnected ||
          node.classList.contains('bl-deck-ghost')
        )
          continue;
        const ghost = node.cloneNode(true) as HTMLElement;
        ghost.classList.add('bl-deck-ghost');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.setAttribute('inert', '');
        // It stays where it was: after what is left of what it came after (the start of the holder when nothing is).
        const previous = anchor(record.previousSibling);
        holder.insertBefore(ghost, previous ? previous.nextSibling : holder.firstChild);
        void ghost.offsetWidth;
        ghost.dataset.closing = '';
        let gone = false;
        const done = () => {
          if (gone) return;
          gone = true;
          ghost.remove();
        };
        ghost.addEventListener(
          'transitionend',
          (event) =>
            (event.propertyName === 'flex-basis' || event.propertyName === 'flex-grow') && done(),
        );
        setTimeout(done, CLOSE_MS + 120);
      }
  });
  watch.observe(holder, { childList: true });
  onCleanup(() => watch.disconnect());
}

/** `DeckRow { panels }`: the panels side by side, as wide as they are; wider than the window, the page scrolls across (the row is no scroller). `.revealPanel(id, key)` brings that panel into view, once per key. */
export function DeckRow(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-deck-row');
  e.setAttribute('role', 'group');
  insert(e, children);
  let revealed: string | undefined;
  presence(e, 'bl-deck-panel', () => e.hasAttribute('data-deck-ready'));
  // The row is ready two frames after it is drawn: what it was drawn with is there from the first frame, and only a panel that comes later grows from nothing.
  requestAnimationFrame(() => requestAnimationFrame(() => e.setAttribute('data-deck-ready', '')));
  e.$own = {
    ...e.$own,
    revealPanel: (id: Value<string | null | undefined>, key: Value<string | null | undefined>) =>
      bind(
        $r(() => `${$v(id) ?? ''}\u0000${$v(key) ?? ''}`),
        (request) => {
          if (request === revealed || request.startsWith('\u0000')) return;
          revealed = request;
          const panelId = request.split('\u0000')[0] ?? '';
          // The panel is drawn after this binding runs (the state changed first), and starts coming in once it is: ask in the next frame.
          const show = (tries: number) => {
            const panel = [...e.querySelectorAll<HTMLElement>('.bl-deck-panel')].find(
              (p) => p.dataset.deckId === panelId,
            );
            if (panel) {
              revealDeckPanel(panel, () => request === revealed);
            } else if (tries > 0) requestAnimationFrame(() => show(tries - 1));
          };
          requestAnimationFrame(() => show(3));
        },
      ),
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) =>
        l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l),
      ),
    // The room between the panels and from the window's edge, and the panels' corners: the Deck's tokens (`--bl-panel-gap`, `--bl-panel-radius`).
    deckGap: (v: Value<number>) => bind(v, (g) => e.style.setProperty('--bl-panel-gap', `${g}px`)),
    deckRadius: (v: Value<number>) =>
      bind(v, (r) => e.style.setProperty('--bl-panel-radius', `${r}px`)),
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

/**
 * `DeckPanel { parts }`: a column of the Deck at `.panelWidth(w)` (between `.resizeRange`): one card, or two with a gap between while an engagement panel is open on it.
 * `.deckAppearance(.plain)` takes the cards' fill off. A card that goes (a part closed) leaves an inert picture of itself that narrows and fades while the
 * other takes its room; one that comes does the same the other way (`presence`).
 */
export function DeckPanel(...children: Child[]): BloomElement {
  const e: BloomElement = el('section', 'bl-deck-panel');
  e.setAttribute('role', 'region');
  insert(e, children);
  presence(e, 'bl-deck-part', () => !!e.closest('.bl-deck-row[data-deck-ready]'));
  let low = 0;
  let high = Number.POSITIVE_INFINITY;
  let wanted = 0;
  let grows = false;
  // A panel that was not resized takes its share of the room that is left, from its width up to the Deck's widest (as the original's panels do); one that
  // was, keeps its width. Neither shrinks: a Deck wider than the window scrolls.
  const fit = () => {
    if (wanted <= 0) return;
    // The sheet makes the box of these (`flex: grow 0 width`), so a panel that comes or goes, or is resized by a key, can move from one size to the other.
    e.toggleAttribute('data-deck-fixed', !grows);
    e.style.setProperty('--bl-pw', `${clamp(wanted, low, high)}px`);
    e.style.setProperty('--bl-pgrow', grows ? '1' : '0');
    if (grows && Number.isFinite(high)) e.style.setProperty('--bl-pmax', `${high}px`);
    else e.style.removeProperty('--bl-pmax');
  };
  e.$own = {
    ...e.$own,
    panelId: (v: Value<string>) => bind(v, (id) => (e.dataset.deckId = id)),
    deckAppearance: (v: Value<string>) => bind(v, (a) => (e.dataset.appearance = String(a))),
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
      bind(v, (l) =>
        l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l),
      ),
  };
  return e;
}

/**
 * `DeckSeparator()`: the divider after a panel. `.resizeRange(min, max)` bounds the width of the panel before it; a drag with the primary button (the pointer is
 * captured, so it follows outside the divider), or the arrow keys (16 points), hand the new width to
 * `.onResize(width)`. While it drags, only that panel's width is written, so nothing renders until the drag ends.
 */
export function DeckSeparator(): BloomElement {
  const e: BloomElement = el('div', 'bl-deck-separator');
  e.setAttribute('role', 'separator');
  e.setAttribute('aria-orientation', 'vertical');
  e.tabIndex = 0;
  e.appendChild(gripStrip());
  followGrip(e, () => 'x');
  let low = 0;
  let high = Number.POSITIVE_INFINITY;
  let commit: ((width: number) => void) | undefined;
  const target = (): HTMLElement | null => {
    const before = e.previousElementSibling;
    return before instanceof HTMLElement && before.classList.contains('bl-deck-panel')
      ? before
      : null;
  };
  const sync = (width: number) => {
    e.setAttribute('aria-valuenow', String(Math.round(width)));
    e.setAttribute('aria-valuemin', String(low));
    e.setAttribute('aria-valuemax', Number.isFinite(high) ? String(high) : '');
  };
  const rtl = () => getComputedStyle(e).direction === 'rtl';

  let drag:
    | {
        pointer: number;
        startX: number;
        startWidth: number;
        panel: HTMLElement;
        row: Element | null;
        flex: string;
        width: string;
        maxWidth: string;
      }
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
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      !panel ||
      drag ||
      e.parentElement?.hasAttribute('data-reordering')
    )
      return;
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
    const direction = rtl() ? -1 : 1;
    const width = panel.getBoundingClientRect().width;
    let next: number | undefined;
    if (event.key === 'ArrowRight') next = width + NUDGE * direction;
    else if (event.key === 'ArrowLeft') next = width - NUDGE * direction;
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
      commit = callback(handler) ?? commit;
    },
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) =>
        l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l),
      ),
  };
  return e;
}

/**
 * `DeckHandle()`: the grip that moves a panel (put it in the panel's header). A drag moves the panel with the pointer and the others make way; letting go
 * lands it in the slot nearest its centre, and only then is the move handed over (`reorder.ts`); near the row's edge the page scrolls. The arrow keys
 * (Left and Right, swapped in a right-to-left page), Home and End move it one place or to the end, the others gliding into their new places. `.panelId(id)`
 * names the panel (the grip is found again after a move), `.label(name)` is what it is called, and `.onMove(index)` receives the place the panel goes to,
 * once per move.
 */
export function DeckHandle(): BloomElement {
  const e: BloomElement = el('button', 'bl-deck-handle');
  (e as HTMLButtonElement).type = 'button';
  e.setAttribute('aria-roledescription', 'reorder handle');
  e.appendChild(
    pathSvg(
      'M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-2 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10-14a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-2 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm2 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
      18,
    ),
  );
  let name = '';
  let id = '';
  let move: ((index: number) => void) | undefined;
  /** A drag that has not landed yet: a press meanwhile starts nothing. */
  let busy = false;
  const rtl = () => getComputedStyle(e).direction === 'rtl';
  /** The row the panel is in, as a list a gesture reorders. */
  const list = (): { panel: HTMLElement; row: HTMLElement; reorder: ReorderList } | undefined => {
    const panel = e.closest<HTMLElement>('.bl-deck-panel');
    const row = panel?.parentElement ?? null;
    if (!panel || !row) return undefined;
    return {
      panel,
      row,
      reorder: {
        host: row,
        axis: 'x',
        items: () => panelsOf(row),
        commit: (_, to) => {
          announce(row, `${name}, position ${to + 1} of ${panelsOf(row).length}`);
          move?.(to);
          refocus();
        },
        // The panels are seen from where the row starts (what stays at the start edge, the sidebar, ends there) to the window's end.
        bounds: () => {
          const page = document.scrollingElement ?? document.documentElement;
          const box = row.getBoundingClientRect();
          return rtl()
            ? { start: 0, end: box.right + page.scrollLeft }
            : { start: box.left + page.scrollLeft, end: document.documentElement.clientWidth };
        },
      },
    };
  };
  /** The grip keeps the keyboard where the panel is moved in place; where the DOM cannot (it is taken out and put back), the grip of the panel takes it again. */
  const refocus = () =>
    requestAnimationFrame(() => {
      if (document.activeElement === e || !e.isConnected) return;
      document
        .querySelector<HTMLElement>(`.bl-deck-handle[data-deck-handle="${CSS.escape(id)}"]`)
        ?.focus({ preventScroll: true });
    });
  e.addEventListener('pointerdown', (event) => {
    const where = list();
    if (!where || busy || where.row.hasAttribute('data-deck-resizing')) return;
    // A column may still be opening or expanding. Keep the row at the measured
    // widths for the gesture, then let the same animations continue from there.
    const sizing = [...where.row.children]
      .flatMap((child) =>
        child.classList.contains('bl-deck-panel') ? (child.getAnimations?.() ?? []) : [],
      )
      .filter(
        (motion) =>
          motion.playState === 'running' &&
          (motion.effect as KeyframeEffect | null)
            ?.getKeyframes?.()
            .some((frame) => frame.flexBasis != null || frame.maxWidth != null),
      );
    if (
      !dragToReorder(where.reorder, where.panel, e, event, () => {
        busy = false;
        e.removeAttribute('data-dragging');
        for (const motion of sizing) if (motion.playState === 'paused') motion.play();
      })
    )
      return;
    cancelDeckReveal(where.row);
    for (const motion of sizing) motion.pause();
    busy = true;
    e.focus({ preventScroll: true });
    e.setAttribute('data-dragging', '');
  });
  e.addEventListener('keydown', (event) => {
    const where = list();
    if (!where || busy) return;
    const panels = panelsOf(where.row);
    const from = panels.indexOf(where.panel);
    const direction = rtl() ? -1 : 1;
    let to: number;
    if (event.key === 'ArrowLeft') to = from - direction;
    else if (event.key === 'ArrowRight') to = from + direction;
    else if (event.key === 'Home') to = 0;
    else if (event.key === 'End') to = panels.length - 1;
    else return;
    event.preventDefault();
    if (moveToReorder(where.reorder, where.panel, to)) cancelDeckReveal(where.row);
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
        const reorder = bloomWord('reorderName', { name });
        e.setAttribute('aria-label', reorder);
        e.title = reorder;
      }),
    onMove: (handler: (index: number) => void) => {
      move = callback(handler) ?? move;
    },
  };
  return e;
}

/**
 * `DeckPart { screen }`: one card of a panel: the shared card, clipped (`.pinned(false)`), a bounded box that holds its screen's own scroller. It shares the column with the
 * other by its weight (`.partWeight(n)`, 1 each). `.partTransient()` marks an engagement panel (it is not saved, and its divider cannot take it taller than its content).
 */
export function DeckPart(...children: Child[]): BloomElement {
  const e = Card(...children);
  e.classList.add('bl-deck-part');
  const card = e.$own ?? {};
  (card.pinned as (v: boolean) => void)(false);
  (card.clipped as (v: boolean) => void)(true);
  (card.elevation as (v: string) => void)('none');
  e.$own = {
    ...card,
    panelId: (v: Value<string>) => bind(v, (id) => (e.dataset.deckPart = String(id))),
    partWeight: (v: Value<number>) =>
      bind(v, (w) => e.style.setProperty('--bl-part-w', String(Math.max(0.01, Number(w))))),
    partTransient: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        if (on) e.dataset.transient = '';
        else delete e.dataset.transient;
      }),
  };
  return e;
}

/** What a part is least tall, from the sheet (an engagement panel 128, a screen 224), and what an engagement panel is most: its content's. */
function partLimits(part: HTMLElement): { min: number; max: number } {
  const min = Number.parseFloat(getComputedStyle(part).minHeight) || 0;
  if (!part.hasAttribute('data-transient')) return { min, max: Number.POSITIVE_INFINITY };
  // Its content is as tall as the card plus what is held beyond its box: it is not taller than that (a short list leaves it where it is). The card is the
  // scroller of its screen (`nodes.css`: a bounded host's pane), so what is beyond is the card's own overflow; a region that still scrolls by itself inside it
  // (one that fills the height) adds its own. Read from the inner scrollers alone, an engagement panel was never taller than it was opened, and the handle
  // could not lift the card above it.
  const beyond = Math.max(
    0,
    part.scrollHeight - part.clientHeight,
    ...[...part.querySelectorAll<HTMLElement>('.bl-scroll, .bl-vlist')].map(
      (s) => s.scrollHeight - s.clientHeight,
    ),
  );
  return { min, max: Math.max(min, part.getBoundingClientRect().height + beyond) };
}

/**
 * `DeckPartSeparator()`: the handle between the two cards of a split panel, in the gap (`role="separator"`, `aria-orientation="horizontal"`): the same grip as a column's,
 * on a strip 20 across that straddles the gap. A drag, or the arrow keys (Up and Down 16), trade height between the card before it and the one
 * after it: the pair keeps its total, each stays within its limits (an engagement panel is never taller than its content). `.onResizePair(before, after)`
 * receives the two heights, which become the parts' weights.
 */
export function DeckPartSeparator(): BloomElement {
  const e: BloomElement = el('div', 'bl-deck-part-separator');
  e.setAttribute('role', 'separator');
  e.setAttribute('aria-orientation', 'horizontal');
  e.tabIndex = 0;
  e.appendChild(gripStrip());
  let commit: ((before: number, after: number) => void) | undefined;
  const pair = (): { a: HTMLElement; b: HTMLElement } | undefined => {
    const a = e.previousElementSibling;
    const b = e.nextElementSibling;
    return a instanceof HTMLElement &&
      b instanceof HTMLElement &&
      a.classList.contains('bl-deck-part') &&
      b.classList.contains('bl-deck-part')
      ? { a, b }
      : undefined;
  };
  const height = (n: HTMLElement) => n.getBoundingClientRect().height;
  /** The least and most the first of the pair may be: its own limits and what the second leaves of the total. */
  const range = (p: { a: HTMLElement; b: HTMLElement }, total: number) => {
    const first = partLimits(p.a);
    const second = partLimits(p.b);
    return {
      low: Math.max(first.min, total - second.max),
      high: Math.min(first.max, total - second.min),
    };
  };
  const weight = (n: HTMLElement) =>
    Number.parseFloat(n.style.getPropertyValue('--bl-part-w')) || 1;
  /** The two heights as the weights the state will hold (the pair keeps its share of the column), so what is written while it drags is what stays. */
  const set = (
    p: { a: HTMLElement; b: HTMLElement },
    first: number,
    second: number,
    share: number,
  ) => {
    p.a.style.setProperty('--bl-part-w', String((share * first) / (first + second)));
    p.b.style.setProperty('--bl-part-w', String((share * second) / (first + second)));
  };
  const settle = (p: { a: HTMLElement; b: HTMLElement }) => {
    for (const n of [p.a, p.b]) n.style.transition = 'none';
    requestAnimationFrame(() =>
      requestAnimationFrame(() => [p.a, p.b].forEach((n) => (n.style.transition = ''))),
    );
  };
  const sync = (first: number, low: number, high: number) => {
    e.setAttribute('aria-valuenow', String(Math.round(first)));
    e.setAttribute('aria-valuemin', String(Math.round(low)));
    e.setAttribute('aria-valuemax', String(Math.round(high)));
  };
  let drag:
    | {
        pointer: number;
        start: number;
        first: number;
        total: number;
        low: number;
        high: number;
        share: number;
        a: HTMLElement;
        b: HTMLElement;
        kept: [string, string];
      }
    | undefined;
  const finish = (cancelled: boolean) => {
    if (!drag) return;
    const { a, b, kept } = drag;
    const first = height(a);
    const second = height(b);
    drag = undefined;
    e.removeAttribute('data-dragging');
    e.closest('.bl-deck-row')?.removeAttribute('data-deck-resizing');
    if (cancelled) {
      a.style.setProperty('--bl-part-w', kept[0]);
      b.style.setProperty('--bl-part-w', kept[1]);
    } else {
      commit?.(first, second);
      settle({ a, b });
    }
  };
  followGrip(e, () => 'y');
  e.addEventListener('pointerdown', (event) => {
    const p = pair();
    if (event.button !== 0 || !event.isPrimary || !p || drag) return;
    event.preventDefault();
    e.setPointerCapture?.(event.pointerId);
    const first = height(p.a);
    const total = first + height(p.b);
    const { low, high } = range(p, total);
    drag = {
      pointer: event.pointerId,
      start: event.clientY,
      first,
      total,
      low,
      high,
      share: weight(p.a) + weight(p.b),
      a: p.a,
      b: p.b,
      kept: [p.a.style.getPropertyValue('--bl-part-w'), p.b.style.getPropertyValue('--bl-part-w')],
    };
    e.setAttribute('data-dragging', '');
    e.closest('.bl-deck-row')?.setAttribute('data-deck-resizing', '');
    sync(first, low, high);
  });
  e.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const first = clamp(drag.first + event.clientY - drag.start, drag.low, drag.high);
    set(drag, first, drag.total - first, drag.share);
    sync(first, drag.low, drag.high);
  });
  e.addEventListener('pointerup', (event) => {
    if (drag && event.pointerId === drag.pointer) finish(false);
  });
  for (const name of ['pointercancel', 'lostpointercapture'] as const)
    e.addEventListener(name, () => finish(name === 'pointercancel'));
  e.addEventListener('focus', () => {
    const p = pair();
    if (!p) return;
    const first = height(p.a);
    const { low, high } = range(p, first + height(p.b));
    sync(first, low, high);
  });
  e.addEventListener('keydown', (event) => {
    const p = pair();
    if (!p || drag) return;
    const first = height(p.a);
    const total = first + height(p.b);
    const { low, high } = range(p, total);
    let next: number | undefined;
    if (event.key === 'ArrowUp') next = first - NUDGE;
    else if (event.key === 'ArrowDown') next = first + NUDGE;
    if (next === undefined) return;
    event.preventDefault();
    next = clamp(next, low, high);
    set(p, next, total - next, weight(p.a) + weight(p.b));
    sync(next, low, high);
    commit?.(next, total - next);
    settle(p);
  });
  e.$own = {
    ...e.$own,
    onResizePair: (handler: (before: number, after: number) => void) => {
      commit = callback(handler) ?? commit;
    },
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) =>
        l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l),
      ),
  };
  return e;
}
