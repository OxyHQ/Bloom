// `SortableChipRow` and `SortableChip` on the DOM (ADR 0004): a reorderable row of chips, wrapped as a profile's links are.
// Press and drag a chip to move it (past a small threshold, so a click still opens it); the arrow keys move a focused chip
// by one. Only the order changes: the app keeps the chips' data and draws them again in the order `.onReorder` gives it, and the
// chips that changed places glide there from where they were (`reorder.ts`' `glideAfter`, what every reorderable list of Bloom shows).
// Drawn as the Kotlin runtime draws it (`ui/SortableChipRow.kt`); its rules are `nodes.css`'s (`bl-sortable-chip-row`).

import { bind, type Child, el, insert } from './core';
import { own, type BloomElement } from './nodes';
import { callback, type Value } from './reactive';
import { glideAfter } from './reorder';

/** Pointer travel (px) before a press becomes a drag, so a click still reaches the chip. */
export const SORTABLE_DRAG_THRESHOLD = 6;

/** A chip's box in the row's coordinates. */
export interface ChipRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The index of the chip whose centre is nearest the point `(x, y)`, in the row's coordinates; `0` for an empty list. */
export function nearestChipIndex(rects: readonly ChipRect[], x: number, y: number): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  rects.forEach((rect, index) => {
    const dx = rect.x + rect.width / 2 - x;
    const dy = rect.y + rect.height / 2 - y;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

/**
 * A copy of `list` with the item at `from` moved to `to` (rounded and clamped into range); an out-of-range `from` is a stale
 * index, and the list comes back unchanged.
 */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.slice();
  if (list.length === 0 || from < 0 || from >= list.length) return next;
  const target = Math.min(list.length - 1, Math.max(0, Math.round(to)));
  if (target === from) return next;
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item as T);
  return next;
}

/** The fixed strings the row announces (`Move Site earlier`). */
const moveEarlier = (label: string) => `Move ${label} earlier`;
const moveLater = (label: string) => `Move ${label} later`;

/**
 * `SortableChip(key, label, content)`: one chip of a row. `key` is its identity across moves, `label` what a screen reader
 * says of it when it is moved; `content` is the chip itself, drawn as the app wants it.
 */
export function SortableChip(
  key: Value<string>,
  label: Value<string>,
  content: Child,
): BloomElement {
  const e: BloomElement = el('div', 'bl-sortable-chip');
  e.tabIndex = 0;
  e.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight');
  bind(key, (k) => {
    e.dataset.key = String(k);
  });
  bind(label, (l) => {
    e.dataset.label = String(l);
    e.setAttribute('aria-description', `${moveEarlier(String(l))}, ${moveLater(String(l))}`);
  });
  insert(e, content);
  return e;
}

/**
 * `SortableChipRow(chips…)`: the chips in the screen's order, side by side and wrapped 8 apart, centred on their line, then
 * `.trailing(…)` (an add control, not part of the order). A drag lifts the chip (0.85 opaque) and it follows the pointer;
 * on release it takes the place of the chip whose centre is nearest its own, and `.onReorder` gets the keys in their new
 * order. `.onDragChange` hears a drag begin and end (a parent holds its scroll). `.disabled()` stops both the drag and the
 * keys, and takes the chips out of the tab order.
 */
