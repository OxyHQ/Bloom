// The nested-press rule, as SwiftUI and Compose resolve it: the innermost interactive element under a press takes it. A pressable
// (a row's `.onPress`, a list row's, a link around a row) that hears a click from inside a control of its own content (a button, a
// link, a menu's trigger, a toggle, a field) leaves the click to that control and runs nothing. A press resolved this way never needs
// the control to stop the click on its way up: a trigger that opens a menu (`Menu`), a button with no press of its own, a native field
// and a raw link are all controls by what they are, so a trend's ⋯ opens its menu and the row under it stays where it is. Enter and
// Space on a control click the control itself, so the keyboard resolves the same way.
//
// The click is resolved on the path the browser dispatched it along (`composedPath()`), never on the tree as it stands when the
// pressable hears it: the browser runs the microtasks after each listener, so a control's press has redrawn the control by then (a
// post's like fills its heart and the glyph the click landed on leaves the page), and a walk up from a target out of the page found no
// control and opened the post.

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

/** A control that takes no press (disabled) is not one: the press goes on to the pressable around it, as Compose's does. */
function inactive(node: Element): boolean {
  return (
    (node as HTMLButtonElement).disabled === true || node.getAttribute('aria-disabled') === 'true'
  );
}

/** The elements the click went through inside `outer` (which is not counted), innermost first, as the browser dispatched it. */
function inside(event: Event, outer: Element): Element[] {
  const through: Element[] = [];
  for (const node of event.composedPath()) {
    if (node === outer) return through;
    if (node instanceof Element) through.push(node);
  }
  return [];
}

/**
 * The control inside `outer` the click went to, between its target and `outer` (which is not counted): the innermost pressable, which
 * takes the press. None when the click is `outer`'s own (its content that takes no press, or `outer` itself).
 */
export function innerControl(event: Event, outer: Element): Element | null {
  return inside(event, outer).find((node) => node.matches(CONTROL) && !inactive(node)) ?? null;
}

/** The link inside `outer` the click went through (the inner control, or the link around it), which opens where it points. */
export function innerLink(event: Event, outer: Element): Element | null {
  return inside(event, outer).find((node) => node.matches('a[href]')) ?? null;
}
