/** @jest-environment jsdom */
// `.help` on the DOM (`help.ts`): the view's description and a tooltip that shows after the pointer rests, at once for the keyboard's
// focus, never for a touch, and goes on leave, press, blur and Escape. jsdom has no layout: the placement is checked in a browser.

import { mount } from '../core';
import { HELP_DELAY, m$help } from '../help';
import { m$label } from '../modifiers';
import { Text, VStack } from '../nodes';
import { $signal } from '../reactive';

class TestPointerEvent extends MouseEvent {
  readonly pointerType: string;
  constructor(type: string, pointerType = 'mouse') {
    super(type, { bubbles: true });
    this.pointerType = pointerType;
  }
}

function mounted(build: () => unknown) {
  const host = document.body.appendChild(document.createElement('div'));
  const stop = mount(build as never, host);
  return {
    view: host.firstElementChild as HTMLElement,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

const tipOf = (view: HTMLElement) =>
  document.getElementById(view.getAttribute('aria-describedby') ?? '') as HTMLElement | null;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('describes the view and shows its words once the pointer rests on it, never for a touch', () => {
  const { view, dispose } = mounted(() =>
    m$help(m$label(VStack(Text('↗')), 'Share'), 'Share this post'),
  );
  const tip = tipOf(view);
  expect(tip?.getAttribute('role')).toBe('tooltip');
  expect(tip?.textContent).toBe('Share this post');
  // The words describe; the name is still the label's.
  expect(view.getAttribute('aria-label')).toBe('Share');
  expect(tip?.hidden).toBe(true);
  view.dispatchEvent(new TestPointerEvent('pointerenter', 'touch'));
  jest.advanceTimersByTime(HELP_DELAY + 10);
  expect(tip?.hidden).toBe(true);
  view.dispatchEvent(new TestPointerEvent('pointerenter'));
  jest.advanceTimersByTime(HELP_DELAY - 10);
  expect(tip?.hidden).toBe(true);
  jest.advanceTimersByTime(20);
  expect(tip?.hidden).toBe(false);
  view.dispatchEvent(new TestPointerEvent('pointerleave'));
  expect(tip?.hidden).toBe(true);
  // A press hides it, and a pointer that leaves before the delay shows nothing.
  view.dispatchEvent(new TestPointerEvent('pointerenter'));
  view.dispatchEvent(new TestPointerEvent('pointerleave'));
  jest.advanceTimersByTime(HELP_DELAY + 10);
  expect(tip?.hidden).toBe(true);
  dispose();
  expect(tip?.isConnected).toBe(false);
});

test('shows at once for the keyboard’s focus and goes with Escape', () => {
  const { view, dispose } = mounted(() => m$help(VStack(Text('x')), 'Open settings'));
  const tip = tipOf(view);
  const matches = Element.prototype.matches;
  // jsdom matches no :focus-visible: the keyboard's focus is stood in for.
  jest.spyOn(Element.prototype, 'matches').mockImplementation(function (
    this: Element,
    selector: string,
  ) {
    return selector === ':focus-visible' ? true : matches.call(this, selector);
  });
  view.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  expect(tip?.hidden).toBe(false);
  view.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(tip?.hidden).toBe(true);
  jest.restoreAllMocks();
  dispose();
});

test('words that become none take the description away', async () => {
  const [words, setWords] = $signal<string | null>('Like');
  const { view, dispose } = mounted(() => m$help(VStack(Text('♥')), words));
  expect(tipOf(view)?.textContent).toBe('Like');
  setWords(null);
  jest.runOnlyPendingTimers();
  await Promise.resolve();
  expect(view.hasAttribute('aria-describedby')).toBe(false);
  dispose();
});
