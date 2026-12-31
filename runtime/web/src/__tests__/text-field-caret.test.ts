/** @jest-environment jsdom */
// The caret of a DOM text field stays where the person put it: typing, deleting and pasting at the start or in the middle leave it
// after what was typed, an input method's composition (CJK, accents, dead keys) is never written over, and a binding that changes
// the text (a limit, a rule of its own) or a change from code keeps the caret in place in the text around it (`writeFieldText`).

import { mount, Search, SecureField, TextEditor, TextField } from '../index';
import { $signal } from '../reactive';
import { mapOffset } from '../field-text';
import type { TextBinding } from '../text-field';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = '';
});

type Binding = TextBinding;

function draw(make: (b: Binding) => HTMLElement, initial: string, transform = (v: string) => v) {
  const [get, set] = $signal(initial);
  const host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(() => make([get, (v: string) => set(transform(v))]), host);
  const input = host.querySelector('input, textarea') as HTMLInputElement;
  input.focus();
  return { input, get, set };
}

/** The browser's edit: `text` replaces the selection (or the `back` characters before the caret), the caret after it, `input` fires. */
function edit(
  input: HTMLInputElement,
  start: number,
  end: number,
  text: string,
  inputType = 'insertText',
) {
  const v = input.value;
  input.value = v.slice(0, start) + text + v.slice(end);
  input.setSelectionRange(start + text.length, start + text.length);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType }));
}

const caret = (input: HTMLInputElement) => [input.value, input.selectionStart, input.selectionEnd];

const fields: [string, (b: Binding) => HTMLElement][] = [
  ['TextField', (b) => TextField(b, 'Name')],
  ['SecureField', (b) => SecureField(b, 'Password')],
  ['TextEditor', (b) => TextEditor(b, 'Body')],
  ['Search', (b) => Search(b)],
];

describe.each(fields)('%s', (_, make) => {
  it('keeps the caret at the start and in the middle while typing, deleting and pasting', async () => {
    const { input, get } = draw(make, 'hello');
    edit(input, 0, 0, 'X');
    await settle();
    expect(caret(input)).toEqual(['Xhello', 1, 1]);
    edit(input, 3, 3, 'YZ');
    await settle();
    expect(caret(input)).toEqual(['XheYZllo', 5, 5]);
    edit(input, 1, 2, '', 'deleteContentBackward');
    await settle();
    expect(caret(input)).toEqual(['XeYZllo', 1, 1]);
    edit(input, 1, 1, 'pasted ', 'insertFromPaste');
    await settle();
    expect(caret(input)).toEqual(['Xpasted eYZllo', 8, 8]);
    expect(get()).toBe('Xpasted eYZllo');
  });

  it('writes nothing over a composition, and keeps the caret after it commits', async () => {
    // The binding changes what it is given (upper case): the composing text is still the input method's.
    const { input, get } = draw(make, 'AB', (v) => v.toUpperCase());
    await settle();
    expect(input.value).toBe('AB');
    input.setSelectionRange(1, 1);
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    edit(input, 1, 1, 'n', 'insertCompositionText');
    await settle();
    edit(input, 1, 2, 'ni', 'insertCompositionText');
    await settle();
    // The marked text stays as the input method draws it.
    expect(caret(input)).toEqual(['AniB', 3, 3]);
    edit(input, 1, 3, 'に', 'insertCompositionText');
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'に' }));
    await settle();
    expect(get()).toBe('AにB');
    expect(caret(input)).toEqual(['AにB', 2, 2]);
  });

  it('accepts a suggested draft after the keyboard leaves without a compositionend', async () => {
    const { input, get, set } = draw(make, 'Hola');
    // Android may mark the word on a caret move and never end it after Select All, Delete.
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    edit(input, 0, 4, '', 'deleteContentBackward');
    await settle();
    expect(get()).toBe('');
    input.blur();
    set('An idea');
    await settle();
    expect(input.value).toBe('An idea');
    input.focus();
    edit(input, 7, 7, '!');
    await settle();
    expect(get()).toBe('An idea!');
  });

  it("keeps the caret in place when the binding changes the person's text", async () => {
    const { input } = draw(make, 'abc', (v) => v.toLowerCase());
    edit(input, 1, 1, 'Q');
    await settle();
    expect(caret(input)).toEqual(['aqbc', 2, 2]);
  });

  it('keeps the caret in the text around a change from code', async () => {
    const { input, set } = draw(make, 'world');
    input.setSelectionRange(2, 2);
    set('hello world');
    await settle();
    expect(caret(input)).toEqual(['hello world', 8, 8]);
    // At the end, it stays at the end.
    input.setSelectionRange(11, 11);
    set('hello world!');
    await settle();
    expect(caret(input)).toEqual(['hello world!', 12, 12]);
  });
});

describe('mapOffset', () => {
  it('keeps an offset before, after and at the end of a change', () => {
    expect(mapOffset('hello', 'Xhello', 0)).toBe(0);
    expect(mapOffset('hello', 'Xhello', 3)).toBe(4);
    expect(mapOffset('hello', 'hello!', 5)).toBe(6);
    expect(mapOffset('he  llo', 'he llo', 4)).toBe(3);
    // Inside the replaced text: just after its replacement.
    expect(mapOffset('abcdef', 'abXYef', 3)).toBe(4);
  });

  it('never stands between the halves of a surrogate pair', () => {
    // 😀 is 😀, 😁 is 😁: they share their first half.
    expect(mapOffset('a😀b', 'a😁b', 2)).toBe(3);
    expect(mapOffset('a😀b', 'a😁b', 1)).toBe(1);
  });
});
