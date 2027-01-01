import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import { LIST_CSS, LIST_STYLE_ID } from './list-style';

export interface DOMListRowOptions {
  /** Index of the current row, or -1 when there is no keyboard selection. */
  currentIndex: number;
  selectedFill: string;
  focusRing: string;
}

/**
 * Give a DOM-rendered list Bloom ListItem's hover, focus ring and current-row
 * semantics. Each direct child is a row around its own button or link. Run
 * after the renderer commits its rows or the current index or theme changes.
 */
export function syncDOMListRows(list: HTMLElement, options: DOMListRowOptions): void {
  adoptStyleSheet(LIST_STYLE_ID, LIST_CSS);
  list.style.setProperty('--bloom-list-selected', options.selectedFill);
  list.style.setProperty('--bloom-list-ring', options.focusRing);
  for (let i = 0; i < list.children.length; i++) {
    const row = list.children[i] as HTMLElement;
    const control = row.querySelector<HTMLElement>(
      ':scope > :is(button, a[href], [role="button"], [role="link"])',
    );
    if (!control) continue;
    const current = i === options.currentIndex;
    row.dataset.bloomListRow = '';
    row.dataset.interactive = String(!control.matches(':disabled,[aria-disabled="true"]'));
    row.dataset.active = String(current);
    control.dataset.bloomListLink = '';
    if (current) control.setAttribute('aria-current', 'true');
    else control.removeAttribute('aria-current');
  }
}
