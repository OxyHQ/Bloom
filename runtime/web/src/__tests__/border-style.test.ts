/** @jest-environment jsdom */
// `.borderStyle(.dashed)` on the DOM: an attribute the stylesheet reads, so the line holds over the border's inline colour and width
// as they change; `.solid` takes it away.

import { $signal, m$border, m$borderStyle, mount, VStack } from '../index';
import { STYLESHEET } from '../styles.generated';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

it("marks the view's border dashed or dotted, and solid again", async () => {
  const [line, setLine] = $signal('dashed');
  const host = document.createElement('div');
  document.body.appendChild(host);
  const dispose = mount(
    (() => m$borderStyle(m$border(VStack(), 'border', 'thick'), line)) as never,
    host,
  );
  const box = host.querySelector('.bl-v') as HTMLElement;
  expect(box.getAttribute('data-bl-border-style')).toBe('dashed');
  expect(box.style.borderTop).toContain('2px');
  setLine('dotted');
  await settle();
  expect(box.getAttribute('data-bl-border-style')).toBe('dotted');
  setLine('solid');
  await settle();
  expect(box.hasAttribute('data-bl-border-style')).toBe(false);
  expect(STYLESHEET).toContain('[data-bl-border-style=dashed]{border-style:dashed!important}');
  dispose();
  host.remove();
});
