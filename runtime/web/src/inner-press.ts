// The nested-press rule, the one place the web resolves it (as SwiftUI and Compose do): a press belongs to the innermost interactive
// element under it, and to nothing around it. A pressable (a view's `.onPress`, a list row's, `.link` around a row, `NavigationLink`,
// `.onDoubleTap`, `.onLongPress`, a video's tap) that hears a press from inside a control of its own content (a button, a link, a menu's
// trigger, a toggle, a field, a view with a press of its own) leaves it to that control and runs nothing, and a link around it opens
// nothing. Enter and Space on a control click the control itself, so the keyboard resolves the same way.
//
// The owner is decided once, when the browser starts dispatching the event, before any listener runs (`window`'s capture listener
// below): never on the page as it stands when a pressable hears the event. The browser runs the microtasks after each listener, so by
// the time a row hears a click its control's press has redrawn the control (a post's like fills its heart and the glyph the click
// landed on leaves the page, #2049) or turned it off (Follow is busy while its follow is sent, and a busy control is disabled: Search's
// Follow opened the person's profile). A disabled control is still the control the person pressed: it takes the press and does nothing
// with it, and the row under it does not run either.
//
// Every pressable asks here (`innerControl`, `yieldToInner`); none stops the event itself, and a control needs no `stopPropagation` of
// its own. `nested-press.test.ts` proves each pressable; `nested-press-guard.test.ts` keeps a new pressable from skipping it.

/** What takes a press of its own: a native control, a link, a summary, a field, and every ARIA widget role a press activates. */
const CONTROL = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'summary',
  'label',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  ...[
    'button',
    'link',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'checkbox',
    'radio',
    'switch',
    'tab',
    'option',
    'slider',
    'combobox',
    'textbox',
    'spinbutton',
  ].map((role) => `[role="${role}"]`),
].join(',');

/** The controls CSS keeps a pressable's pressed look off for (`nodes.css`, `:has(… :active)`): the same list. */
export const CONTROL_SELECTOR = CONTROL;

/** Views a press was given to (`.onPress`, `.onDoubleTap`) whatever role they were given: each is a control for the views around it. */
const pressables = new WeakSet<Element>();

/** Marks `e` as a view with a press of its own: a pressable around it leaves its presses to it. */
export function markPressable(e: Element): void {
  pressables.add(e);
}

function isControl(node: Element): boolean {
  return pressables.has(node) || node.matches(CONTROL);
}

/**
 * A native element whose click does something of its own the page must keep (a link opens, a box toggles, a field focuses): a press it
 * owns is not prevented. A `<button>` is not one: the browser would follow the link around it (Chrome hands the click on to the anchor).
 */
const ACTIVATES = 'a[href], input, select, textarea, label, summary';

/** One press as the browser started dispatching it: the elements it goes through, innermost first, and which of them are controls. */
interface Dispatch {
  readonly path: readonly Element[];
  readonly controls: ReadonlySet<Element>;
}

const dispatches = new WeakMap<Event, Dispatch>();

/** The press as it stands now: what `window` records as the dispatch starts (and a press on a node off the page resolves late). */
function snapshot(event: Event): Dispatch {
  const known = dispatches.get(event);
  if (known) return known;
  const path = event.composedPath().filter((node): node is Element => node instanceof Element);
  const taken: Dispatch = { path, controls: new Set(path.filter(isControl)) };
  // Recorded only while the event is dispatched: a path read after it is empty (`composedPath` of a finished event).
  if (path.length > 0) dispatches.set(event, taken);
  return taken;
}

/** The presses: recorded before any listener of the page runs (the window's capture listener is the first to hear an event). */
for (const type of ['click', 'auxclick', 'dblclick', 'contextmenu', 'pointerdown', 'mousedown']) {
  globalThis.addEventListener?.(type, (event) => void snapshot(event), { capture: true });
}

/** The elements the press went through inside `outer` (which is not counted), innermost first, as the browser dispatched it. */
function inside(event: Event, outer: Element): readonly Element[] {
  const { path } = snapshot(event);
  const at = path.indexOf(outer);
  return at < 0 ? [] : path.slice(0, at);
}

/**
 * The control inside `outer` that owns the press, between its target and `outer` (which is not counted): the innermost interactive
 * element, as it was when the press started, disabled or not. None when the press is `outer`'s own (its content that takes no press,
 * or `outer` itself).
 */
export function innerControl(event: Event, outer: Element): Element | null {
  const { controls } = snapshot(event);
  return inside(event, outer).find((node) => controls.has(node)) ?? null;
}

/** The link inside `outer` the press went through (the inner control, or the link around it), which opens where it points. */
export function innerLink(event: Event, outer: Element): Element | null {
  return inside(event, outer).find((node) => node.matches('a[href]')) ?? null;
}

/**
 * What every pressable asks first: true when a control inside `outer` owns the press, and `outer` must run nothing. A link `outer` is or
 * sits in (`.link`, `NavigationLink`) is kept shut then (the click's default is prevented), unless the control is a link of its own or
 * a native element whose click is its own (a field, a box).
 */
export function yieldToInner(event: Event, outer: Element): boolean {
  const control = innerControl(event, outer);
  if (!control) return false;
  if (event.type === 'click' && !innerLink(event, outer) && !control.matches(ACTIVATES))
    event.preventDefault();
  return true;
}
