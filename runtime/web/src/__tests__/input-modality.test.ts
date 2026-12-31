/** @jest-environment jsdom */
// The focus ring is the keyboard's alone (`input-modality.ts`, `nodes.css`): a tap or a click marks the page `pointer` and no view is ringed
// (an SVG pressable, Home's mark, included), the first key marks it `keyboard` and the ring shows again; a text field keeps its own.

import { m$onPress, mount, SVGIcon, VStack, Text } from '../index';
import { STYLESHEET } from '../styles.generated';

test('a pointer marks the page pointer, a key marks it keyboard, a modifier alone changes nothing', () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(() => m$onPress(SVGIcon('M0,0 L10,10', '0 0 10 10'), () => {}), host);
  const mark = host.querySelector('svg') as unknown as HTMLElement;
  // A pressable SVG is a stop of the keyboard's focus.
  expect(mark.getAttribute('tabindex')).toBe('0');
  // jsdom has no PointerEvent: the event's type is what is heard.
  mark.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  expect(document.documentElement.getAttribute('data-bl-input')).toBe('pointer');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
  expect(document.documentElement.getAttribute('data-bl-input')).toBe('pointer');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  expect(document.documentElement.getAttribute('data-bl-input')).toBe('keyboard');
  stop();
  host.remove();
});

test('after a pointer no pressable is ringed, a text field keeps its ring, and a tap paints no highlight', () => {
  const rule = STYLESHEET;
  expect(rule).toContain(
    ':root[data-bl-input=pointer] :focus-visible:not(input,textarea,select,[contenteditable]:not([contenteditable=false])){outline:none}',
  );
  expect(rule).toMatch(/\.bl-pressable\{cursor:pointer;-webkit-tap-highlight-color:transparent\}/);
  // A ring for focus alone (Chrome's `outline: auto` on a focused SVG after a tap) is none: only `:focus-visible` rings.
  expect(rule).toContain(':focus:not(:focus-visible){outline:none}');
  // The keyboard's ring itself is unchanged: an outline, which follows the view's corners.
  expect(rule).toMatch(
    /\.bl-pressable:focus-visible,\.bl-switch:focus-visible,\.bl-button:focus-visible\{outline:2px solid var\(--ring\);outline-offset:2px\}/,
  );
  void VStack;
  void Text;
});

test('Tab reveals a card inside its nearest scroller, while a click leaves it in place', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const dispose = mount(() => Text('Library'), container);
  const strip = document.createElement('div');
  strip.className = 'bl-scroll';
  const card = document.createElement('button');
  card.scrollIntoView = jest.fn();
  strip.append(card);
  document.body.append(strip);
  card.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  card.focus();
  expect(card.scrollIntoView).not.toHaveBeenCalled();
  card.blur();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  card.focus();
  expect(card.scrollIntoView).toHaveBeenCalledWith({
    block: 'nearest',
    inline: 'nearest',
    behavior: 'instant',
    container: 'nearest',
  });
  card.blur();
  strip.dataset.focusScrollAnchor = 'bottom';
  card.focus();
  expect(card.scrollIntoView).toHaveBeenCalledTimes(1);
  strip.remove();
  dispose();
  container.remove();
});
