/** @jest-environment jsdom */
// A VirtualList whose rows are values made again on each pass (a struct per row, `rows()` reading the query) keeps every row whose
// value is the same: a search field in the list's first row stays the one input, with its focus and its caret, while the person
// types and the rows under it change. Before, the list kept a row by the item itself, a new object after each keystroke: every row
// was made again, and the field's new input, focused by `.autoFocus()`, put the caret at the end (Mention's Search: a letter typed at
// the start of the query jumped the caret to its end). A row whose value changed is drawn again with it, as a new value always was;
// `for` rows kept by their item (`$each` without a key) keep theirs the same way.

import { $each, mount, m$autoFocus, Search, Text, VirtualList, VStack } from '../index';
import { $r, $signal, onCleanup } from '../reactive';

interface Row {
  readonly id: string;
  readonly kind: string;
  readonly term: string;
  readonly values: readonly string[];
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  globalThis.requestAnimationFrame = ((f: FrameRequestCallback) =>
    setTimeout(() => f(0), 0)) as never;
});

/** Types `text` where the caret is, as the browser does: the value changes, the caret follows the text typed, `input` fires. */
function typeAt(input: HTMLInputElement, at: number, text: string): void {
  input.setSelectionRange(at, at);
  const value = input.value;
  input.value = value.slice(0, at) + text + value.slice(at);
  input.setSelectionRange(at + text.length, at + text.length);
  input.dispatchEvent(
    new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }),
  );
}

function screen() {
  const [query, setQuery] = $signal('hello');
  const built: string[] = [];
  const root = document.getElementById('root')!;
  // As Mention's `SearchScreen.rows()`: the rows are new objects on each pass; the field's row is always the same value.
  const rows = (): Row[] => {
    const q = query();
    return [
      { id: 'field', kind: 'field', term: '', values: Object.freeze([]) },
      { id: 'band', kind: 'band', term: '', values: Object.freeze(['all', 'posts']) },
      { id: 'status', kind: 'status', term: q, values: Object.freeze([]) },
    ];
  };
  mount(
    () =>
      VirtualList($r(rows), ({ item }: { item: Row }) => {
        built.push(item.id);
        onCleanup(() => built.push(`-${item.id}`));
        if (item.kind === 'field') return m$autoFocus(Search([query, setQuery]));
        return Text(`${item.kind} ${item.term}`);
      }),
    root,
  );
  return { root, built, query };
}

it('keeps the field row, its input and its caret while the query changes', async () => {
  const { root, built, query } = screen();
  await settle();
  await settle();
  const input = root.querySelector('input') as HTMLInputElement;
  expect(document.activeElement).toBe(input);
  built.length = 0;

  typeAt(input, 0, 'X');
  await settle();
  await settle();
  expect(query()).toBe('Xhello');
  expect(root.querySelector('input')).toBe(input);
  expect(document.activeElement).toBe(input);
  expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(['Xhello', 1, 1]);

  typeAt(input, 3, 'Y');
  await settle();
  await settle();
  expect([input.value, input.selectionStart]).toEqual(['XheYllo', 4]);
  expect(root.querySelector('input')).toBe(input);
  // Only the row whose value changed was drawn again.
  expect(built.filter((b) => b.includes('field') || b.includes('band'))).toEqual([]);
  expect(built.filter((b) => b === 'status')).toHaveLength(2);
  expect(root.textContent).toContain('status XheYllo');
});

it('draws a row whose value changed again, and keeps the others', async () => {
  const [items, setItems] = $signal<Row[]>([
    { id: 'a', kind: 'k', term: 'one', values: ['x'] },
    { id: 'b', kind: 'k', term: 'two', values: [] },
  ]);
  const root = document.getElementById('root')!;
  mount(() => VirtualList(items, ({ item }: { item: Row }) => Text(item.term)), root);
  await settle();
  const [a, b] = [...root.querySelectorAll('.bl-vlist-row')];
  setItems([
    { id: 'a', kind: 'k', term: 'one', values: ['x'] },
    { id: 'b', kind: 'k', term: 'three', values: [] },
  ]);
  await settle();
  const after = [...root.querySelectorAll('.bl-vlist-row')];
  expect(after.map((r) => r.textContent)).toEqual(['one', 'three']);
  expect(after[0]).toBe(a);
  expect(after[1]).not.toBe(b);
});

it("keeps a `for` row whose item is a value equal to the one before, with its field's input", async () => {
  const [items, setItems] = $signal<Row[]>([{ id: 'f', kind: 'field', term: '', values: [] }]);
  const [query, setQuery] = $signal('ab');
  const root = document.getElementById('root')!;
  mount(() => VStack($each(items, () => Search([query, setQuery]))), root);
  await settle();
  const input = root.querySelector('input') as HTMLInputElement;
  setItems([{ id: 'f', kind: 'field', term: '', values: [] }]);
  await settle();
  expect(root.querySelector('input')).toBe(input);
  setItems([{ id: 'f', kind: 'field', term: 'changed', values: [] }]);
  await settle();
  expect(root.querySelector('input')).not.toBe(input);
});
