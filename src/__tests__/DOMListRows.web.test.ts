/** @jest-environment jsdom */
import { syncDOMListRows } from '../list/dom-list';
import { LIST_CSS, LIST_STYLE_ID } from '../list/list-style';
import * as styles from '../styles/adopt-style-sheet';

it('adopts its own list styles and keeps hover, focus and the current control in sync', () => {
  const sheet = jest.spyOn(styles, 'adoptStyleSheet');
  const list = document.createElement('div');
  list.innerHTML =
    '<div><button>First</button></div><div><a href="/next">Next</a></div><div><button disabled>Last</button></div>';
  const colors = { selectedFill: '#222', focusRing: '#ff0' };
  const first = list.querySelector('button')!;
  const next = list.querySelector('a')!;
  syncDOMListRows(list, { ...colors, currentIndex: 0 });
  expect(sheet).toHaveBeenCalledWith(LIST_STYLE_ID, LIST_CSS);
  expect(first.getAttribute('aria-current')).toBe('true');
  expect(first.parentElement?.getAttribute('data-interactive')).toBe('true');
  expect(first.hasAttribute('data-bloom-list-link')).toBe(true);
  expect(list.lastElementChild?.getAttribute('data-interactive')).toBe('false');
  syncDOMListRows(list, { ...colors, currentIndex: 1 });
  expect(first.hasAttribute('aria-current')).toBe(false);
  expect(next.parentElement?.getAttribute('data-active')).toBe('true');
  expect(next.getAttribute('aria-current')).toBe('true');
  expect(list.style.getPropertyValue('--bloom-list-ring')).toBe(colors.focusRing);
  syncDOMListRows(list, { ...colors, currentIndex: -1 });
  expect(list.querySelector('[aria-current]')).toBeNull();
});
