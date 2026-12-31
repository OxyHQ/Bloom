// `.keyboardShortcut("k", .command)` on the DOM (ADR 0004): a physical key that does what pressing the view does, or runs a closure.
//
// ```swift
// Button("Search") { palette = true }.keyboardShortcut("k", .command, .textFields)
// Button("Settings") { goToSettings() }.keyboardShortcut("Mod+,")
// Text("Next").keyboardShortcut("j", .scoped) { focusNext() }
// Button("Home") { go("/") }.keyboardShortcut("g h")
// ```
//
// - **The key and its modifiers.** `key` is one chord in the grammar of `chord.ts` (the kit's): a character (`"k"`, `","`, `"/"`) or a named
//   key (`"escape"`, `"enter"`, `"up"`), with its modifiers written in it (`"Mod+K"`, `"Shift+?"`) or given as flags (`.command`, `.control`,
//   `.option`, `.shift`); they are held exactly (a shortcut with `.command` does not fire with `.command` and `.shift`). `.command` and
//   `Mod` are Cmd on a Mac, iPhone or iPad and Ctrl everywhere else, so one declaration is the platform's own shortcut. The key is
//   matched by what it types and, where that is not what the key is called (Option on a Mac, a Cyrillic layout), by the physical key.
// - **A sequence** is chords separated by a space (`"g h"`: the g key, then the h key, within a second); the flags go with every step. The
//   keys of a sequence that is not complete are the shortcut's: nothing else hears them. A key that does not continue it starts over.
// - **What it does.** It presses the view: the click its press handler (or a button's own action) takes. With a closure
//   (`.keyboardShortcut("j") { … }`) it runs that instead, on any view. A disabled view (the `disabled` attribute, `aria-disabled`,
//   `.disabled(true)`) takes none.
// - **Where it is live.** By default while the view is drawn (a screen's shortcuts go with its screen) and the page is the front one: while a
//   modal (a dialog, a sheet, the command palette) is open the page under it is `inert`, and its shortcuts wait. `.global` is live over a
//   modal too. `.scoped` is live only while the keyboard focus is inside the view that declares it: a panel's own keys. A key pressed in
//   a text field (an input, a textarea, an editable region, a select) is the field's, unless the shortcut says `.textFields`.
// - **With the view.** The shortcut is registered when the view is built and let go when the view goes away (its screen, its branch,
//   its list row): nothing is left to remove by hand.
// - **One listener, no measuring.** The first shortcut adds one `keydown` listener to the document (in the capture phase, since a
//   text field stops its keys from bubbling) and the last one removes it. A key no shortcut names costs one pass over the few
//   shortcuts drawn; nothing is read from the layout.
// - **The browser's own.** A key a shortcut handles has its default prevented (Cmd+K and Cmd+, are the browser's otherwise); an
//   IME's composition and a held key's repeats are never a shortcut.

import { type Chord, isApplePlatform, matchesChord, parseSequence } from './chord';
import { floatingPanels } from './floating-stack';
import { $v, onCleanup, type Value } from './reactive';

/** What a shortcut is: the view it belongs to, its key and its flags (a value or a getter, read when a key is pressed), and what it does. */
interface Shortcut {
  readonly element: HTMLElement;
  readonly key: Value<string>;
  readonly flags: readonly Value<string>[];
  /** The closure it runs; without one the view is pressed. */
  readonly run: (() => unknown) | undefined;
}

/** A shortcut as it reads now: the chords of its sequence, with the flags' modifiers in each, and where it is live. */
interface Reading {
  steps: readonly Chord[];
  global: boolean;
  textFields: boolean;
  scoped: boolean;
}

/** A shortcut with its reading, as the keys of one press are matched against it. */
interface Candidate {
  readonly shortcut: Shortcut;
  readonly reading: Reading;
}

/** How long a sequence waits for its next key, in ms. */
const SEQUENCE_WINDOW = 1000;

/** The shortcuts drawn now; a newer one (a screen drawn later) is tried before an older one. */
const registry: Shortcut[] = [];
let listening = false;

/** The sequences a key started and the step each waits for, until it is completed, broken or timed out. */
let pending: { readonly candidates: readonly Candidate[]; readonly depth: number } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

const TEXT_FIELDS =
  'input:not([type=button],[type=checkbox],[type=radio],[type=submit],[type=reset],[type=range]), textarea, select, [contenteditable]:not([contenteditable=false])';

