/**
 * @jest-environment jsdom
 */
// The DOM's TextField, SecureField and Search against Bloom's own (`text-field/TextField.tsx`,
// `search/Search.tsx`) and react-native-web's `TextInput`: the input's attributes, its value and
// keys, the reveal eye, the clear button, and the words and geometry generated from Bloom.
// Bloom's text-field palette reaches its web font loader, whose font files jest cannot load.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Search,
  SecureField,
  TextEditor,
  TextField,
  m$autocorrect,
  m$contentType,
  m$disabled,
  m$foreground,
  m$editable,
  m$floatingLabel,
  m$focused,
  m$font,
  m$id,
  m$inputMode,
  m$invalid,
  m$keyboard,
  m$label,
  m$maxLength,
  m$multiline,
  m$onClearText,
  m$onSubmit,
  m$padding,
  m$placeholder,
  m$revealable,
  m$shape,
  m$size,
  m$submitLabel,
  m$testID,
  m$textAlign,
  m$textShadow,
  m$tracking,
  localeChanged,
  provideCatalogLookup,
} from '../index';
import { $r, $signal } from '../reactive';
import { insert } from '../core';
import { $provide, environmentValues } from '../environment';
import { STYLESHEET } from '../styles.generated';

// The generator's sources: the English words (`scripts/dom/inputs.json`) and the colour and paint engine's text field geometry.
import INPUTS from '../../scripts/dom/inputs.json';
import { textField } from '../paint-engine';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function text(initial = '') {
  const [get, set] = $signal(initial);
  return [get, set] as const;
}

function placed<T extends HTMLElement>(e: T): T {
  document.body.appendChild(e);
  return e;
}

const inputOf = (e: HTMLElement) => e.querySelector('input') as HTMLInputElement;

