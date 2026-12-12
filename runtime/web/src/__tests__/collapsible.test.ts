/** @jest-environment jsdom */
// `Collapsible(open) { … }` on the DOM: shown while its binding says so, inert and hidden while shut, at rest once its reveal has
// played, opening from nothing with `.revealsOnAppear()`, its content off the page while shut with `.keepsMounted(false)`.

import { Collapsible } from '../collapsible';
import { mount } from '../core';
import { m$keepsMounted, m$revealMotion, m$revealsOnAppear } from '../modifiers';
import { Button, Text } from '../nodes';
import { $r, $signal } from '../reactive';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
let stop: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.body.appendChild(document.createElement('div'));
  stop = mount(build as never, host);
  return host.querySelector('.bl-collapsible') as HTMLElement;
}

afterEach(() => {
  stop?.();
  stop = undefined;
  host?.remove();
  jest.useRealTimers();
});

test('drawn shut it is inert and hidden; opened it plays its reveal, then rests', async () => {
  jest.useFakeTimers();
  const [open, setOpen] = $signal(false);
  const root = draw(() =>
    Collapsible(
      $r(() => open()),
      Text('Details'),
    ),
  );
  expect(root.hasAttribute('data-open')).toBe(false);
  expect(root.hasAttribute('inert')).toBe(true);
  expect(root.getAttribute('aria-hidden')).toBe('true');
  expect(root.querySelector('.bl-collapsible-body')?.textContent).toBe('Details');
  setOpen(true);
  await Promise.resolve();
  jest.advanceTimersByTime(0);
  expect(root.hasAttribute('data-open')).toBe(true);
  expect(root.hasAttribute('inert')).toBe(false);
  expect(root.getAttribute('aria-hidden')).toBe('false');
  expect(root.hasAttribute('data-settled')).toBe(false);
  jest.advanceTimersByTime(300);
  expect(root.hasAttribute('data-settled')).toBe(true);
});

test('drawn open it rests at once; revealsOnAppear opens it from nothing on the next frame', async () => {
  expect(draw(() => Collapsible(true, Text('a'))).hasAttribute('data-settled')).toBe(true);
  stop?.();
  host.remove();
  const root = draw(() => m$revealsOnAppear(Collapsible(true, Text('b'))));
  expect(root.hasAttribute('data-open')).toBe(false);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(root.hasAttribute('data-open')).toBe(true);
});

test('a motion token sets its timing', () => {
  const root = draw(() => m$revealMotion(Collapsible(false, Text('c')), 'present'));
  expect(root.style.getPropertyValue('--bl-collapsible-duration')).toBe('220ms');
});

test('keepsMounted(false) takes its content off the page once shut, and back when it opens', async () => {
  jest.useFakeTimers();
  const [open, setOpen] = $signal(true);
  const root = draw(() =>
    m$keepsMounted(
      Collapsible(
        $r(() => open()),
        Text('kept'),
      ),
      false,
    ),
  );
  const body = root.querySelector('.bl-collapsible-body') as HTMLElement;
  expect(body.textContent).toBe('kept');
  setOpen(false);
  await Promise.resolve();
  jest.advanceTimersByTime(0);
  expect(body.textContent).toBe('kept');
  jest.advanceTimersByTime(300);
  expect(body.textContent).toBe('');
  setOpen(true);
  await Promise.resolve();
  jest.advanceTimersByTime(0);
  expect(body.textContent).toBe('kept');
});

test('the focus inside it goes back to where it was when it shuts', async () => {
  const [open, setOpen] = $signal(false);
  draw(() => [
    Button(Text('Toggle')),
    Collapsible(
      $r(() => open()),
      Button(Text('Inside')),
    ),
  ]);
  const [toggle, inside] = [...host.querySelectorAll<HTMLElement>('button')];
  toggle?.focus();
  setOpen(true);
  await settle();
  inside?.focus();
  expect(document.activeElement).toBe(inside);
  setOpen(false);
  await settle();
  expect(document.activeElement).toBe(toggle);
});
