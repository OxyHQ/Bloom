/** @jest-environment jsdom */
// A colour token at an opacity (`"primary/10"`): the role's colour at that share (`color-mix` over nothing), as Android paints it; a token alone, and an unknown word, as before.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { color, m$background, mount, Text, VStack } from '../index';

test('a role at an opacity is a colour mixed with nothing', () => {
  expect(color('primary/10')).toBe('color-mix(in srgb, var(--primary) 10%, transparent)');
  expect(color('foreground/50')).toBe('color-mix(in srgb, var(--foreground) 50%, transparent)');
  expect(color('primary/1')).toBe('color-mix(in srgb, var(--primary) 1%, transparent)');
  expect(color('primary/100')).toBe('color-mix(in srgb, var(--primary) 100%, transparent)');
});

test('a role alone, a colour written out and an unknown word are what they were', () => {
  expect(color('primary')).toBe('var(--primary)');
  expect(color('#ff0000')).toBe('#ff0000');
  expect(color('nothing/10')).toBe('nothing/10');
  expect(color(undefined)).toBeUndefined();
});

test('`.background("primary/10")` puts it on the box', () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount((() => m$background(VStack(Text('x')), 'primary/10')) as never, host);
  expect(
    (host.firstElementChild as HTMLElement).style.getPropertyValue('background-color'),
  ).toContain('color-mix(in srgb, var(--primary) 10%, transparent)');
  stop();
  host.remove();
});
