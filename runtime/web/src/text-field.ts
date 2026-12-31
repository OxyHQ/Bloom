// Text fields on the DOM (ADR 0004): Bloom's `TextField` (`text-field/TextField.tsx`), its secure
// entry, and `Search` (`search/Search.tsx`) without React. What each draws, in the order Bloom's
// web tree has it:
//
// - **The shell** (`FieldBox`): a row at the size's padding, the input the shell's height. A press
//   anywhere on it focuses the input.
// - **The input**, react-native-web's `TextInput` as Bloom configures it: its attributes (the
//   keyboard's `type` and `inputmode`, `autocomplete`, `enterkeyhint`…), its placeholder (the label
//   unless `.placeholder` names one; `null` shows none), and its keys: Enter (not Shift+Enter, not
//   an input method's) submits and then leaves the field, and no key event leaves the input.
// - **The chrome** behind it: the fill on the material, the resting outline, the inset ring (hover,
//   focus; none once invalid or disabled), each paint generated per surface (`--bl-tf-*`).
// - **The adornments**: a glyph before (`.icon`, a search's magnifier) or after (`.trailingIcon`),
//   a prefix or suffix, a secure field's reveal eye (`.revealable`) and a search's clear button.
//
// The value is the binding's: typing writes it, and the input shows what it holds after the write
// (a binding that refuses a change keeps its text, as a controlled input does). The input is written
// only when that text differs, preserving an input method's active candidate. A focused input keeps its
// caret and selection in place (`writeFieldText`). `.editable(false)`
// is Bloom's disabled field, as `TextFieldInput` reports it up to its shell. A search's tokens
// and its trailing action are not drawn on
// the DOM yet (B0960), nor a floating label or a completion.

import { glass as makeGlass } from './glass';
import { doc, el } from './core';
import { $env, environmentValues, taker } from './environment';
import { m$glass, m$iconOnly, m$shape, m$size, m$style } from './modifiers';
import {
  GlyphMetaFbCross,
  GlyphMetaEyepano,
  GlyphMetaEyeoffpano,
  GlyphRemixSearch,
} from './glyphs';
import { type BloomElement, Button } from './nodes';
import { $signal, $v, callback, effect, onCleanup, type Value } from './reactive';
import { bloomWord, nameWithWord } from './bloom-words';
import { writeFieldText } from './field-text';

/** A text binding `[get, set]`. */
export type TextBinding = readonly [Value<string | null | undefined>, (value: string) => unknown];

/** A focus binding `[get, set]` (`.focused($isFocused)`). */
type FocusBinding = readonly [Value<boolean>, (focused: boolean) => unknown];

/** A caret binding `[get, set]` (`.caret($at)`): the caret's UTF-16 offset. */
type CaretBinding = readonly [Value<number | null | undefined>, (at: number) => unknown];

/** The keys `.onKeyCommand` is asked about before their default, without a modifier key held (Backspace: a tag field's empty caret
 * takes its last tag back). */
const KEY_COMMANDS = new Set(['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape', 'Backspace']);

const SVG_NS = 'http://www.w3.org/2000/svg';

/** One of Bloom's glyphs (a path in a 24-unit box) at `size`, in the current colour. */
function glyph(path: string, size?: number): SVGSVGElement {
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('fill', 'none');
  if (size !== undefined) {
    s.setAttribute('width', String(size));
    s.setAttribute('height', String(size));
  }
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = doc().createElementNS(SVG_NS, 'path');
  p.setAttribute('fill', 'currentColor');
  p.setAttribute('d', path);
  s.appendChild(p);
  return s;
}

/** react-native-web's `type` and `inputmode` for a keyboard and an input mode (`inputMode` wins). */
function keyboardOf(
  keyboard: string | undefined,
  inputMode: string | undefined,
): readonly [type: string | undefined, mode: string | undefined] {
  if (inputMode != null) {
    const typed: Record<string, string> = {
      email: 'email',
      tel: 'tel',
      search: 'search',
      url: 'url',
    };
    return [typed[inputMode] ?? 'text', inputMode];
  }
  switch (keyboard) {
    case undefined:
      return [undefined, undefined];
    case 'email-address':
      return ['email', undefined];
    case 'number-pad':
    case 'numeric':
      return [undefined, 'numeric'];
    case 'decimal-pad':
      return [undefined, 'decimal'];
    case 'phone-pad':
      return ['tel', undefined];
    case 'search':
    case 'web-search':
      return ['search', undefined];
    case 'url':
      return ['url', undefined];
    default:
      return ['text', undefined];
  }
}

