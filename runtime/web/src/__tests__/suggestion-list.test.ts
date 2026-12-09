/** @jest-environment jsdom */
// `SuggestionList(kind, rows, options)` on the DOM (`suggestion-list.ts`): its rows (mark, label, handle, description, group headings), the
// active row (options, `.activeIndex`, the pointer), choosing, "Searching…" and "No results", listbox semantics, and that a press never
// takes the focus from the text being typed.

import { $r, $signal, m$activeIndex, m$loading, SuggestionList } from '../index';
import type { SuggestionListOptions, SuggestionRow } from '../suggestion-list';

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
const rows = (list: HTMLElement) =>
  Array.from(list.querySelectorAll<HTMLElement>('.bl-suggestion-row'));

const people: SuggestionRow[] = [
  { id: 'a', label: 'Ada Lovelace', handle: '@ada', avatar: 'https://a.test/ada.png' },
  { id: 'b', label: 'Alan Turing', handle: '@alan', description: 'Computing' },
  { id: 'c', label: 'Grace Hopper', handle: '@grace', disabled: true },
];

afterEach(() => {
  document.body.innerHTML = '';
});

test('its rows: the mark, the label and handle, a second line, as a listbox of options', () => {
  const list = SuggestionList('mention', people, { label: 'People' });
  document.body.append(list);
  expect(list.getAttribute('role')).toBe('listbox');
  expect(list.getAttribute('aria-label')).toBe('People');
  const [ada, alan, grace] = rows(list);
  expect(ada.getAttribute('role')).toBe('option');
  expect(ada.querySelector('img')?.getAttribute('src')).toBe('https://a.test/ada.png');
  expect(alan.querySelector('.bl-suggestion-mark')?.textContent).toBe('A');
  expect(ada.querySelector('.bl-suggestion-label')?.textContent).toBe('Ada Lovelace');
  expect(ada.querySelector('.bl-suggestion-handle')?.textContent).toBe('@ada');
  expect(alan.querySelector('.bl-suggestion-description')?.textContent).toBe('Computing');
  expect(grace.getAttribute('aria-disabled')).toBe('true');
});

test('a command shows its slash, an emoji itself, and a heading where the group changes', () => {
  const commands = SuggestionList('command', [
    { id: 'p', label: 'poll', group: 'Post' },
    { id: 'q', label: 'quote', group: 'Post' },
    { id: 's', label: 'settings', group: 'App' },
  ]);
  expect(rows(commands)[0].querySelector('.bl-suggestion-mark')?.textContent).toBe('/');
  expect(
    Array.from(commands.querySelectorAll('.bl-suggestion-group')).map((g) => g.textContent),
  ).toEqual(['Post', 'App']);
  const emoji = SuggestionList('emoji', [{ id: 'smile', label: ':smile:', emoji: '😄' }]);
  expect(emoji.querySelector('.bl-suggestion-emoji')?.textContent).toBe('😄');
});

test('choosing a row calls onSelectSuggestion with the row and its index; a disabled row cannot be chosen', () => {
  const picked: Array<[string, number]> = [];
  const list = SuggestionList('mention', people, {
    onSelectSuggestion: (row, index) => picked.push([row.id, index]),
  });
  document.body.append(list);
  rows(list)[1].click();
  rows(list)[2].click();
  expect(picked).toEqual([['b', 1]]);
});

test('the active row follows the options and `.activeIndex`, and the pointer reports it', async () => {
  const [active, setActive] = $signal(0);
  const reported: number[] = [];
  const list = SuggestionList(
    'mention',
    people,
    $r(() => ({
      activeIndex: active(),
      onActiveIndexChange: (index: number) => reported.push(index),
    })),
  );
  document.body.append(list);
  expect(rows(list)[0].getAttribute('aria-selected')).toBe('true');
  expect(list.getAttribute('aria-activedescendant')).toBe(rows(list)[0].id);
  setActive(1);
  await flush();
  expect(rows(list)[1].classList.contains('bl-suggestion-active')).toBe(true);
  expect(rows(list)[0].getAttribute('aria-selected')).toBe('false');
  const enter = new Event('pointerenter');
  Object.defineProperty(enter, 'pointerType', { value: 'mouse' });
  rows(list)[2].dispatchEvent(enter);
  expect(reported).toEqual([2]);
  expect(rows(list)[2].getAttribute('aria-selected')).toBe('true');

  const own = m$activeIndex(SuggestionList('mention', people), 1) as HTMLElement;
  await flush();
  expect(rows(own)[1].getAttribute('aria-selected')).toBe('true');
});

test('searching, nothing found, and nothing at all', async () => {
  const [found, setFound] = $signal<readonly SuggestionRow[]>([]);
  const [opts, setOpts] = $signal<SuggestionListOptions>({
    loading: true,
    loadingLabel: 'Buscando…',
  });
  const list = SuggestionList('mention', found, opts);
  expect(list.textContent).toBe('Buscando…');
  setOpts({ loading: false, showEmpty: true });
  await flush();
  expect(list.textContent).toBe('No results');
  setOpts({});
  await flush();
  expect(list.classList.contains('bl-suggestion-list-empty')).toBe(true);
  setFound(people);
  await flush();
  expect(rows(list)).toHaveLength(3);
  expect(list.classList.contains('bl-suggestion-list-empty')).toBe(false);
  const loading = m$loading(SuggestionList('mention', []), true) as HTMLElement;
  await flush();
  expect(loading.textContent).toBe('Searching…');
});

test('a press on the list keeps the focus where it is', () => {
  const field = document.createElement('textarea');
  const list = SuggestionList('mention', people);
  document.body.append(field, list);
  field.focus();
  const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  rows(list)[0].dispatchEvent(press);
  expect(press.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(field);
});
