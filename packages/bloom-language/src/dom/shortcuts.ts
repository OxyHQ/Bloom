// `.keyboardShortcut("k", .command)` on the DOM (ADR 0004): a physical key that does what pressing the view does.
//
// ```swift
// Button("Search") { palette = true }.keyboardShortcut("k", .command, .textFields)
// Button("Settings") { goToSettings() }.keyboardShortcut(",", .command)
// ```
//
// - **The key and its modifiers.** `key` is the character (`"k"`, `","`, `"/"`) or a named key (`"escape"`, `"enter"`, `"up"`); the
//   flags `.command`, `.control`, `.option` and `.shift` are the modifiers, held exactly (a shortcut with `.command` does not fire
//   with `.command` and `.shift`). `.command` is Cmd on a Mac, iPhone or iPad and Ctrl everywhere else, so one declaration is the
//   platform's own shortcut.
// - **What it does.** It presses the view: the click its press handler (or a button's own action) takes. A disabled view (the
//   `disabled` attribute, `aria-disabled`, `.disabled(true)`) is not pressed.
// - **Where it is live.** By default only while the view is drawn and the page is the front one: while a modal (a dialog, a sheet, the
//   command palette) is open the page under it is `inert`, and its shortcuts wait. `.global` is live over a modal too. A key pressed
//   in a text field (an input, a textarea, an editable region, a select) is the field's, unless the shortcut says `.textFields`.
// - **With the view.** The shortcut is registered when the view is built and let go when the view goes away (its screen, its branch,
//   its list row): nothing is left to remove by hand.
// - **One listener, no measuring.** The first shortcut adds one `keydown` listener to the document (in the capture phase, since a
//   text field stops its keys from bubbling) and the last one removes it. A key no shortcut names costs one pass over the few
//   shortcuts drawn; nothing is read from the layout.
// - **The browser's own.** A key a shortcut handles has its default prevented (Cmd+K and Cmd+, are the browser's otherwise); an
//   IME's composition and a held key's repeats are never a shortcut.

import { $v, onCleanup, type Value } from './reactive';

/** What a shortcut is: the view it presses, its key and its flags (a value or a getter, read when a key is pressed). */
interface Shortcut {
  readonly element: HTMLElement;
  readonly key: Value<string>;
  readonly flags: readonly Value<string>[];
}

/** A shortcut as it reads now. */
interface Reading {
  key: string;
  command: boolean;
  control: boolean;
  option: boolean;
  shift: boolean;
  global: boolean;
  textFields: boolean;
}

/** Named keys a shortcut may use, by the browser's lowercased `KeyboardEvent.key`. */
const NAMED: Readonly<Record<string, string>> = {
  esc: 'escape',
  escape: 'escape',
  enter: 'enter',
  return: 'enter',
  space: ' ',
  tab: 'tab',
  up: 'arrowup',
  down: 'arrowdown',
  left: 'arrowleft',
  right: 'arrowright',
  delete: 'delete',
  backspace: 'backspace',
  home: 'home',
  end: 'end',
  pageup: 'pageup',
  pagedown: 'pagedown',
};

/** The shortcuts drawn now; a newer one (a screen drawn later) is tried before an older one. */
const registry: Shortcut[] = [];
let listening = false;

/** Whether `.command` is Cmd here (Apple's platforms) rather than Ctrl. */
function apple(): boolean {
  const nav = globalThis.navigator as
    | (Navigator & { userAgentData?: { platform?: string } })
    | undefined;
  const platform = nav?.userAgentData?.platform ?? nav?.platform ?? nav?.userAgent ?? '';
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

/** The key as a shortcut names it: lowercased, with the words for named keys. */
function normalize(key: string): string {
  const lower = key.toLowerCase();
  return NAMED[lower] ?? lower;
}

/** Characters that need Shift on the usual layout: a shortcut for one has the shift in its key. */
const SHIFTED = '~!@#$%^&*()_+{}|:"<>?';

const TEXT_FIELDS =
  'input:not([type=button],[type=checkbox],[type=radio],[type=submit],[type=reset],[type=range]), textarea, select, [contenteditable]:not([contenteditable=false])';

/** An element that takes typed text: a key pressed in it belongs to it. */
function isTextField(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TEXT_FIELDS) !== null;
}

function read(shortcut: Shortcut): Reading {
  const names = new Set(shortcut.flags.map((flag) => String($v(flag))));
  return {
    key: normalize(String($v(shortcut.key))),
    command: names.has('command'),
    control: names.has('control'),
    option: names.has('option'),
    shift: names.has('shift'),
    global: names.has('global'),
    textFields: names.has('textFields'),
  };
}

function matches(shortcut: Reading, event: KeyboardEvent, isApple: boolean): boolean {
  if (normalize(event.key) !== shortcut.key) return false;
  const wantMeta = shortcut.command && isApple;
  const wantCtrl = shortcut.control || (shortcut.command && !isApple);
  return (
    event.metaKey === wantMeta &&
    event.ctrlKey === wantCtrl &&
    event.altKey === shortcut.option &&
    // A character that takes Shift to type (`?` is Shift+`/`) carries its shift: `("?")` is that key, held with Shift.
    (event.shiftKey === shortcut.shift || (!shortcut.shift && SHIFTED.includes(shortcut.key)))
  );
}

function press(shortcut: Shortcut, global: boolean): boolean {
  const { element } = shortcut;
  if (!element.isConnected) return false;
  if (element.matches(':disabled, [aria-disabled="true"]')) return false;
  // A page under a modal is `inert` (`overlay.ts`): its shortcuts wait, unless they are global.
  if (!global && element.closest('[inert]') !== null) return false;
  // A click event, not `element.click()`: a global shortcut presses a view under a modal, which is `inert`, and `click()` does nothing there.
  element.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }),
  );
  return true;
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.repeat || registry.length === 0) return;
  const isApple = apple();
  const inField = isTextField(event.target);
  for (let at = registry.length - 1; at >= 0; at -= 1) {
    const shortcut = registry[at];
    if (shortcut === undefined) continue;
    const now = read(shortcut);
    if (!matches(now, event, isApple)) continue;
    if (inField && !now.textFields) continue;
    if (press(shortcut, now.global)) {
      event.preventDefault();
      return;
    }
  }
}

/** Registers `shortcut` for as long as the view that built it lives. */
function register(shortcut: Shortcut): void {
  registry.push(shortcut);
  if (!listening && typeof document !== 'undefined') {
    listening = true;
    // The capture phase: a text field stops its keys before they bubble, and a shortcut that asks for text fields must still see them.
    document.addEventListener('keydown', onKeyDown, true);
  }
  onCleanup(() => {
    const at = registry.indexOf(shortcut);
    if (at !== -1) registry.splice(at, 1);
    if (registry.length === 0 && listening) {
      listening = false;
      document.removeEventListener('keydown', onKeyDown, true);
    }
  });
}

/**
 * `.keyboardShortcut(key, …flags)` on `element`: the flags are `command`, `control`, `option`, `shift` (the modifiers),
 * `global` and `textFields` (where it is live).
 */
export function keyboardShortcut(
  element: HTMLElement,
  key: Value<string>,
  flags: readonly Value<string>[],
): void {
  register({ element, key, flags });
}

/** How many shortcuts are drawn now, and whether the document listener is on (a test's view of the registry). */
export function shortcutState(): { readonly live: number; readonly listening: boolean } {
  return { live: registry.length, listening };
}
