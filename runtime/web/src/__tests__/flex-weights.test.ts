/** @jest-environment jsdom */
// `.flex(2)` on the DOM: a weight, CSS's `flex: 2` (twice a `flex: 1` sibling's share of the room left), beside the flex tokens.

import { mount } from '../core';
import { m$flex } from '../modifiers';
import { HStack, Text } from '../nodes';

test('a number is a weight and a token keeps its longhands', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const stop = mount(
    (() =>
      HStack(
        m$flex(Text('main'), 2),
        m$flex(Text('aside'), 1),
        m$flex(Text('fixed'), 'none'),
      )) as never,
    host,
  );
  const [main, aside, fixed] = [...host.querySelectorAll<HTMLElement>('*')]
    .filter((e) => e.children.length === 0 || e.textContent === e.firstChild?.textContent)
    .filter((e) => ['main', 'aside', 'fixed'].includes(e.textContent ?? ''));
  expect(main?.style.flexGrow).toBe('2');
  expect(aside?.style.flexGrow).toBe('1');
  expect(fixed?.style.flexGrow).toBe('0');
  expect(fixed?.style.flexShrink).toBe('0');
  stop();
  host.remove();
});