/** An element that takes typed text: a key pressed in it belongs to it. */
function isTextField(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TEXT_FIELDS) !== null;
}

/** The shortcut as it reads now, or null when its key is not a chord. */
function read(shortcut: Shortcut): Reading | null {
  const steps = parseSequence(String($v(shortcut.key)));
  if (steps === null) return null;
  const names = new Set(shortcut.flags.map((flag) => String($v(flag))));
  return {
    steps: steps.map((step) => ({
      ...step,
      mod: step.mod || names.has('command'),
      ctrl: step.ctrl || names.has('control'),
      alt: step.alt || names.has('option'),
      shift: step.shift || names.has('shift'),
    })),
    global: names.has('global'),
    textFields: names.has('textFields'),
    scoped: names.has('scoped'),
  };
}

/** Whether the shortcut can do its thing now: its view is drawn, enabled, in the page that is in front and, when scoped, has the focus. */
function canPress({ shortcut, reading }: Candidate): boolean {
  const { element } = shortcut;
  if (!registry.includes(shortcut) || !element.isConnected) return false;
  if (element.matches(':disabled, [aria-disabled="true"]')) return false;
  // A page under a modal is `inert` (`overlay.ts`): its shortcuts wait, unless they are global.
  if (!reading.global && element.closest('[inert]') !== null) return false;
  return !reading.scoped || element.contains(element.ownerDocument.activeElement);
}

function press({ shortcut }: Candidate): void {
  if (shortcut.run) {
    shortcut.run();
    return;
  }
  // A click event, not `element.click()`: a global shortcut presses a view under a modal, which is `inert`, and `click()` does nothing there.
  shortcut.element.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }),
  );
}

function forget(): void {
  pending = undefined;
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

/**
 * `event` was the `depth`th step of these candidates: the newest whose sequence it completes does its thing; otherwise the sequences it
 * continues wait for their next key. Says whether the key was used.
 */
function advance(candidates: readonly Candidate[], depth: number): boolean {
  const ready = candidates.filter(canPress);
  const done = ready.find((candidate) => candidate.reading.steps.length === depth);
  if (done) {
    press(done);
    return true;
  }
  const longer = ready.filter((candidate) => candidate.reading.steps.length > depth);
  if (longer.length === 0) return false;
  pending = { candidates: longer, depth };
  timer = setTimeout(forget, SEQUENCE_WINDOW);
  return true;
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.repeat || registry.length === 0) return;
  // Menus handle Escape at the target (an in-place submenu) or on the
  // way back up to the document. Don't let a parent consume it on capture.
  if (event.key === 'Escape' && floatingPanels.length > 0) {
    forget();
    return;
  }
  const apple = isApplePlatform();
  const inField = isTextField(event.target);
  const matching = (candidates: readonly Candidate[], step: number) =>
    candidates.filter(
      ({ reading }) =>
        (!inField || reading.textFields) &&
        matchesChord(reading.steps[step] as Chord, event, apple),
    );
  if (pending) {
    const { candidates, depth } = pending;
    forget();
    const next = matching(candidates, depth);
    // A key that does not continue a sequence breaks it, and is a first key as any other.
    if (next.length > 0 && advance(next, depth + 1)) {
      event.preventDefault();
      return;
    }
  }
  const first: Candidate[] = [];
  for (let at = registry.length - 1; at >= 0; at -= 1) {
    const shortcut = registry[at];
    const reading = shortcut && read(shortcut);
    if (shortcut && reading) first.push({ shortcut, reading });
  }
  if (advance(matching(first, 0), 1)) event.preventDefault();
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
      forget();
      document.removeEventListener('keydown', onKeyDown, true);
    }
  });
}

/**
 * `.keyboardShortcut(key, …flags)` on `element`, and with a closure `.keyboardShortcut(key, …flags) { … }`: the flags are `command`,
 * `control`, `option`, `shift` (the modifiers), `global`, `textFields` and `scoped` (where it is live).
 */
export function keyboardShortcut(
  element: HTMLElement,
  key: Value<string>,
  flags: readonly Value<string>[],
  run?: () => unknown,
): void {
  register({ element, key, flags, run });
}

/** How many shortcuts are drawn now, and whether the document listener is on (a test's view of the registry). */
export function shortcutState(): { readonly live: number; readonly listening: boolean } {
  return { live: registry.length, listening };
}