export function SortableChipRow(...chips: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-sortable-chip-row');
  e.setAttribute('role', 'group');
  const end = el('div', 'bl-sortable-chip-row-trailing');
  e.appendChild(end);
  insert(e, chips, end);
  let onReorder: ((keys: string[]) => unknown) | null = null;
  let onDragChange: ((dragging: boolean) => unknown) | null = null;
  let disabled = false;

  const chipsNow = () =>
    Array.from(e.children).filter(
      (c): c is HTMLElement => c instanceof HTMLElement && c.classList.contains('bl-sortable-chip'),
    );
  const keysNow = () => chipsNow().map((c) => c.dataset.key ?? '');
  const settleFocus = () => {
    for (const chip of chipsNow()) chip.tabIndex = disabled ? -1 : 0;
  };
  // A chip the app draws again (a new order) takes the row's state.
  const watch = globalThis.MutationObserver;
  if (watch) new watch(settleFocus).observe(e, { childList: true });

  /** The chips as a list whose order changes: what moved glides from where it was (a dragged chip from under the pointer) to its new place. */
  const row = { axis: 'x' as const, items: chipsNow };
  const commit = (from: number, to: number, key: string, refocus: boolean, before?: () => void) => {
    if (from < 0 || to === from) {
      if (before) glideAfter(row, before);
      return;
    }
    glideAfter(row, () => {
      before?.();
      void onReorder?.(moveItem(keysNow(), from, to));
    });
    // The moved chip keeps the keyboard's focus when the app draws the row again.
    if (refocus)
      queueMicrotask(() => {
        const chip = chipsNow().find((c) => c.dataset.key === key);
        if (chip && document.activeElement !== chip) chip.focus();
      });
  };

  e.addEventListener('keydown', (event) => {
    if (disabled) return;
    const chip = (event.target as Element | null)?.closest?.(
      '.bl-sortable-chip',
    ) as HTMLElement | null;
    if (!chip || chip.parentElement !== e) return;
    const delta =
      event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : event.key === 'ArrowRight' || event.key === 'ArrowDown'
          ? 1
          : 0;
    if (delta === 0) return;
    event.preventDefault();
    const keys = keysNow();
    const key = chip.dataset.key ?? '';
    const from = keys.indexOf(key);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= keys.length) return;
    commit(from, to, key, true);
  });

  e.addEventListener('pointerdown', (down) => {
    if (disabled || down.button !== 0) return;
    const chip = (down.target as Element | null)?.closest?.(
      '.bl-sortable-chip',
    ) as HTMLElement | null;
    if (!chip || chip.parentElement !== e) return;
    const startX = down.clientX;
    const startY = down.clientY;
    let drag: { key: string; origin: ChipRect; rects: ChipRect[]; over: number } | null = null;
    const move = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (!drag) {
        if (Math.hypot(dx, dy) < SORTABLE_DRAG_THRESHOLD) return;
        // The chips' boxes as they are laid out when the drag begins, in the row's coordinates.
        const box = e.getBoundingClientRect();
        const rects = chipsNow().map((c) => {
          const r = c.getBoundingClientRect();
          return { x: r.left - box.left, y: r.top - box.top, width: r.width, height: r.height };
        });
        const key = chip.dataset.key ?? '';
        const index = keysNow().indexOf(key);
        drag = {
          key,
          origin: rects[index] ?? { x: 0, y: 0, width: 0, height: 0 },
          rects,
          over: index,
        };
        chip.classList.add('bl-sortable-chip-dragging');
        try {
          chip.setPointerCapture(event.pointerId);
        } catch {
          // A synthetic pointer has nothing to capture.
        }
        void onDragChange?.(true);
      }
      event.preventDefault();
      chip.style.transform = `translate(${dx}px, ${dy}px)`;
      drag.over = nearestChipIndex(
        drag.rects,
        drag.origin.x + drag.origin.width / 2 + dx,
        drag.origin.y + drag.origin.height / 2 + dy,
      );
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      globalThis.removeEventListener('pointermove', move);
      globalThis.removeEventListener('pointerup', up);
      globalThis.removeEventListener('pointercancel', up);
      if (!drag) return;
      const done = drag;
      drag = null;
      const land = () => {
        chip.classList.remove('bl-sortable-chip-dragging');
        chip.style.removeProperty('transform');
      };
      // The release ends a drag, not a click: the chip's own press does not run.
      const swallow = (click: Event) => {
        click.stopPropagation();
        click.preventDefault();
      };
      chip.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => chip.removeEventListener('click', swallow, { capture: true }), 0);
      // Let go, the chip glides into its new place (or back to its own when it was cancelled or let go where it was).
      if (event.type !== 'pointercancel')
        commit(keysNow().indexOf(done.key), done.over, done.key, false, land);
      else glideAfter(row, land);
      void onDragChange?.(false);
    };
    globalThis.addEventListener('pointermove', move);
    globalThis.addEventListener('pointerup', up);
    globalThis.addEventListener('pointercancel', up);
  });

  return own(e, {
    onReorder: (action: (keys: string[]) => unknown) => {
      onReorder = callback(action) ?? null;
    },
    onDragChange: (action: (dragging: boolean) => unknown) => {
      onDragChange = callback(action) ?? null;
    },
    trailing: (...children: Child[]) => {
      end.replaceChildren();
      insert(end, children);
    },
    disabled: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        disabled = !!on;
        e.setAttribute('aria-disabled', disabled ? 'true' : 'false');
        settleFocus();
      }),
  });
}
