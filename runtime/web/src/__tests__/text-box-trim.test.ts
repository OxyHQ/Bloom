/** @jest-environment jsdom */
// `.textBoxTrim(.cap)`: a text's box from its capitals' top to its baseline (`text-box`) on the DOM.

import { mount } from '../core';
import { m$textBoxTrim } from '../modifiers';
import { Text } from '../nodes';

test('cap trims the box to the cap height and the alphabetic baseline', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const stop = mount((() => m$textBoxTrim(Text('18+'), 'cap')) as never, host);
  const text = host.querySelector<HTMLElement>('.bl-text');
  expect(text?.style.getPropertyValue('text-box')).toBe('trim-both cap alphabetic');
  stop();
  host.remove();
});
