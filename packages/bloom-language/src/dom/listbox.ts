// A select's list on the DOM (ADR 0004): Bloom's web `SelectContent` in a `FloatingPanel`
// (`select/Select.web.tsx`, `floating/FloatingPanel.tsx`), without React. The panel, its placement,
// stacking, dismissal and motion are `floating.ts`'s; this is the list in it.
//
// - **The list** scrolls past 240px.
// - **Rows** are `option`s: 28px at `md`, 8px in and 36px from the end, 14/20 text, the chosen one
//   with Bloom's check 8px from the end. Hover, focus and the chosen row share the highlight.
// - **Keys**, the ARIA listbox contract as Bloom's web does it: a keyboard open focuses the
//   chosen option (else the first); ArrowUp and ArrowDown step and stop at the ends, Home and End
//   jump; Enter and Space choose; Tab closes and hands focus back to the trigger. Escape closes
//   this list only (a select inside a dialog keeps the dialog), never during an IME composition.

import { doc, el } from './core';
import { checkMark, openFloating } from './floating';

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

/** `MENU_WIDTH`: the list's floor. */
const MIN_WIDTH = 266;

let ids = 0;

function isSpace(key: string): boolean {
  return key === ' ' || key === 'Spacebar';
}

/** Opens a select's list under `o.anchor`. */
export function openListbox(o: ListboxOptions): Listbox {
  const panel = el('div', 'bl-floating bl-listbox bl-material bl-live bl-surface');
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
      mark.appendChild(checkMark());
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
  const floating = openFloating({
    anchor: o.anchor,
    trigger: o.anchor,
    panel,
    minWidth: MIN_WIDTH,
    dismiss: o.dismiss,
  });
  // The chosen option in view, as react-aria's listbox does on open.
  const chosen = rows.find((r) => r.getAttribute('aria-selected') === 'true');
  if (chosen) {
    const top = chosen.offsetTop;
    const bottom = top + chosen.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }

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

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    panel.removeEventListener('keydown', onKey);
    if (o.anchor.getAttribute('aria-controls') === panel.id)
      o.anchor.removeAttribute('aria-controls');
    floating.close();
  };
  return { panel, focus, close };
}