function typeInto(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function key(input: HTMLInputElement | HTMLTextAreaElement, init: KeyboardEventInit) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  input.dispatchEvent(event);
  return event;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("TextField: Bloom's TextField on the DOM", () => {
  test("react-native-web's attributes, the label its name and placeholder, the chrome behind", () => {
    const field = TextField(text(), 'Name');
    const input = inputOf(field);
    expect(field.className).toBe('bl-tf bl-tf-md');
    expect(input.getAttribute('aria-label')).toBe('Name');
    expect(input.getAttribute('placeholder')).toBe('Name');
    expect(input.getAttribute('autocapitalize')).toBe('sentences');
    expect(input.getAttribute('autocomplete')).toBe('on');
    expect(input.getAttribute('autocorrect')).toBe('on');
    expect(input.getAttribute('spellcheck')).toBe('true');
    expect(input.getAttribute('dir')).toBe('auto');
    expect(input.hasAttribute('type')).toBe(false);
    expect([...field.children].map((c) => c.className)).toEqual([
      'bl-tf-input',
      'bl-tf-paint bl-glass',
      'bl-tf-rest',
      'bl-tf-ring',
    ]);
  });

  test('a placeholder of its own, and none at all', () => {
    const own = m$placeholder(TextField(text(), 'Code'), '6 digits');
    expect(inputOf(own).getAttribute('placeholder')).toBe('6 digits');
    const none = m$placeholder(TextField(text(), 'Code'), null);
    expect(inputOf(none).hasAttribute('placeholder')).toBe(false);
  });

  test('typing writes the binding; a binding that refuses the change keeps its text', async () => {
    const [get, set] = text('a');
    const field = TextField([get, set], 'Name');
    const input = inputOf(field);
    expect(input.value).toBe('a');
    typeInto(input, 'ab');
    expect(get()).toBe('ab');
    set('xyz');
    await flush();
    expect(input.value).toBe('xyz');
    const refusing = TextField([get, () => {}], 'Name');
    const held = inputOf(refusing);
    typeInto(held, 'nope');
    await flush();
    expect(held.value).toBe('xyz');
  });

  test('keeps the composing range until the browser commits, even when the binding normalizes it', async () => {
    const [read, write] = text('hello');
    const [many, setMany] = $signal(false);
    const field = placed(
      m$multiline(TextField([read, (draft) => write(draft.toUpperCase())], 'Message'), many),
    );
    const editor = inputOf(field);
    editor.focus();
    editor.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    typeInto(editor, 'hello é');
    setMany(true);
    editor.setSelectionRange(6, 7);
    await flush();
    expect([editor.value, editor.selectionStart, editor.selectionEnd]).toEqual(['hello é', 6, 7]);
    expect(key(editor, { key: 'Enter' }).defaultPrevented).toBe(false);
    editor.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await flush();
    const textarea = field.querySelector('textarea');
    expect(textarea?.value).toBe('HELLO É');
    expect(document.activeElement).toBe(textarea);
  });

  test('a deferred multiline change completes when a composing field loses focus', async () => {
    const [many, setMany] = $signal(false);
    const field = placed(m$multiline(TextField(text('first line'), 'Message'), many));
    const input = inputOf(field);
    input.focus();
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    setMany(true);
    await flush();
    expect(field.querySelector('input')).toBe(input);
    input.blur();
    await flush();
    expect(field.querySelector('textarea')?.value).toBe('first line');
    expect(document.activeElement).toBe(document.body);
  });

  test('multiline keeps the draft, selection and focus and accepts a newline without submitting', async () => {
    const draft = text('first line');
    const [many, setMany] = $signal(false);
    const submit = jest.fn();
    const field = placed(m$multiline(m$onSubmit(TextField(draft, 'Message'), submit), many));
    const single = inputOf(field);
    single.focus();
    single.setSelectionRange(2, 5, 'backward');
    setMany(true);
    await flush();
    const editor = field.querySelector('textarea');
    if (!editor) throw new Error('Missing multiline editor');
    expect([
      document.activeElement,
      editor.value,
      editor.selectionStart,
      editor.selectionEnd,
      editor.selectionDirection,
    ]).toEqual([editor, 'first line', 2, 5, 'backward']);
    expect(key(editor, { key: 'Enter' }).defaultPrevented).toBe(false);
    typeInto(editor, 'first line\nsecond line');
    await flush();
    expect(submit).toHaveBeenCalledTimes(0);
    expect(draft[0]()).toBe('first line\nsecond line');
    expect(document.activeElement).toBe(editor);
    setMany(false);
    await flush();
    expect(document.activeElement).toBe(inputOf(field));
    expect(inputOf(placed(m$multiline(SecureField(text('hidden'), 'Password')))).type).toBe(
      'password',
    );
  });

  test('Enter submits and leaves the field; Shift+Enter and composition do not; no key leaves', async () => {
    let submitted = 0;
    const field = placed(m$onSubmit(TextField(text(), 'Submit'), () => submitted++));
    const input = inputOf(field);
    let bubbled = 0;
    document.body.addEventListener('keydown', () => bubbled++);
    input.focus();
    expect(field.classList.contains('bl-tf-focused')).toBe(true);
    key(input, { key: 'Enter', shiftKey: true });
    key(input, { key: 'Enter', isComposing: true });
    expect(submitted).toBe(0);
    const enter = key(input, { key: 'Enter' });
    expect(submitted).toBe(1);
    expect(enter.defaultPrevented).toBe(true);
    expect(bubbled).toBe(0);
    await flush();
    expect(document.activeElement).not.toBe(input);
    expect(field.classList.contains('bl-tf-focused')).toBe(false);
  });

  test("the keyboard's type and mode, as react-native-web maps them (an input mode wins)", () => {
    const email = m$keyboard(TextField(text(), 'Email'), 'email-address');
    expect(inputOf(email).type).toBe('email');
    const digits = m$keyboard(TextField(text(), 'Code'), 'number-pad');
    expect(inputOf(digits).getAttribute('inputmode')).toBe('numeric');
    expect(inputOf(digits).hasAttribute('type')).toBe(false);
    const both = m$inputMode(m$keyboard(TextField(text(), 'Phone'), 'email-address'), 'tel');
    expect(inputOf(both).type).toBe('tel');
    expect(inputOf(both).getAttribute('inputmode')).toBe('tel');
  });

  test('autofill, the return key, the length, autocorrect, the test ID on the input', () => {
    const field = m$testID(
      m$autocorrect(
        m$maxLength(
          m$submitLabel(m$contentType(TextField(text(), 'Code'), 'one-time-code'), 'go'),
          6,
        ),
        false,
      ),
      'code',
    );
    const input = inputOf(field);
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.getAttribute('enterkeyhint')).toBe('go');
    expect(input.maxLength).toBe(6);
    expect(input.getAttribute('autocorrect')).toBe('off');
    expect(input.getAttribute('spellcheck')).toBe('false');
    expect(input.getAttribute('data-testid')).toBe('code');
    expect(field.hasAttribute('data-testid')).toBe(false);
  });

  test('disabled, and not editable, are the disabled field; invalid is announced', () => {
    for (const field of [
      m$disabled(TextField(text(), 'Off')),
      m$editable(TextField(text(), 'Off'), false),
    ]) {
      const input = inputOf(field);
      expect(input.disabled).toBe(true);
      expect(input.readOnly).toBe(true);
      expect(input.getAttribute('aria-disabled')).toBe('true');
      expect(field.classList.contains('bl-tf-disabled')).toBe(true);
    }
    const wrong = m$invalid(TextField(text(), 'Wrong'));
    expect(inputOf(wrong).getAttribute('aria-invalid')).toBe('true');
    expect(wrong.classList.contains('bl-tf-invalid')).toBe(true);
  });

  test('a newly inserted field takes focus before the next keystroke, without waiting for paint', async () => {
    const [focused, setFocused] = $signal(true);
    const field = placed(m$focused(TextField(text(), 'Next'), [focused, setFocused]));
    await Promise.resolve();
    expect(document.activeElement).toBe(inputOf(field));
    const [wanted, setWanted] = $signal(true);
    placed(m$focused(TextField(text(), 'Cancelled'), [wanted, setWanted]));
    setWanted(false);
    await Promise.resolve();
    expect(document.activeElement).toBe(inputOf(field));
  });

  test('focus reaches a mounted search when a closing drawer releases the page', async () => {
    const page = placed(document.createElement('main'));
    page.setAttribute('inert', '');
    const opener = document.createElement('button');
    const search = Search(text());
    page.append(opener, search);
    const [wanted, setWanted] = $signal(true);
    m$focused(search, [wanted, setWanted]);
    expect(document.activeElement).not.toBe(inputOf(search));
    page.removeAttribute('inert');
    opener.focus();
    await Promise.resolve();
    expect(document.activeElement).toBe(inputOf(search));
  });

  test('a withdrawn request or another open modal keeps the background field unfocused', async () => {
    for (const cancel of [true, false]) {
      const page = placed(document.createElement('main'));
      page.setAttribute('inert', '');
      const field = TextField(text(), 'Name');
      page.append(field);
      const [wanted, setWanted] = $signal(true);
      m$focused(field, [wanted, setWanted]);
      if (cancel) {
        setWanted(false);
        page.removeAttribute('inert');
      }
      await flush();
      expect(document.activeElement).not.toBe(inputOf(field));
    }
  });

  test("a size is the shell's class; the focus binding is written and followed", async () => {
    expect(m$size(TextField(text(), 'Big'), 'lg').className).toBe('bl-tf bl-tf-lg');
    const [focused, setFocused] = $signal(false);
    const field = placed(m$focused(TextField(text(), 'Name'), [focused, setFocused]));
    const input = inputOf(field);
    input.focus();
    expect(focused()).toBe(true);
    setFocused(false);
    await flush();
    expect(document.activeElement).not.toBe(input);
  });
});

