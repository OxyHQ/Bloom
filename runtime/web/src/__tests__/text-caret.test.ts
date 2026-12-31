/** @jest-environment jsdom */
// `.caret($at)` and `.onKeyCommand { key in … }` on the DOM's text fields and editors: the caret's UTF-16 offset written as the
// person moves it and moved by the binding (after a text written in the same change), and the keys an autocomplete takes first.

import { m$caret, m$onKeyCommand, mount, Search, TextEditor, TextField } from '../index';
import { $signal } from '../reactive';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLTextAreaElement | HTMLInputElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.querySelector('input, textarea') as HTMLInputElement;
}

afterEach(async () => {
  // What the fields queued (a caret read after an event) runs before the window goes.
  await settle();
  dispose?.();
  dispose = undefined;
  host?.remove();
  await settle();
});

describe('.caret', () => {
  it('writes the caret as the person types or moves it, in UTF-16 units', async () => {
    const [text, setText] = $signal('');
    const [caret, setCaret] = $signal(0);
    const input = draw(() => m$caret(TextEditor([text, setText], 'Post'), [caret, setCaret]));
    await settle();
    input.focus();
    input.value = 'hi 👋 @na';
    input.setSelectionRange(9, 9);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(text()).toBe('hi 👋 @na');
    // The emoji is two UTF-16 units.
    expect(caret()).toBe(9);
    input.setSelectionRange(3, 3);
    input.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(caret()).toBe(3);
  });

  it('keeps a search selection while reporting its UTF-16 end', async () => {
    const query = $signal('a🌱 bloom');
    const [caret, setCaret] = $signal(2);
    const input = draw(() => m$caret(Search(query), [caret, setCaret]));
    await settle();
    expect(input.selectionEnd).toBe(1);
    input.focus();
    input.setSelectionRange(1, 3);
    document.dispatchEvent(new Event('selectionchange'));
    await settle();
    expect(caret()).toBe(3);
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3]);
    setCaret(4);
    await settle();
    expect([input.selectionStart, input.selectionEnd]).toEqual([4, 4]);
  });

  it('moves the caret where the binding says, after the text written in the same change', async () => {
    const [text, setText] = $signal('hello @na world');
    const [caret, setCaret] = $signal(9);
    const input = draw(() => m$caret(TextField([text, setText], 'Post'), [caret, setCaret]));
    input.focus();
    await settle();
    expect(input.selectionStart).toBe(9);
    // An autocomplete puts the handle in and the caret after it and its space.
    setText('hello @nate world');
    setCaret(12);
    await settle();
    expect(input.value).toBe('hello @nate world');
    expect(input.selectionStart).toBe(12);
    expect(input.selectionEnd).toBe(12);
    // Past the end is the end.
    setCaret(99);
    await settle();
    expect(input.selectionStart).toBe(input.value.length);
  });
});

describe('.onKeyCommand', () => {
  it('is asked about the list keys first, and a true answer keeps the key from the field', async () => {
    const [text, setText] = $signal('');
    const seen: string[] = [];
    let take = true;
    const submitted: string[] = [];
    const input = draw(() =>
      m$onKeyCommand(TextEditor([text, setText], 'Post'), (key: string) => {
        seen.push(key);
        return take;
      }),
    );
    host.addEventListener('keydown', (event) => submitted.push(event.key));
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape', 'Backspace']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    expect(seen).toEqual(['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape', 'Backspace']);
    expect(submitted).toEqual([]);
    // Other keys, a held modifier and a false answer leave the key to the field.
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }),
    );
    input.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    take = false;
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    expect(seen).toEqual(['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape', 'Backspace', 'Enter']);
  });
});