const setAttr = (e: Element, name: string, value: string | null | undefined) =>
  value == null ? e.removeAttribute(name) : e.setAttribute(name, value);

/**
 * A field's action (the clear ✕, the reveal eye, a collapsed search's toggle, a floating search's cancel): Bloom's Button (ADR 0015),
 * icon-only, round, plain (`glass` for the floating search's cancel), compact unless it says; its glyph in a box it swaps (`setActionGlyph`).
 */
function actionButton(
  cls: string,
  path: string,
  size?: number,
  style: 'plain' | 'glass' = 'plain',
  rung: 'compact' | 'regular' = 'compact',
): BloomElement {
  const box = el('span', 'bl-tf-action-icon');
  box.setAttribute('aria-hidden', 'true');
  box.appendChild(glyph(path, size));
  const b = m$iconOnly(m$shape(m$size(m$style(Button(box), style), rung), 'circle'));
  b.classList.add('bl-tf-action');
  if (cls) b.classList.add(cls);
  return b;
}
/** Swaps a button's glyph (the reveal eye). */
function setActionGlyph(b: HTMLElement, path: string): void {
  b.querySelector('.bl-tf-action-icon')?.replaceChildren(glyph(path));
}

/** A field can still be detached or behind a closing modal when its focus binding changes. */
function whenConnected(input: HTMLElement, run: () => void): void {
  if (input.isConnected && !input.closest('[inert]')) {
    run();
    return;
  }
  // Return can insert a new block or dismiss a drawer in this commit.
  // Transfer the caret before the next key, without crossing a modal that stays open.
  queueMicrotask(() => {
    if (input.isConnected) {
      if (!input.closest('[inert]')) run();
      return;
    }
    const raf = globalThis.requestAnimationFrame ?? ((f: () => void) => setTimeout(f, 0));
    raf(() => {
      if (input.isConnected && !input.closest('[inert]')) run();
    });
  });
}

/**
 * Runs `run` once the dialog or sheet `input` is in has finished opening (its panel's enter animations done), at once outside one or with
 * none running: a field's `.focusWhenPresented()` in a sheet takes the focus with the card at rest, as Android's and SwiftUI's sheets do.
 */
export function whenPresented(input: HTMLElement, run: () => void): void {
  const panel = input.closest<HTMLElement>('.bl-dialog');
  const opening = panel?.getAnimations?.().filter((motion) => motion.playState === 'running') ?? [];
  if (opening.length === 0) {
    run();
    return;
  }
  void Promise.all(opening.map((motion) => motion.finished.catch(() => undefined))).then(() => {
    if (input.isConnected) run();
  });
}

/** A focus request can be withdrawn while a sheet is opening. */
export function focusFieldWhenPresented(
  input: HTMLTextAreaElement | HTMLInputElement,
  requested: () => boolean = () => true,
): void {
  whenConnected(input, () =>
    whenPresented(input, () => {
      if (requested()) input.focus();
    }),
  );
}

// A composer action can keep focus. Android may leave the last word marked,
// even after deleting it. Only accept the requested edit, until the next input.
type EditorAction = 'submit' | 'suggestion';
const editorActions = new WeakMap<Element, EditorAction>();
export function markEditorAction(editor: HTMLTextAreaElement, action: EditorAction): void {
  editorActions.set(editor, action);
}

interface FieldOptions {
  readonly kind: 'textField' | 'textEditor' | 'search';
  readonly secure: boolean;
}

