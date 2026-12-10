/** @jest-environment jsdom */
// `.tracking` on the DOM: an em token of the text's size (`.wide`), or points written as px (`.tracking(0.5)`, SwiftUI's).

import { mount } from '../core';
import { m$tracking } from '../modifiers';
import { Text } from '../nodes';
import { $signal } from '../reactive';

test('a token is em of the text, a number is px, and a computed one follows its value', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const [spread, setSpread] = $signal(1.5);
  const stop = mount(
    (() => [
      m$tracking(Text('a'), 'wide'),
      m$tracking(Text('b'), -0.5),
      m$tracking(Text('c'), spread),
    ]) as never,
    host,
  );
  const [a, b, c] = [...host.querySelectorAll<HTMLElement>('*')].filter(
    (e) => e.textContent?.length === 1,
  );
  expect(a?.style.letterSpacing).toBe('0.025em');
  expect(b?.style.letterSpacing).toBe('-0.5px');
  expect(c?.style.letterSpacing).toBe('1.5px');
  setSpread(2);
  await Promise.resolve();
  expect(c?.style.letterSpacing).toBe('2px');
  stop();
  host.remove();
});