describe("SecureField: Bloom's secure entry and its reveal eye", () => {
  test('hidden until the eye is pressed; its name is its state; the press reaches the shell', () => {
    const field = placed(m$revealable(SecureField(text('hunter2'), 'Password')));
    const input = inputOf(field);
    expect(input.type).toBe('password');
    const eye = field.querySelector('.bl-tf-reveal button') as HTMLButtonElement;
    expect(eye.getAttribute('aria-label')).toBe('Show password');
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    eye.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    eye.click();
    expect(input.getAttribute('type')).toBe(null);
    expect(eye.getAttribute('aria-label')).toBe('Hide password');
    // Bloom's button lets its click reach the shell, which focuses the input.
    expect(document.activeElement).toBe(input);
    eye.click();
    expect(input.type).toBe('password');
  });

  test('a TextField is never revealable', () => {
    const field = m$revealable(TextField(text(), 'Name'));
    expect(field.querySelector('.bl-tf-reveal')).toBeNull();
  });
});

describe("Search: Bloom's Search on the DOM", () => {
  test('its own defaults: a searchbox, the common name, no autocorrect, the magnifier', () => {
    const search = Search(text());
    const input = inputOf(search);
    expect(search.className).toBe('bl-tf bl-tf-pill bl-tf-md');
    expect(input.getAttribute('role')).toBe('searchbox');
    expect(input.getAttribute('aria-label')).toBe('Search');
    expect(input.getAttribute('placeholder')).toBe('Search');
    expect(input.getAttribute('enterkeyhint')).toBe('search');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.getAttribute('autocorrect')).toBe('off');
    expect(input.getAttribute('autocapitalize')).toBe('none');
    expect(search.firstElementChild?.className).toBe('bl-tf-glyph');
    const named = m$label(Search(text()), 'Search Mention');
    expect(inputOf(named).getAttribute('aria-label')).toBe('Search Mention');
    expect(inputOf(named).getAttribute('placeholder')).toBe('Search Mention');
  });

  test('a localized fallback never replaces the accessible name or a separate hint', async () => {
    const [title, rename] = $signal('Buscar en guías');
    const input = inputOf(m$placeholder(m$label(Search(text()), title), 'Buscar'));
    const plain = inputOf(Search(text()));
    provideCatalogLookup((key, _args, _count, _locale, english) =>
      key === 'bloom.search' ? 'Buscar' : (english ?? key),
    );
    try {
      localeChanged('es');
      await flush();
      expect(plain.getAttribute('aria-label')).toBe('Buscar');
      expect(input.getAttribute('aria-label')).toBe('Buscar en guías');
      rename('Buscar en álbum');
      await flush();
      expect(input.getAttribute('aria-label')).toBe('Buscar en álbum');
      expect(input.getAttribute('placeholder')).toBe('Buscar');
    } finally {
      provideCatalogLookup((_key, _args, _count, _locale, english) => english ?? '');
      localeChanged('en');
    }
  });

  test('a search keyboard keeps native semantics, a text keyboard exposes a searchbox', () => {
    const field = m$inputMode(Search(text()), 'search');
    const input = inputOf(field);
    expect(input.type).toBe('search');
    expect(input.hasAttribute('role')).toBe(false);
    expect(STYLESHEET).toContain(
      '.bl-tf:has(>.bl-tf-clear)>.bl-tf-input[type=search]::-webkit-search-cancel-button',
    );
    m$inputMode(field, 'text');
    expect(input.type).toBe('text');
    expect(input.getAttribute('role')).toBe('searchbox');
  });

  test('Clear empties an unadorned binding without blurring the editor', async () => {
    const query = text('Pier');
    const field = placed(Search(query));
    const input = inputOf(field);
    const clear = field.querySelector('.bl-tf-clear') as HTMLButtonElement;
    const blur = jest.fn();
    input.addEventListener('blur', blur);
    input.focus();
    const press = new Event('pointerdown', { bubbles: true, cancelable: true });
    clear.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    clear.click();
    await flush();
    expect(query[0]()).toBe('');
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(blur).not.toHaveBeenCalled();
    expect(clear.style.display).toBe('none');
  });

  test('Escape clears a nonempty query once and leaves an empty field to the dialog', async () => {
    const query = text('Pier');
    const clear = jest.fn(() => query[1](''));
    const input = inputOf(placed(m$onClearText(Search(query), clear)));
    input.focus();
    for (const init of [{ isComposing: true }, { keyCode: 229 }, { altKey: true }]) {
      expect(key(input, { key: 'Escape', ...init }).defaultPrevented).toBe(false);
    }
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }));
    key(input, { key: 'Escape' });
    input.dispatchEvent(new Event('compositionend', { bubbles: true }));
    await flush();
    expect(clear).not.toHaveBeenCalled();
    expect(key(input, { key: 'Escape' }).defaultPrevented).toBe(true);
    await flush();
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(key(input, { key: 'Escape' }).defaultPrevented).toBe(false);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  test('Clear respects a locked field and the callback owns the whole edit', async () => {
    const query = text('Pier');
    const clear = jest.fn(() => query[1]('default'));
    const field = placed(m$onClearText(Search(query), clear));
    const button = field.querySelector('.bl-tf-clear') as HTMLButtonElement;
    m$editable(field, false);
    expect(button.disabled).toBe(true);
    button.click();
    expect(query[0]()).toBe('Pier');
    m$editable(field, true);
    button.focus();
    button.click();
    await flush();
    expect(query[0]()).toBe('default');
    expect(clear).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(inputOf(field));
  });

  test('the clear button shows with a query, asks the app to clear, and focuses the field', async () => {
    const [get, set] = text('');
    let cleared = 0;
    const search = placed(
      m$onClearText(Search([get, set]), () => {
        cleared++;
        set('');
      }),
    );
    const clear = search.querySelector('.bl-tf-clear') as HTMLButtonElement;
    // A positioned glass plate samples earlier non-positioned glyphs. The clear action gets a
    // stacking context after the plate so it stays sharp, with no app-defined layering.
    const plate = search.querySelector('.bl-tf-paint.bl-glass')!;
    expect(plate.compareDocumentPosition(clear) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8');
    expect(css).toMatch(/\.bl-tf-clear\s*\{[^}]*isolation:\s*isolate/);
    expect(clear.style.display).toBe('none');
    expect(clear.getAttribute('aria-label')).toBe('Clear search query');
    expect(clear.getAttribute('data-testid')).toBe('searchTextInputClearBtn');
    set('bloom');
    await flush();
    expect(clear.style.display).toBe('');
    clear.click();
    await flush();
    expect(cleared).toBe(1);
    expect(clear.style.display).toBe('none');
    expect(document.activeElement).toBe(inputOf(search));
  });

  test('a padding on it is room around its pill: the field is wrapped and keeps its own box unpadded', () => {
    const search = Search(text());
    const padded = m$padding(search, 'horizontal', 'lg');
    expect(padded).not.toBe(search);
    expect(padded.firstElementChild).toBe(search);
    expect(padded.style.getPropertyValue('padding-inline-start')).not.toBe('');
    expect(search.style.getPropertyValue('padding-inline-start')).toBe('');
  });

  test("its own size reaches only its input on React: it stays at the container's", () => {
    expect(m$size(Search(text()), 'lg').className).toBe('bl-tf bl-tf-pill bl-tf-md');
  });
});

