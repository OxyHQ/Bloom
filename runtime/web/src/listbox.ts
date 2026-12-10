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

import { glass } from './glass';
import { doc, el } from './core';
import { checkMark, openFloating } from './floating';

/** One choice. */
export interface ListboxOption {
  readonly value: string;
  readonly label: string;
  /** What leads the row (a country's flag), built for it. */
  readonly leading?: () => Element;
  /** A quieter text that ends the row (a country's calling code). */
  readonly detail?: string;
  /** Shown but not chosen (a picker's disabled option): it is faded and a press or Enter on it does nothing. */
  readonly disabled?: boolean;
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
  /** The list's own width (the country list's 220), in place of the menu's floor. */
  readonly width?: number;
  /** A class of the panel's own, for a list drawn its own way. */
  readonly className?: string;
  /** `false`: no check on the chosen row (its highlight marks it), and no gutter for one. */
  readonly checks?: boolean;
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
  const panel = el('div', 'bl-floating bl-listbox bl-surface');
  glass(panel, true, 'overlay');
  if (o.className) panel.classList.add(o.className);
  if (o.width !== undefined) panel.style.width = `${o.width}px`;
  const checks = o.checks !== false;
  panel.setAttribute('role', 'listbox');
  panel.setAttribute('aria-label', o.label);
  panel.id = `bl-listbox-${((ids += 1)).toString(36)}`;
  const list = el('div', 'bl-listbox-list');
  panel.appendChild(list);
  const rows: HTMLElement[] = [];
  for (const option of o.options) {
    const row = el('div', checks ? 'bl-option' : 'bl-option bl-option-plain');
    row.setAttribute('role', 'option');
    row.setAttribute('aria-label', option.label);
    const chosen = option.value === o.selected;
    row.setAttribute('aria-selected', chosen ? 'true' : 'false');
    row.tabIndex = -1;
    if (option.disabled) row.setAttribute('aria-disabled', 'true');
    if (option.leading) row.appendChild(option.leading());
    const text = el('span', 'bl-option-text');
    text.textContent = option.label;
    row.appendChild(text);
    if (option.detail !== undefined) {
      const detail = el('span', 'bl-option-detail');
      detail.textContent = option.detail;
      row.appendChild(detail);
    }
    if (chosen && checks) {
      const mark = el('span', 'bl-option-check');
      mark.appendChild(checkMark());
      row.appendChild(mark);
    }
    row.addEventListener('click', () => {
      if (option.disabled) return;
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
    minWidth: o.width ?? MIN_WIDTH,
    dismiss: o.dismiss,
  });
  // The chosen option in view, as react-aria's listbox does on open.
  const chosen = rows.find((r) => r.getAttribute('aria-selected') === 'true');
  // The browser puts it in view (nearest edge, nothing else scrolls): the script reads no offset or size.
  chosen?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' as ScrollBehavior });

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
