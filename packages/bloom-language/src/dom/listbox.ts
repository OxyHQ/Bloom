// A select's list on the DOM (ADR 0004): Bloom's web `SelectContent` in a `FloatingPanel`
// (`select/Select.web.tsx`, `floating/FloatingPanel.tsx`), without React.
//
// - **The panel** is an anchored, non-modal surface: the floating material in the menu palette's
//   fill (`menu-palette.ts`), a 16px corner, 6px of padding, at least the trigger's width and
//   never under 266px, 4px under its trigger. It flips above when it does not fit below and is
//   clamped 8px inside the viewport (`overlay/dropdown-placement`). Its list scrolls past 240px.
// - **Rows** are `option`s: 28px at `md`, 8px in and 36px from the end, 14/20 text, the chosen one
//   with Bloom's check 8px from the end. Hover, focus and the chosen row share the highlight.
// - **Keys**, the ARIA listbox contract as Bloom's web does it: a keyboard open focuses the
//   chosen option (else the first); ArrowUp and ArrowDown step and stop at the ends, Home and End
//   jump; Enter and Space choose; Tab closes and hands focus back to the trigger. Escape closes
//   this list only (a select inside a dialog keeps the dialog), never during an IME composition.
// - **Dismissal**: the list is a modal surface (`FloatingPanel`'s default): a transparent layer
//   over the page catches the press outside it, which closes the list and goes no further (the
//   press that closes a menu activates nothing behind it, the trigger included). Focus inside the
//   list goes back to the trigger when it closes.
// - **Motion**: 150ms `ease-out` between the resting panel and `opacity 0, scale .95, blur 2px`,
//   from the side it opens on; closing, it takes no presses.

import { doc, el } from './core';
import { acquireRank, mountSurface, openLayers, rankZ, releaseRank } from './overlay';

/** One choice. */
export interface ListboxOption {
  readonly value: string;
  readonly label: string;
}

/** What opening a list needs. */
export interface ListboxOptions {
  /** The trigger: the list sits under it, and focus goes back to it. */
  readonly anchor: HTMLElement;
  readonly label: string;
  readonly options: readonly ListboxOption[];
  readonly selected: string;
  /** Opened from the keyboard: focus moves into the list. */
  readonly keyboard: boolean;
  /** A choice: the binding's write. */
  readonly choose: (value: string) => void;
  /** Asks the owner to close the list (it calls `close` on what this returns). */
  readonly dismiss: () => void;
}

