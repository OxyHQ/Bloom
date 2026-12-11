/** @jest-environment jsdom */
/**
 * A list's row that is an `if … else`, each arm keyed by its `.id`, is kept by that key. Kept by its item instead, a row over a value
 * (a struct) was made again after every edit, the item being a new value each time: Mention's composer, whose box's row is such an
 * `if`, drew a new field with fresh `@State` on each key typed, its caret (`.caret($caret)`, starting at 0) put back at the start, so
 * "hola" came out "aloh".
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const { NoteList } = require('./bloom/for-row-key-if.bloom') as {
  NoteList: (props: Record<string, never>) => Node;
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Types `ch` as a browser does: at the field's caret, then its input event (the field in `host` now, focused or not). */
function type(host: HTMLElement, ch: string) {
  const field = host.querySelector('textarea') as HTMLTextAreaElement;
  const at = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? at;
  field.value = field.value.slice(0, at) + ch + field.value.slice(end);
  field.setSelectionRange(at + ch.length, at + ch.length);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

it('keeps the field of a row whose .id is in an if arm while its item changes', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  host.append(NoteList({}));
  await settle();
  const field = host.querySelector('textarea') as HTMLTextAreaElement;
  expect(field).not.toBeNull();
  field.focus();
  for (const ch of 'hola') {
    type(host, ch);
    await settle();
    await settle();
  }
  const now = host.querySelector('textarea') as HTMLTextAreaElement;
  // What was typed, in order, with the caret at its end, in the same field, never made again.
  expect(now.value).toBe('hola');
  expect(now.selectionStart).toBe(4);
  expect(now.selectionEnd).toBe(4);
  expect(now).toBe(field);
  host.remove();
});
