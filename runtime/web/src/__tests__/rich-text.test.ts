/** @jest-environment jsdom */
// `RichTextField` on the DOM (`stdlib/Bloom/rich-text.ts`): the app's value is drawn from its sanitised tree on the first frame (text that
// looks like markup stays text), what the person writes is reported once and never written back, an input method's composition is
// reported when it ends, a paste is plain text, and a command acts on the selection kept while a toolbar had the focus.

const effects: (() => unknown)[] = [];
jest.mock(
  '@oxy.so/bloom-language/dom',
  () => ({
    $effect: (fn: () => unknown) => effects.push(fn),
    untrack: (fn: () => unknown) => fn(),
  }),
  { virtual: true },
);

import {
  editorValue,
  richTextFormats,
  richTextRun,
  richTextSession,
  richTextSurface,
} from '../../../../stdlib/Bloom/rich-text';

afterEach(() => {
  document.body.innerHTML = '';
  effects.length = 0;
  jest.restoreAllMocks();
});

interface Mounted {
  editor: HTMLElement;
  session: ReturnType<typeof richTextSession>;
  written: string[];
  composing: boolean[];
  set: (value: string) => void;
}

/** A field over a value the test holds, its tree built as the Bloom side builds it for plain paragraphs. */
function mount(initial: string, trees: Record<string, unknown[]> = {}): Mounted {
  let value = initial;
  const written: string[] = [];
  const composing: boolean[] = [];
  const session = richTextSession();
  const editor = richTextSurface(
    session,
    () => value,
    (next) => {
      value = next;
      written.push(next);
    },
    (html) => JSON.stringify(trees[html] ?? [html]),
    (html) => html,
    (text) => text,
    'Message',
    'Message body',
    4,
    false,
    () => {},
    (on) => composing.push(on),
  ) as HTMLElement;
  document.body.appendChild(editor);
  return {
    editor,
    session,
    written,
    composing,
    set: (next) => {
      value = next;
      for (const effect of effects) effect();
    },
  };
}

describe('RichTextField on the DOM', () => {
  test('the first frame holds the app value, built as nodes', () => {
    const { editor } = mount('<p>Hi</p>', {
      '<p>Hi</p>': [['p', {}, ['<img src=x onerror=alert(1)>']]],
    });
    expect(editor.getAttribute('contenteditable')).toBe('true');
    expect(editor.getAttribute('role')).toBe('textbox');
    expect(editor.getAttribute('aria-label')).toBe('Message body');
    expect(editor.querySelector('p')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(editor.querySelector('img')).toBeNull();
    expect(editor.hasAttribute('data-empty')).toBe(false);
  });

  test('an empty field shows its placeholder', () => {
    const { editor } = mount('');
    expect(editor.hasAttribute('data-empty')).toBe(true);
    expect(editor.getAttribute('data-placeholder')).toBe('Message');
  });

  test('what the person writes is reported, and not written back under the caret', () => {
    const { editor, written, set } = mount('');
    editor.innerHTML = 'Hello<br>there';
    editor.dispatchEvent(new Event('input'));
    expect(written).toEqual(['Hello<br>there']);
    const text = editor.firstChild;
    set('Hello<br>there');
    expect(editor.firstChild).toBe(text);
  });

  test('a value the app writes replaces the content', () => {
    const { editor, set } = mount('a', { b: [['b', {}, ['bold']]] });
    set('b');
    expect(editor.innerHTML).toBe('<b>bold</b>');
  });

  test('an input method composes before anything is reported', () => {
    const { editor, written, composing } = mount('');
    editor.dispatchEvent(new Event('compositionstart'));
    editor.innerHTML = 'に';
    editor.dispatchEvent(new Event('input'));
    expect(written).toEqual([]);
    editor.dispatchEvent(new Event('compositionend'));
    expect(written).toEqual(['に']);
    expect(composing).toEqual([true, false]);
  });

  test('a paste is taken as plain text', () => {
    const { editor } = mount('');
    const exec = jest.fn();
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    const paste = new Event('paste', { cancelable: true }) as Event & { clipboardData: unknown };
    paste.clipboardData = { getData: (type: string) => (type === 'text/plain' ? '<b>x</b>' : '') };
    editor.dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
    expect(exec).toHaveBeenCalledWith('insertText', false, '<b>x</b>');
  });

  test('a command runs on the field and reports the new value', () => {
    const { editor, session, written } = mount('');
    const exec = jest.fn(() => {
      editor.innerHTML = '<b>x</b>';
      return true;
    });
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    (document as unknown as { queryCommandState: unknown }).queryCommandState = () => false;
    richTextRun(session, 'bold', '');
    expect(exec).toHaveBeenCalledWith('bold', false, undefined);
    expect(written).toEqual(['<b>x</b>']);
    expect(richTextFormats()).toBe(true);
  });
});

describe('what the field reports', () => {
  test('is empty only for a DOM that holds nothing', () => {
    expect(editorValue('', '')).toBe('');
    expect(editorValue('<br>', '')).toBe('');
  });

  test('keeps the blank lines and the leading spaces the person typed', () => {
    expect(editorValue('<div><br></div><div><br></div>', '')).toBe(
      '<div><br></div><div><br></div>',
    );
    expect(editorValue('&nbsp;', ' ')).toBe('&nbsp;');
    expect(editorValue(' ', ' ')).toBe(' ');
    expect(editorValue('<img src="x">', '')).toBe('<img src="x">');
  });
});