/** An open list. */
export interface Listbox {
  readonly panel: HTMLElement;
  /** Focus into the list: the chosen option, else the first. */
  focus(): void;
  /** Closes it (its exit, then removed); focus inside it goes back to the trigger. */
  close(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** `RiCheckLine` (`icons/remix`), the select's indicator. */
const CHECK =
  'M9.9997 15.1709L19.1921 5.97852L20.6063 7.39273L9.9997 17.9993L3.63574 11.6354L5.04996 10.2212L9.9997 15.1709Z';
/** `SELECT_OFFSET`: the gap between the trigger and its list. */
const OFFSET = 4;
/** `VIEWPORT_GUTTER`: how close to the viewport's edge a surface may sit. */
const GUTTER = 8;
/** `MENU_WIDTH`: the list's floor. */
const MIN_WIDTH = 266;
/** `MENU_MOTION_DURATION`. */
const EXIT_MS = 150;

let ids = 0;

function check(): SVGSVGElement {
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('width', '16');
  s.setAttribute('height', '16');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = doc().createElementNS(SVG_NS, 'path');
  p.setAttribute('d', CHECK);
  p.setAttribute('fill', 'currentColor');
  s.appendChild(p);
  return s;
}

function isSpace(key: string): boolean {
  return key === ' ' || key === 'Spacebar';
}

/** Opens a select's list under `o.anchor`. */
export function openListbox(o: ListboxOptions): Listbox {
  const panel = el('div', 'bl-listbox bl-material bl-live bl-surface');
  panel.setAttribute('role', 'listbox');
  panel.setAttribute('aria-label', o.label);
  panel.id = `bl-listbox-${((ids += 1)).toString(36)}`;
  const list = el('div', 'bl-listbox-list');
  panel.appendChild(list);
  const rows: HTMLElement[] = [];
  for (const option of o.options) {
    const row = el('div', 'bl-option');
    row.setAttribute('role', 'option');
    row.setAttribute('aria-label', option.label);
    const chosen = option.value === o.selected;
    row.setAttribute('aria-selected', chosen ? 'true' : 'false');
    row.tabIndex = -1;
    const text = el('span', 'bl-option-text');
    text.textContent = option.label;
    row.appendChild(text);
    if (chosen) {
      const mark = el('span', 'bl-option-check');
      mark.appendChild(check());
      row.appendChild(mark);
    }
    row.addEventListener('click', () => {
      o.choose(option.value);
      o.dismiss();
    });
    rows.push(row);
    list.appendChild(row);
  }
  o.anchor.setAttribute('aria-controls', panel.id);
  // Inside an open modal, the list is part of its layer (outside it, the page under a modal is
  // inert), above the modal's own parts. Outside one it is a surface of its own: a rank in Bloom's
  // overlay registry, in Bloom's portal root in a React app, so it paints above every surface open
  // now.
  const layers = openLayers();
  const modal = layers[layers.length - 1]?.root;
  const rank = modal ? undefined : acquireRank();
  const z = String(rank === undefined ? 2 : rankZ(rank));
  const backdrop = el('div', 'bl-listbox-backdrop');
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.style.zIndex = z;
  panel.style.zIndex = z;
  backdrop.addEventListener('click', () => o.dismiss());
  if (modal) modal.append(backdrop, panel);
  else {
    mountSurface(backdrop);
    mountSurface(panel);
  }

  const place = () => {
    const a = o.anchor.getBoundingClientRect();
    const vw = doc().documentElement.clientWidth;
    const vh = doc().documentElement.clientHeight;
    panel.style.minWidth = `${Math.max(MIN_WIDTH, a.width)}px`;
    panel.style.maxHeight = `${Math.max(0, vh - GUTTER * 2)}px`;
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const below = a.bottom + OFFSET;
    const above = a.top - OFFSET - h;
    // Below when it fits; above when only that fits; else the side with more room, clamped.
    let top = below;
    let side = 'bottom';
    if (below + h > vh - GUTTER) {
      if (above >= GUTTER || a.top > vh - a.bottom) {
        top = above;
        side = 'top';
      }
    }
    top = Math.min(Math.max(top, GUTTER), Math.max(GUTTER, vh - GUTTER - h));
    const left = Math.min(Math.max(a.left, GUTTER), Math.max(GUTTER, vw - GUTTER - w));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.transformOrigin = side === 'bottom' ? 'top left' : 'bottom left';
  };
  place();
  // The chosen option in view, as react-aria's listbox does on open.
  const chosen = rows.find((r) => r.getAttribute('aria-selected') === 'true');
  if (chosen) {
    const top = chosen.offsetTop;
    const bottom = top + chosen.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }
  panel.classList.add('bl-listbox-in');

  const focus = () => (chosen ?? rows[0])?.focus({ preventScroll: true });
  if (o.keyboard) focus();

  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const current = (doc().activeElement as HTMLElement | null)?.closest(
      '.bl-option',
    ) as HTMLElement | null;
    if (current && (event.key === 'Enter' || isSpace(event.key))) {
      event.preventDefault();
      current.click();
      return;
    }
    const at = current ? rows.indexOf(current) : -1;
    const next =
      event.key === 'ArrowDown'
        ? Math.min(at + 1, rows.length - 1)
        : event.key === 'ArrowUp'
          ? Math.max(at - 1, 0)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? rows.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    rows[next]?.focus();
  };
  panel.addEventListener('keydown', onKey);

  // Escape and Tab close this list alone, wherever focus is (on an option, or still on the
  // trigger after a press opened it): on the document, before the window's listeners that would
  // dismiss a dialog under it or move focus inside it, which a prevented key leaves alone. Tab
  // leaves focus on the trigger.
  const onEscape = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      o.dismiss();
      o.anchor.focus({ preventScroll: true });
      return;
    }
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    o.dismiss();
  };
  doc().addEventListener('keydown', onEscape);

  const onLayout = () => place();
  globalThis.addEventListener('resize', onLayout);
  globalThis.addEventListener('scroll', onLayout, true);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (rank !== undefined) releaseRank(rank);
    panel.removeEventListener('keydown', onKey);
    doc().removeEventListener('keydown', onEscape);
    backdrop.remove();
    globalThis.removeEventListener('resize', onLayout);
    globalThis.removeEventListener('scroll', onLayout, true);
    if (o.anchor.getAttribute('aria-controls') === panel.id)
      o.anchor.removeAttribute('aria-controls');
    if (panel.contains(doc().activeElement)) o.anchor.focus({ preventScroll: true });
    panel.classList.remove('bl-listbox-in');
    panel.classList.add('bl-listbox-out');
    panel.style.pointerEvents = 'none';
    setTimeout(() => panel.remove(), EXIT_MS);
  };
  return { panel, focus, close };
}