function field(
  binding: TextBinding,
  label: Value<string | null | undefined>,
  { kind, secure }: FieldOptions,
): BloomElement {
  const search = kind === 'search';
  const e: BloomElement = el('div', search ? 'bl-tf bl-tf-pill' : 'bl-tf');
  const editor = kind === 'textEditor';
  const mirror = editor && !doc().defaultView?.CSS?.supports('field-sizing', 'content');
  if (editor) e.classList.add('bl-editor');
  let input: HTMLInputElement | HTMLTextAreaElement = editor
    ? el('textarea', 'bl-tf-input')
    : el('input', 'bl-tf-input');
  // react-native-web's defaults, then a search's own (`Search.tsx`).
  input.setAttribute('autocapitalize', search ? 'none' : 'sentences');
  input.setAttribute('autocomplete', search ? 'off' : 'on');
  input.setAttribute('autocorrect', search ? 'off' : 'on');
  input.setAttribute('dir', 'auto');
  if (search) input.setAttribute('enterkeyhint', 'search');
  input.setAttribute('rows', editor ? '3' : '1');
  input.setAttribute('spellcheck', search ? 'false' : 'true');
  input.setAttribute('virtualkeyboardpolicy', 'auto');
  const paint = el('div', 'bl-tf-paint');
  makeGlass(paint);
  const rest = el('div', 'bl-tf-rest');
  let glass: HTMLElement | undefined;
  let cancelSearch: BloomElement | null = null;
  const ring = el('div', 'bl-tf-ring');

  // The adornments, each in its place in the row (`arrange`).
  let addon: Element | null = null;
  let icon: Element | null = null;
  let prefix: Element | null = null;
  let suffix: Element | null = null;
  let trailing: Element | null = null;
  let reveal: HTMLElement | null = null;
  let clear: BloomElement | null = null;
  let searchToggle: BloomElement | null = null;
  // `.floatingLabel()`: the label drawn in the field, over the input, in place of the placeholder (the old kit's `FloatingLabelInput`).
  let floatingLabel: HTMLElement | null = null;
  const arrange = () =>
    e.replaceChildren(
      ...[
        addon,
        searchToggle,
        icon,
        prefix,
        input,
        floatingLabel,
        reveal,
        glass ?? paint,
        rest,
        ring,
        suffix,
        trailing,
        clear,
        cancelSearch,
      ].filter((n): n is Element => n !== null),
    );

  // What the input shows and how it behaves.
  let name: string | null | undefined;
  let placeholder: string | null | undefined;
  let keyboard: string | undefined;
  let inputMode: string | undefined;
  let revealed = false;
  let disabled = false;
  let editable = true;
  let invalid = false;
  // `.maxLength`'s limit, read by `.showCount`'s counter whichever of the two the chain writes first.
  const [limitOf, setLimit] = $signal<number | null>(null);
  let onSubmit: (() => unknown) | null | undefined;
  let onClear: (() => unknown) | null | undefined;
  let focusBinding: FocusBinding | undefined;
  const showName = () => {
    const text = name ?? (search ? bloomWord('search') : '');
    setAttr(input, 'aria-label', text || null);
    if (searchToggle && !e.hasAttribute('data-search-open'))
      searchToggle.setAttribute('aria-label', text);
    setAttr(
      input,
      'placeholder',
      floatingLabel || placeholder === null ? null : placeholder || text || null,
    );
    if (floatingLabel) floatingLabel.textContent = text;
  };
  const showType = () => {
    const [type, mode] = keyboardOf(keyboard, inputMode);
    if (input.tagName === 'INPUT') setAttr(input, 'type', secure && !revealed ? 'password' : type);
    setAttr(input, 'inputmode', mode);
    // A search input is an editable searchbox. An explicit HTML type
    // (search, url, tel, email) already supplies its own native semantics.
    if (search) setAttr(input, 'role', !type || type === 'text' ? 'searchbox' : null);
  };
  const showState = () => {
    // A field that takes no typing is Bloom's disabled one (`TextFieldInput` reports it up).
    const off = disabled || !editable;
    input.disabled = off;
    input.readOnly = off;
    setAttr(input, 'aria-disabled', off ? 'true' : null);
    setAttr(input, 'aria-invalid', invalid ? 'true' : null);
    e.classList.toggle('bl-tf-disabled', off);
    e.classList.toggle('bl-tf-invalid', invalid);
    if (reveal) (reveal.firstChild as HTMLButtonElement).disabled = off;
    if (clear) (clear as HTMLButtonElement).disabled = off;
    if (searchToggle) (searchToggle as HTMLButtonElement).disabled = off;
  };

  // The value: the binding's, written by typing; what the binding holds after the write stays.
  let value = '';
  const showClear = () => {
    if (clear) clear.style.display = value.length > 0 ? '' : 'none';
    // A floating label stays up while the field holds text, focused or not.
    e.classList.toggle('bl-tf-filled', input.value.length > 0);
  };
  let composing = false;
  let pendingMultiline: boolean | undefined;
  function syncValue() {
    const held = $v(binding[0]) ?? '';
    if (composing && held !== input.value) {
      const action = editorActions.get(input);
      if ((action === 'submit' && held === '') || (action === 'suggestion' && input.value === '')) {
        editorActions.delete(input);
        composing = false;
      }
    }
    if (!composing) writeFieldText(input, held);
    if (mirror) e.dataset.blEditorValue = input.value;
    value = held;
    showClear();
  }
  effect(syncValue);
  // A controlled binding may normalize or refuse an edit. The browser owns the marked text
  // until the IME commits it. Assigning to value earlier cancels the candidate and moves the caret.
  e.addEventListener('compositionstart', (event) => {
    if (event.target !== input) return;
    editorActions.delete(input);
    composing = true;
  });
  const finishComposition = (event: Event) => {
    if (event.target !== input || !composing) return;
    composing = false;
    queueMicrotask(() => {
      syncValue();
      if (pendingMultiline !== undefined) {
        const mode = pendingMultiline;
        pendingMultiline = undefined;
        setMultiline(mode);
      }
    });
  };
  e.addEventListener('compositionend', finishComposition);
  // Android can dismiss the keyboard without compositionend after the last word
  // is deleted. Otherwise the next draft is in the binding but never in the field.
  e.addEventListener('focusout', finishComposition);
  e.addEventListener('input', (event) => {
    if (event.target !== input) return;
    if (composing) editorActions.delete(input);
    if (mirror) e.dataset.blEditorValue = input.value;
    e.classList.toggle('bl-tf-filled', input.value.length > 0);
    void binding[1](input.value);
    if (!composing) queueMicrotask(syncValue);
  });

  // Listen on the shell so a change between single-line and multiline editing keeps one set of
  // handlers, and subsequent draft or presentation updates keep the same focused editing node.
  const setBottomToolbarEditing = (editing: boolean) => {
    if (!cancelSearch) return;
    cancelSearch.hidden = !editing;
    e.toggleAttribute('data-bottom-toolbar-editing', editing);
  };
  const clearQuery = () => {
    if (input.disabled) return;
    if (onClear) void onClear();
    else void binding[1]('');
  };
  const finishBottomToolbarEditing = () => {
    clearQuery();
    setBottomToolbarEditing(false);
    input.blur();
    cancelSearch?.blur();
  };
  e.addEventListener('focusin', (event) => {
    if (event.target !== input) return;
    e.classList.add('bl-tf-focused');
    setBottomToolbarEditing(true);
    if (focusBinding) void focusBinding[1](true);
  });
  e.addEventListener('focusout', (event) => {
    if (event.target !== input && event.target !== cancelSearch) return;
    if (
      event.relatedTarget &&
      (event.relatedTarget === cancelSearch || event.relatedTarget === input)
    )
      return;
    e.classList.remove('bl-tf-focused');
    setBottomToolbarEditing(false);
    if (focusBinding) void focusBinding[1](false);
  });
  e.addEventListener('click', () => input.focus());
  const searchEscape = (event: KeyboardEvent) =>
    event.key === 'Escape' &&
    !event.defaultPrevented &&
    !composing &&
    !event.isComposing &&
    event.keyCode !== 229 &&
    !event.shiftKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey;
  e.addEventListener('keydown', (event) => {
    if (search && searchEscape(event)) {
      if (e.hasAttribute('data-bottom-toolbar-editing')) {
        event.preventDefault();
        event.stopPropagation();
        finishBottomToolbarEditing();
        return;
      }
      // A collapsed toolbar has its own dismissal and keeps the draft.
      // An empty field leaves Escape available to the enclosing dialog.
      if (event.target === input && input.value && !e.hasAttribute('data-search-open')) {
        event.preventDefault();
        event.stopPropagation();
        clearQuery();
        return;
      }
    }
    if (event.target !== input) return;
    event.stopPropagation();
    if (input.tagName === 'TEXTAREA' || composing || event.isComposing || event.keyCode === 229)
      return;
    if (event.key !== 'Enter' || event.shiftKey || event.defaultPrevented) return;
    if (onSubmit) {
      event.preventDefault();
      void onSubmit();
    }
    const submitted = input;
    setTimeout(() => submitted.blur(), 0);
  });

  function setMultiline(multiline: boolean) {
    // A secure field keeps its password control; textarea has no secure-entry type.
    if (secure) return;
    if (composing) {
      pendingMultiline = multiline;
      return;
    }
    if (multiline === (input.tagName === 'TEXTAREA')) return;
    const previous = input;
    const focused = previous.ownerDocument.activeElement === previous;
    const next = multiline ? el('textarea', 'bl-tf-input') : el('input', 'bl-tf-input');
    for (const { name, value: attribute } of Array.from(previous.attributes)) {
      if (name !== 'type') next.setAttribute(name, attribute);
    }
    next.value = previous.value;
    const start = previous.selectionStart;
    const end = previous.selectionEnd;
    const direction = previous.selectionDirection;
    input = next;
    composing = false;
    showType();
    previous.replaceWith(next);
    if (focused) next.focus({ preventScroll: true });
    if (start !== null && end !== null && next.selectionStart !== null) {
      next.setSelectionRange(start, end, direction ?? 'none');
    }
  }

  if (search) {
    icon = el('div', 'bl-tf-glyph');
    icon.appendChild(glyph(GlyphRemixSearch, 20));
    clear = actionButton('bl-tf-clear', GlyphMetaFbCross, 16);
    nameWithWord(clear, 'clearSearch');
    clear.setAttribute('data-testid', 'searchTextInputClearBtn');
    // Pressing Clear should not briefly blur the editor and dismiss the keyboard.
    // A keyboard activation bubbles to the shell, which focuses the input again.
    clear.addEventListener('pointerdown', (event) => event.preventDefault());
    clear.addEventListener('click', clearQuery);
    showClear();
  }

  // Once .label supplies the accessible name, a locale change must not
  // reinstall the constructor's default (notably the translated "Search").
  let named = false;
  effect(() => {
    if (named) return;
    name = $v(label) ?? undefined;
    showName();
  });
  if (search) {
    const plate = $env(environmentValues.inputPlate);
    effect(() => {
      const mode = plate();
      if (mode === 'floating' && !glass) {
        glass = m$glass(el('div', 'bl-search-input-plate'));
        paint.replaceWith(glass);
        cancelSearch = actionButton('bl-search-cancel', GlyphMetaFbCross, 20, 'glass', 'regular');
        nameWithWord(cancelSearch, 'cancel');
        setBottomToolbarEditing(input === doc().activeElement);
        cancelSearch.addEventListener('pointerdown', (event) => event.preventDefault());
        cancelSearch.addEventListener('click', (event) => {
          event.stopPropagation();
          finishBottomToolbarEditing();
        });
        e.appendChild(cancelSearch);
      } else if (mode !== 'floating' && glass) {
        cancelSearch?.remove();
        cancelSearch = null;
        e.removeAttribute('data-bottom-toolbar-editing');
        glass.replaceWith(paint);
        glass = undefined;
      }
      e.dataset.inputPlate = mode;
    });
  }
  showType();
  showState();
  arrange();

  let size: string | null = null;
  const sized = (v: string | null | undefined) => {
    if (size) e.classList.remove(`bl-tf-${size}`);
    size = v ?? 'md';
    e.classList.add(`bl-tf-${size}`);
  };
  sized('md');

  /** A glyph adornment (`TextFieldIcon`) at `end` or the start. */
  const adornGlyph = (path: Value<unknown>, end: boolean): Element => {
    const g = el('div', end ? 'bl-tf-glyph bl-tf-end' : 'bl-tf-glyph');
    effect(() => {
      const d = $v(path);
      if (typeof d === 'string') g.replaceChildren(glyph(d, 20));
      else if (globalThis.console)
        console.warn("Bloom DOM: a text field's glyph is one of Bloom's set");
    });
    return g;
  };
  /** A text adornment (`TextFieldPrefix`, `TextFieldSuffix`), named by its text. */
  const adornText = (text: Value<string>, end: boolean): Element => {
    const t = el('div', end ? 'bl-tf-affix bl-tf-end' : 'bl-tf-affix');
    t.setAttribute('dir', 'auto');
    effect(() => {
      const v = $v(text) ?? '';
      t.textContent = v;
      t.setAttribute('aria-label', v);
    });
    return t;
  };

  const handlers: Record<string, (...args: never[]) => void> = {
    // A search's own `.size` reaches only its input, which reads none inside a shell
    // (`render.tsx` passes it through to `TextFieldInput`): a search is drawn at the container's
    // size (`.controlSize`, taken from the environment), else `md`.
    size: (v: Value<string | null | undefined>) => {
      if (search && !e.$inherited?.size) return;
      effect(() => sized($v(v)));
    },
    disabled: (v: Value<boolean> = true) =>
      effect(() => {
        disabled = !!$v(v);
        showState();
      }),
    editable: (v: Value<boolean>) =>
      effect(() => {
        editable = $v(v) !== false;
        showState();
      }),
    placeholder: (v: Value<string | null | undefined>) =>
      effect(() => {
        placeholder = $v(v);
        showName();
      }),
    label: (v: Value<string | null | undefined>) => {
      named = true;
      effect(() => {
        name = $v(v) ?? undefined;
        showName();
      });
    },
    testID: (v: Value<string>) => effect(() => input.setAttribute('data-testid', $v(v))),
    keyboard: (v: Value<string>) =>
      effect(() => {
        keyboard = $v(v);
        showType();
      }),
    inputMode: (v: Value<string>) =>
      effect(() => {
        inputMode = $v(v);
        showType();
      }),
    autocapitalize: (v: Value<string>) => effect(() => input.setAttribute('autocapitalize', $v(v))),
    autocorrect: (v: Value<boolean>) =>
      effect(() => {
        const on = !!$v(v);
        input.setAttribute('autocorrect', on ? 'on' : 'off');
        input.setAttribute('spellcheck', on ? 'true' : 'false');
      }),
    contentType: (v: Value<string>) => effect(() => input.setAttribute('autocomplete', $v(v))),
    // iOS's own (`textContentType`): react-native-web has no attribute for it.
    textContentType: () => {},
    submitLabel: (v: Value<string>) => effect(() => input.setAttribute('enterkeyhint', $v(v))),
    onSubmit: (action: (() => unknown) | null | undefined) => {
      onSubmit = callback(action);
    },
    maxLength: (v: Value<number>) =>
      effect(() => {
        const n = $v(v);
        if (typeof n === 'number' && n >= 0) input.maxLength = n;
        else input.removeAttribute('maxlength');
        setLimit(typeof n === 'number' && n >= 0 ? n : null);
      }),
    autoFocus: () => {
      input.autofocus = true;
      whenConnected(e, () => input.focus());
    },
    // `.focusWhenPresented()`: `.autoFocus()` that, in a sheet or dialog still opening, waits for it to finish (`whenPresented`).
    focusWhenPresented: () => {
      input.autofocus = true;
      focusFieldWhenPresented(input);
    },
    // `.caret($at)`: the caret's UTF-16 offset (a selection's end), written as the person types or moves it; a value set from code
    // moves it there, after the text the same change wrote.
    caret: (b: CaretBinding) => {
      let last = -1;
      const report = () => {
        if (doc().activeElement !== input) return;
        const at = input.selectionEnd ?? input.value.length;
        if (at === last) return;
        last = at;
        void b[1](at);
      };
      const later = () => queueMicrotask(report);
      for (const type of ['input', 'keyup', 'click', 'select', 'focus'])
        e.addEventListener(type, later, true);
      doc().addEventListener('selectionchange', report);
      onCleanup(() => doc().removeEventListener('selectionchange', report));
      effect(() => {
        const want = $v(b[0]);
        if (typeof want !== 'number' || !Number.isFinite(want)) return;
        // After the value: the binding's text is written in this flush too.
        queueMicrotask(() => {
          const at = Math.min(Math.max(0, Math.round(want)), input.value.length);
          // A binding reporting an existing selection must not collapse it
          // or interrupt the IME. Do not place the caret inside a surrogate pair.
          if (composing || input.selectionEnd === at) return;
          const before = input.value.charCodeAt(at - 1);
          const after = input.value.charCodeAt(at);
          const splitPair =
            before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
          last = splitPair ? at - 1 : at;
          try {
            input.setSelectionRange(last, last);
          } catch {
            // An input type without a selection (an email field): nothing to move.
          }
        });
      });
    },
    // `.onKeyCommand { key in … }`: ArrowUp, ArrowDown, Enter, Tab, Escape and Backspace, before their default (a list open over the
    // field moves and chooses with them); `true` keeps the key from the field and from what is around it.
    onKeyCommand: (handler: ((key: string) => boolean) | null | undefined) => {
      const run = callback(handler);
      e.addEventListener(
        'keydown',
        (event) => {
          if (!run || event.target !== input || !KEY_COMMANDS.has(event.key)) return;
          if (composing || event.isComposing || event.keyCode === 229) return;
          if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
          if (run(event.key) !== true) return;
          event.preventDefault();
          event.stopImmediatePropagation();
        },
        true,
      );
    },
    focused: (b: FocusBinding) => {
      focusBinding = b;
      effect(() => {
        const want = !!$v(b[0]);
        // A detached field cannot own focus. Never queue a blur for its
        // first frame: a tap may already have put the cursor in it by then.
        if (!want) {
          if (doc().activeElement === input) input.blur();
          return;
        }
        if (doc().activeElement === input) return;
        whenConnected(e, () => {
          if (focusBinding === b && $v(b[0]) && doc().activeElement !== input) input.focus();
        });
      });
    },
  };
  if (search) {
    const [collapsedMode, setCollapsedMode] = $signal(false);
    const [localOpen, setLocalOpen] = $signal(false);
    const [external, setExternal] = $signal<FocusBinding | undefined>(undefined);
    const setOpen = (open: boolean) => {
      const controlled = external();
      if (controlled) controlled[1](open);
      else setLocalOpen(open);
    };
    handlers.collapsible = (mode: Value<boolean | string> = true) => {
      if (!searchToggle) {
        searchToggle = actionButton('bl-search-toggle', GlyphRemixSearch, 20, 'plain', 'regular');
        searchToggle.addEventListener('click', (event) => {
          event.stopPropagation();
          const next = !e.hasAttribute('data-search-open');
          setOpen(next);
          queueMicrotask(() => {
            if (e.hasAttribute('data-search-open')) input.focus();
            else searchToggle?.focus();
          });
        });
        e.addEventListener('keydown', (event) => {
          if (!searchEscape(event) || !e.hasAttribute('data-search-open')) return;
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          queueMicrotask(() => {
            if (!e.hasAttribute('data-search-open')) searchToggle?.focus();
          });
        });
        arrange();
        showState();
      }
      effect(() => setCollapsedMode(!!$v(mode)));
    };
    handlers.presented = (b: FocusBinding) => setExternal(b);
    effect(() => {
      const compact = collapsedMode();
      const b = external();
      const open = compact && (b ? $v(b[0]) : localOpen());
      e.toggleAttribute('data-search-collapsible', compact);
      e.toggleAttribute('data-search-open', open);
      if (!searchToggle) return;
      searchToggle.hidden = !compact;
      searchToggle.setAttribute('aria-expanded', String(open));
      searchToggle.setAttribute(
        'aria-label',
        open ? bloomWord('close') : (name ?? bloomWord('search')),
      );
      setActionGlyph(searchToggle, open ? GlyphMetaFbCross : GlyphRemixSearch);
    });
    handlers.onClearText = (action: (() => unknown) | null | undefined) => {
      onClear = callback(action);
    };
  } else {
    Object.assign(handlers, {
      // `.floatingLabel()`: the label sits in the field where the text starts (Bloom's 14, the placeholder's colour) and floats to the top as a 12
      // caption (the hint's colour) while the field has focus or text, over the kit's fast duration (none with reduced motion). The field is
      // taller to hold the caption (25 above the text, 7 under it, the text 14 on 16.8: 48.8 for a line). The label is the input's name
      // (`aria-label`) and the floating text is hidden from assistive technology; no placeholder is drawn.
      floatingLabel: () => {
        if (floatingLabel) return;
        floatingLabel = el('span', 'bl-tf-flabel');
        floatingLabel.setAttribute('aria-hidden', 'true');
        e.classList.add('bl-tf-float');
        showName();
        arrange();
      },
      // `.shape(.pill)`: the shell's corners are half its height (the kit's `radius={999}`), as a search's always are; `.rounded`
      // is the field's own 12.
      shape: (v: Value<string>) =>
        effect(() => {
          if ($v(v) === 'pill') e.style.setProperty('--bl-tf-radius', '9999px');
          else e.style.removeProperty('--bl-tf-radius');
        }),
      multiline: (v: Value<boolean> = true) => effect(() => setMultiline(!!$v(v))),
      invalid: (v: Value<boolean> = true) =>
        effect(() => {
          invalid = !!$v(v);
          showState();
        }),
      icon: (path: Value<unknown>) => {
        icon = adornGlyph(path, false);
        arrange();
      },
      // A control inside the field before its input (`TextField`'s `leadingAddon`: a phone number's country), 2 before it, the
      // shell 4 in from its start. Its click is its own: the shell's would take the focus to the input.
      leadingAddon: (node: Element) => {
        addon = el('div', 'bl-tf-addon-slot');
        addon.appendChild(node);
        addon.addEventListener('click', (event) => event.stopPropagation());
        e.classList.add('bl-tf-addon');
        arrange();
      },
      trailingIcon: (path: Value<unknown>) => {
        trailing = adornGlyph(path, true);
        arrange();
      },
      prefix: (text: Value<string>) => {
        prefix = adornText(text, false);
        arrange();
      },
      suffix: (text: Value<string>) => {
        suffix = adornText(text, true);
        arrange();
      },
      revealable: () => {
        if (!secure || reveal) return;
        reveal = el('div', 'bl-tf-reveal');
        const button = actionButton('', GlyphMetaEyepano);
        const named = () =>
          button.setAttribute('aria-label', bloomWord(revealed ? 'hidePassword' : 'showPassword'));
        effect(named);
        // A press never takes focus from the input (`KEEP_FOCUS_WHERE_IT_IS`); its click reaches the
        // shell, as Bloom's button lets it (`stopPropagation` is off), which focuses the input.
        reveal.addEventListener('mousedown', (event) => event.preventDefault());
        button.addEventListener('click', () => {
          revealed = !revealed;
          setActionGlyph(button, revealed ? GlyphMetaEyeoffpano : GlyphMetaEyepano);
          named();
          showType();
        });
        reveal.appendChild(button);
        showState();
        arrange();
      },
    });
  }
  if (editor) {
    // `.showCount()`: the counter under the field (`m$showCount` puts it there), `count/maxLength` or the count alone, as the kit's
    // textarea footer. It reads the binding's text and the limit, so a text set from outside and a limit set later are counted.
    handlers.showCount = (v: Value<boolean> = true): HTMLElement => {
      const counter = el('span', 'bl-tf-count');
      counter.setAttribute('aria-hidden', 'true');
      effect(() => {
        counter.hidden = !$v(v);
        const count = ($v(binding[0]) ?? '').length;
        const max = limitOf();
        counter.textContent = max === null ? String(count) : `${count}/${max}`;
      });
      return counter;
    };
    handlers.rows = (v: Value<number>) =>
      effect(() => {
        const rows = Math.max(1, Math.floor($v(v) || 1));
        input.setAttribute('rows', String(rows));
        e.style.setProperty('--bl-editor-rows', String(rows));
      });
    handlers.autoResize = (v?: Value<number>) =>
      effect(() => {
        const limit = v === undefined ? undefined : $v(v);
        e.classList.add('bl-editor-auto');
        if (limit === undefined) e.style.removeProperty('--bl-editor-max');
        else
          e.style.setProperty('--bl-editor-max', `calc(${Math.max(1, Math.floor(limit))} * 1lh)`);
      });
  }
  e.$own = { ...e.$own, ...handlers };
  // The field paints itself (its fill, outline and ring are layers over its whole box): a `.padding` on it is room around that paint, as on any
  // painted view (`m$padding` wraps it), never room inside the pill.
  e.$painted = true;
  return taker(e, kind);
}

/** `TextField($text, label)`: Bloom's text field over a text binding, the label its name. */
export function TextField(binding: TextBinding, label: Value<string>): BloomElement {
  return field(binding, label, { kind: 'textField', secure: false });
}

/** A multiline binding. Rows and the height limit change presentation and preserve the editing node. */
export function TextEditor(binding: TextBinding, label?: Value<string>): BloomElement {
  return field(binding, label, { kind: 'textEditor', secure: false });
}

/** `SecureField($text, label)`: a text field whose text is hidden (`.revealable()` shows it). */
export function SecureField(binding: TextBinding, label: Value<string>): BloomElement {
  return field(binding, label, { kind: 'textField', secure: true });
}

/** `Search($text)`: Bloom's search field, its name "Search" unless `.label` names one. */
export function Search(binding: TextBinding): BloomElement {
  return field(binding, undefined, { kind: 'search', secure: false });
}
