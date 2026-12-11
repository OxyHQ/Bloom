/** @jest-environment jsdom */
// `Tooltip(trigger, content)` on the DOM: `.help`'s bubble around a trigger that keeps its own box, shown after the pointer rests for a
// desktop's 1 s (or `.openDelay`), set in the kit's sizes, a view as its content, and `.presented` both showing it and told of it.

import { mount } from '../core';
import { TOOLTIP_DELAY, Tooltip } from '../help';
import { m$openDelay, m$presented, m$size } from '../modifiers';
import { Button, Text } from '../nodes';
import { $r, $signal } from '../reactive';

class TestPointerEvent extends MouseEvent {
  readonly pointerType = 'mouse';
  constructor(type: string) {
    super(type, { bubbles: true });
  }
}

let stop: (() => void) | undefined;
let host: HTMLElement;
function draw(build: () => unknown): HTMLElement {
  host = document.body.appendChild(document.createElement('div'));
  stop = mount(build as never, host);
  return host.querySelector('.bl-tooltip > *') as HTMLElement;
}
const tipOf = (trigger: HTMLElement) =>
  document.getElementById(trigger.closest('.bl-tooltip')?.getAttribute('aria-describedby') ?? '');

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  stop?.();
  host?.remove();
  jest.useRealTimers();
});

test('its words describe the trigger and show once the pointer rests for a desktop’s second', () => {
  const trigger = draw(() => Tooltip(Button(Text('Copy')), 'Copy the key'));
  expect(trigger.localName).toBe('button');
  const tip = tipOf(trigger);
  expect(tip?.textContent).toBe('Copy the key');
  expect(tip?.style.padding).toBe('6px 10px');
  trigger.dispatchEvent(new TestPointerEvent('pointerenter'));
  jest.advanceTimersByTime(TOOLTIP_DELAY - 10);
  expect(tip?.hidden).toBe(true);
  jest.advanceTimersByTime(20);
  expect(tip?.hidden).toBe(false);
  trigger.dispatchEvent(new TestPointerEvent('pointerleave'));
  expect(tip?.hidden).toBe(true);
});

test('openDelay and size as written, a view as its content', () => {
  const trigger = draw(() =>
    m$size(m$openDelay(Tooltip(Button(Text('i')), Text('Rich')), 'fast'), 'md'),
  );
  const tip = tipOf(trigger);
  expect(tip?.querySelector('.bl-tooltip-view')?.textContent).toBe('Rich');
  expect(tip?.style.padding).toBe('8px 12px');
  expect(tip?.style.borderRadius).toBe('10px');
  trigger.dispatchEvent(new TestPointerEvent('pointerenter'));
  jest.advanceTimersByTime(160);
  expect(tip?.hidden).toBe(false);
});

test('presented shows it while true and is told when the pointer shows or hides it', async () => {
  const [open, setOpen] = $signal(false);
  const trigger = draw(() =>
    m$presented(Tooltip(Button(Text('?')), 'Help'), [$r(() => open()), setOpen] as const),
  );
  const tip = tipOf(trigger);
  expect(tip?.hidden).toBe(true);
  setOpen(true);
  await Promise.resolve();
  jest.advanceTimersByTime(0);
  expect(tip?.hidden).toBe(false);
  trigger.dispatchEvent(new TestPointerEvent('pointerleave'));
  expect(tip?.hidden).toBe(true);
  expect(open()).toBe(false);
  trigger.dispatchEvent(new TestPointerEvent('pointerenter'));
  jest.advanceTimersByTime(TOOLTIP_DELAY + 10);
  expect(open()).toBe(true);
});
