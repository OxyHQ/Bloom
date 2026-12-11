/** @jest-environment jsdom */
// `.basis(length)` (a child's `flex-basis`) and `.wordBreak(…)` (where a text's line may break inside a word) on the DOM.

import { mount } from '../core';
import { m$basis, m$wordBreak } from '../modifiers';
import { $r, $signal } from '../reactive';
import { HStack, Text } from '../nodes';

function draw(build: () => unknown): { host: HTMLElement; stop: () => void } {
  const host = document.body.appendChild(document.createElement('div'));
  const stop = mount(build as never, host);
  return {
    host,
    stop: () => {
      stop();
      host.remove();
    },
  };
}

const byText = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll<HTMLElement>('*')].find(
    (e) => e.textContent === text && e.children.length === 0,
  );

test('a basis is a space rung, a share of the parent or points', () => {
  const { host, stop } = draw(() =>
    HStack(
      m$basis(Text('rung'), '120'),
      m$basis(Text('share'), '1/2'),
      m$basis(Text('points'), 72),
    ),
  );
  expect(byText(host, 'rung')?.style.flexBasis).toBe('120px');
  expect(byText(host, 'share')?.style.flexBasis).toBe('50%');
  expect(byText(host, 'points')?.style.flexBasis).toBe('72px');
  stop();
});

test('all breaks between any letters, words only inside a word too long for its line, and it follows its value', async () => {
  const [mode, setMode] = $signal<string>('all');
  const { host, stop } = draw(() =>
    HStack(
      m$wordBreak(Text('0x9f2c…'), 'all'),
      m$wordBreak(Text('https://example.com/a/long/path'), 'words'),
      m$wordBreak(
        Text('live'),
        $r(() => mode()),
      ),
    ),
  );
  const all = byText(host, '0x9f2c…');
  expect(all?.style.wordBreak).toBe('break-all');
  expect(all?.style.overflowWrap).toBe('');
  const words = byText(host, 'https://example.com/a/long/path');
  expect(words?.style.overflowWrap).toBe('break-word');
  expect(words?.style.wordBreak).toBe('');
  const live = byText(host, 'live');
  expect(live?.style.wordBreak).toBe('break-all');
  setMode('words');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(live?.style.wordBreak).toBe('');
  expect(live?.style.overflowWrap).toBe('break-word');
  stop();
});