test("a text field's .shape(.pill) rounds its shell to half its height, and .rounded gives back the field's own corners", async () => {
  const [shape, setShape] = $signal('pill');
  const field = m$shape(SecureField(text(), 'Password'), shape);
  expect(field.style.getPropertyValue('--bl-tf-radius')).toBe('9999px');
  setShape('rounded');
  await flush();
  expect(field.style.getPropertyValue('--bl-tf-radius')).toBe('');
});

describe("a text field's .floatingLabel(): the kit's FloatingLabelInput", () => {
  test('the label is drawn in the field, hidden from assistive technology, naming the input, with no placeholder', () => {
    const field = placed(m$floatingLabel(TextField(text(), 'Username')));
    const input = inputOf(field);
    const label = field.querySelector('.bl-tf-flabel') as HTMLElement;
    expect(field.classList.contains('bl-tf-float')).toBe(true);
    expect(label.textContent).toBe('Username');
    expect(label.getAttribute('aria-hidden')).toBe('true');
    expect(input.getAttribute('aria-label')).toBe('Username');
    expect(input.hasAttribute('placeholder')).toBe(false);
    // Over the input, under the paint layers' order: after the input in the shell.
    expect(input.nextElementSibling).toBe(label);
  });

  test('it floats while the field has focus or text', async () => {
    const [value, setValue] = $signal('');
    const field = placed(m$floatingLabel(TextField([value, setValue], 'Display name')));
    const input = inputOf(field);
    const floated = () =>
      field.classList.contains('bl-tf-focused') || field.classList.contains('bl-tf-filled');
    expect(floated()).toBe(false);
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(floated()).toBe(true);
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(floated()).toBe(false);
    typeInto(input, 'Nate');
    expect(field.classList.contains('bl-tf-filled')).toBe(true);
    setValue('');
    await flush();
    expect(field.classList.contains('bl-tf-filled')).toBe(false);
    setValue('Oxy');
    await flush();
    expect(field.classList.contains('bl-tf-filled')).toBe(true);
  });

  test('an editor takes it too, its rows under the caption', () => {
    const editor = placed(m$floatingLabel(TextEditor(text(), 'Bio (optional)')));
    expect(editor.classList.contains('bl-tf-float')).toBe(true);
    expect(editor.querySelector('textarea')?.hasAttribute('placeholder')).toBe(false);
    expect(editor.querySelector('.bl-tf-flabel')?.textContent).toBe('Bio (optional)');
  });

  test("the stylesheet draws the kit's geometry: 25 above the 14 on 16.8 text, 7 under it, the label 16 down at rest and 5 floated", () => {
    expect(STYLESHEET).toContain(
      '.bl-tf.bl-tf-float>.bl-tf-input{height:auto;padding:25px var(--bl-tf-inset) 7px;font-size:14px;line-height:16.8px;font-weight:400}',
    );
    expect(STYLESHEET).toMatch(
      /\.bl-tf-flabel\{position:absolute;z-index:30;top:16px;inset-inline-start:calc\(var\(--bl-tf-inset\) \+ 2px\)/,
    );
    expect(STYLESHEET).toContain(
      '.bl-tf-float:is(.bl-tf-focused,.bl-tf-filled)>.bl-tf-flabel{top:5px;font-size:12px;color:var(--bl-tf-hint)}',
    );
  });
});

describe("what is generated from Bloom's sources", () => {
  test("the buttons' names are Bloom's words, in the reader's language", async () => {
    const field = placed(m$revealable(SecureField(text('hunter2'), 'Password')));
    const eye = field.querySelector('.bl-tf-reveal button') as HTMLButtonElement;
    expect(eye.getAttribute('aria-label')).toBe('Show password');
    const spanish: Record<string, string> = {
      'bloom.showPassword': 'Mostrar contraseña',
      'bloom.hidePassword': 'Ocultar contraseña',
    };
    provideCatalogLookup((key, _args, _count, _locale, english) => spanish[key] ?? english ?? key);
    try {
      localeChanged('es');
      await flush();
      expect(eye.getAttribute('aria-label')).toBe('Mostrar contraseña');
      eye.click();
      expect(eye.getAttribute('aria-label')).toBe('Ocultar contraseña');
    } finally {
      provideCatalogLookup((_key, _args, _count, _locale, english) => english ?? '');
      localeChanged('en');
    }
  });

  test('xl fields keep the full control height and authored type on pointer and touch', () => {
    const field = m$size(TextField(text(), 'Group name'), 'xl');
    expect(field.classList.contains('bl-tf-xl')).toBe(true);
    expect(STYLESHEET).toContain('.bl-tf-xl{padding:0 10px;--bl-tf-ph:var(--bl-tf-ph-lg)');
    expect(STYLESHEET).toContain(
      '.bl-tf-xl>.bl-tf-input{height:56px;font-size:var(--bl-tf-text-size,14px)',
    );
    expect(STYLESHEET).toContain('.bl-tf[data-bl-weight]>.bl-tf-input{font-weight:inherit}');
    expect(STYLESHEET).toContain(
      '.bl-tf[data-adaptive-controls]>input.bl-tf-input{min-height:var(--bl-row-edge, var(--bl-control-regular))}',
    );
  });

  test("each size's padding and input height are TEXT_FIELD_GEOMETRY's", () => {
    for (const [size, g] of Object.entries(
      textField.TEXT_FIELD_GEOMETRY as Record<
        string,
        { height: number; paddingHorizontal: number }
      >,
    )) {
      expect(STYLESHEET).toContain(`.bl-tf-${size}{padding:0 ${g.paddingHorizontal}px;`);
      expect(STYLESHEET).toContain(`.bl-tf-${size}>.bl-tf-input{height:${g.height}px;`);
    }
  });
});

it('cancels a floating search once and keeps the grouped field free of extra controls', () => {
  const query = text('fixture');
  const clear = jest.fn(() => query[1](''));
  const field = placed(
    $provide([[environmentValues.inputPlate, 'floating']], () =>
      m$onClearText(Search(query), clear),
    ),
  );
  const input = inputOf(field);
  const cancel = field.querySelector('.bl-search-cancel') as HTMLButtonElement;
  expect(cancel.getAttribute('aria-label')).toBe('Cancel');
  expect(cancel.hidden).toBe(true);
  expect(STYLESHEET).toContain('.bl-tf[data-bottom-toolbar-editing]>.bl-tf-clear');
  expect(STYLESHEET).not.toContain('[data-input-plate=floating]>.bl-tf-clear');
  input.focus();
  expect(cancel.hidden).toBe(false);
  expect(key(input, { key: 'Escape', keyCode: 229 }).defaultPrevented).toBe(false);
  expect(query[0]()).toBe('fixture');
  expect(document.activeElement).toBe(input);
  cancel.click();
  expect(clear).toHaveBeenCalledTimes(1);
  expect(query[0]()).toBe('');
  expect(document.activeElement).not.toBe(input);
  expect(cancel.hidden).toBe(true);
  input.focus();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(clear).toHaveBeenCalledTimes(2);
  expect(document.activeElement).not.toBe(input);
  expect(Search(query).querySelector('.bl-search-input-plate')).toBeNull();
  const grouped = $provide([[environmentValues.inputPlate, 'group']], () => Search(query));
  expect(grouped.querySelector('.bl-search-cancel')).toBeNull();
  expect(grouped.querySelector('.bl-search-input-plate')).toBeNull();
});

// A story's text tool types into the words it makes: the editor's ink, alignment and shadow reach the textarea, which as a form
// control would draw its own start, no shadow and the field's ink.
test("a text editor's .foregroundStyle, .textAlign and .textShadow reach the words typed in it", () => {
  const editor = placed(
    m$textShadow(
      m$textAlign(m$foreground(TextEditor(text()), 'white'), 'center'),
      '0 1px 2px rgb(0 0 0 / 0.8)',
    ),
  );
  expect(editor.style.getPropertyValue('--bl-tf-align')).toBe('center');
  expect(editor.style.getPropertyValue('--bl-tf-text')).not.toBe('');
  expect(editor.style.getPropertyValue('--bl-tf-shadow')).toBe('0 1px 2px rgb(0 0 0 / 0.8)');
  expect(STYLESHEET).toContain('text-align:var(--bl-tf-align, start)');
  expect(STYLESHEET).toContain('text-shadow:var(--bl-tf-shadow, none)');
});

// A code typed into a box of its own (Oxy's device approval): the field's `.font` sets the words typed in its size and face over the
// size's own 14, and `.textAlign(.center)` centres them between equal insets.
test("a text field's .font and .textAlign reach the words typed in it", () => {
  const field = placed(
    m$textAlign(m$font(m$font(TextField(text(), 'Code'), '24'), 'mono'), 'center'),
  );
  expect(field.style.getPropertyValue('--bl-tf-text-size')).toBe('24px');
  expect(field.style.getPropertyValue('--bl-tf-text-leading')).toBe('normal');
  expect(field.style.getPropertyValue('--bl-text-face')).toBe('var(--bloom-font-mono)');
  expect(field.style.getPropertyValue('--bl-tf-align')).toBe('center');
  expect(field.dataset.blTfAlign).toBe('center');
  // The size rules take the field's size where it has one, their own else; the input reads the face and the alignment.
  expect(STYLESHEET).toContain(
    '.bl-tf-md>.bl-tf-input{height:36px;font-size:var(--bl-tf-text-size,14px);line-height:var(--bl-tf-text-leading,20px)',
  );
  expect(STYLESHEET).toContain('font-family:var(--bl-text-face, inherit)');
  expect(STYLESHEET).toContain(
    '.bl-tf:is([data-bl-tf-align=center],[data-bl-tf-align=end],[data-bl-tf-align=right])>input.bl-tf-input{padding-inline-end:var(--bl-tf-inset)}',
  );
  // A ramp step is the step's size and line.
  const titled = placed(m$font(TextField(text(), 'Title'), 'title-2'));
  expect(titled.style.getPropertyValue('--bl-tf-text-size')).toBe('var(--bl-ramp-size)');
  expect(titled.style.getPropertyValue('--bl-tf-text-leading')).toBe('var(--bl-ramp-leading)');
  // A field with no `.font` keeps its own size.
  expect(placed(TextField(text(), 'Plain')).style.getPropertyValue('--bl-tf-text-size')).toBe('');
});

// A code box's wide tracking (`.tracking(.widest)`): the browser's own rule sets a field's letter spacing back to `normal`, so the input
// reads the tracking the field is given, an em of the words' own size (its placeholder inherits it).
test("a field's words typed and its placeholder take the tracking it is given", () => {
  const field = m$tracking(m$font(TextField($signal(''), 'Code'), '24'), 'widest');
  const input = field.querySelector('.bl-tf-input') as HTMLElement;
  expect(input).not.toBeNull();
  expect(field.style.getPropertyValue('--bl-text-tracking')).toBe('0.1em');
  expect(STYLESHEET).toMatch(
    /\.bl-tf-input\{[^}]*letter-spacing:var\(--bl-text-tracking, normal\)/,
  );
});

it('does not undo an early tap or a withdrawn focus request on the first frame', async () => {
  jest.useFakeTimers();
  try {
    const [editing, setEditing] = $signal(false);
    const field = placed(m$focused(Search(text()), [editing, setEditing]));
    const input = inputOf(field);
    input.focus();
    await jest.advanceTimersByTimeAsync(40);
    expect(document.activeElement).toBe(input);
    expect(editing()).toBe(true);
    setEditing(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(document.activeElement).not.toBe(input);

    const [wanted, setWanted] = $signal(true);
    const other = m$focused(TextField(text(), 'Caption'), [wanted, setWanted]);
    setWanted(false);
    placed(other);
    await jest.advanceTimersByTimeAsync(40);
    expect(document.activeElement).not.toBe(inputOf(other));
  } finally {
    jest.useRealTimers();
  }
});

test('an editor keeps its focus when a parent model notifies with the same page key', async () => {
  const [key, setKey] = $signal({ page: 'journal' });
  const host = placed(document.createElement('div'));
  let builds = 0;
  insert(
    host,
    $r(() => {
      builds++;
      return m$id(
        TextEditor(text('First line')),
        $r(() => key().page),
      );
    }),
  );
  const input = host.querySelector('textarea')!;
  input.focus();
  input.setSelectionRange(1, 4);
  setKey({ page: 'journal' });
  await flush();
  expect(builds).toBe(1);
  expect(document.activeElement).toBe(input);
  expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4]);
  setKey({ page: 'draft' });
  await flush();
  expect(builds).toBe(2);
  expect(host.querySelector('[data-bl-id="draft"] textarea')).not.toBe(input);
  host.remove();
});

test('an inline editor and its sizing mirror use the requested text ramp', () => {
  const editor = m$font(TextEditor(text('My page')), 'display-3');
  expect(editor.style.getPropertyValue('--bl-tf-text-size')).toBe('var(--bl-ramp-size)');
  expect(editor.style.getPropertyValue('--bl-tf-text-leading')).toBe('var(--bl-ramp-leading)');
  expect(STYLESHEET).toContain('font-size:var(--bl-tf-text-size, var(--bl-tf-font, 16px))');
  expect(STYLESHEET).toContain('line-height:var(--bl-tf-text-leading, 1.4)');
});
