/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native-web'),
  useWindowDimensions: () => ({ width: 360, height: 640, scale: 1, fontScale: 1 }),
}));
jest.mock('../portal', () => jest.requireActual('../portal/index.web'));
jest.mock('../surface/Surface', () => jest.requireActual('../surface/Surface.web'));

import { EngagementAction, EngagementBar } from '../engagement-bar';
import { OxySendPlaneFill } from '../icons/oxy/OxySendPlaneFill';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { resetOverlayStack } from '../overlay/stack';
import { HOLD_MS } from '../engagement-bar/quick-hold';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const send = jest.fn();
const tap = jest.fn();
const issue = jest.fn();
const recipients = jest.fn(() =>
  ['Alex', 'Bea', 'Carlo', 'Daria', 'Else'].map((name) => ({
    id: name,
    name,
    onSend: () => send(name),
  })),
);
let trigger: HTMLElement;
let root: Root;
let container: HTMLElement;
const panel = () => document.querySelector('[role="dialog"][aria-label="Quick send"]');
const focus = () => document.activeElement?.getAttribute('aria-label');

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  resetOverlayStack();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <EngagementBar>
          <EngagementAction
            icon={OxySendPlaneFill}
            accessibilityLabel="Share"
            onPress={tap}
            quickSend={{ label: 'Quick send', recent: recipients, onError: issue }}
          />
        </EngagementBar>
      </BloomThemeProvider>,
    ),
  );
  trigger = container.querySelector<HTMLElement>(
    '[role="button"][aria-label="Share"]',
  ) as HTMLElement;
  trigger.getBoundingClientRect = () => new DOMRect(12, 168, 32, 28);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.documentElement.dir = '';
  resetOverlayStack();
  jest.useRealTimers();
});

async function tick(ms = 30) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

function pointer(type: string, x = 28, y = 180) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperties(event, {
    pointerId: { value: 3 },
    isPrimary: { value: true },
    pointerType: { value: 'touch' },
  });
  act(() => {
    trigger.dispatchEvent(event);
  });
}

function key(key: string, shiftKey = false) {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }),
    );
  });
}

it('retains tap and cancels a hold before requesting people during scroll', async () => {
  pointer('pointerdown');
  pointer('pointerup');
  act(() => trigger.click());
  expect(tap).toHaveBeenCalledTimes(1);
  pointer('pointerdown');
  pointer('pointermove', 28, 215);
  await tick(HOLD_MS + 1);
  pointer('pointerup', 28, 215);
  act(() => trigger.click());
  expect(tap).toHaveBeenCalledTimes(1);
  expect(recipients).not.toHaveBeenCalled();
  expect(panel()).toBeNull();
});

it('keeps options open when lifting on the source and consumes only its synthetic touch click', async () => {
  pointer('pointerdown');
  await tick(HOLD_MS);
  await tick();
  await tick();
  expect(issue).not.toHaveBeenCalled();
  expect(recipients).toHaveBeenCalledTimes(1);
  expect(panel()).not.toBeNull();
  pointer('pointerup');
  const end = new Event('touchend', { bubbles: true, cancelable: true });
  trigger.dispatchEvent(end);
  expect(end.defaultPrevented).toBe(true);
  expect(trigger.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }))).toBe(
    true,
  );
  expect(panel()?.querySelectorAll('[role="button"]')).toHaveLength(4);
  const target = panel()?.querySelector<HTMLElement>('[aria-label="Bea"]');
  act(() => target?.click());
  expect(send.mock.calls).toEqual([['Bea']]);
  expect(tap).not.toHaveBeenCalled();
  expect(panel()).toBeNull();
});

it.each([true, false])(
  'resolves against the highlighted DOM target on release (reflow: %s)',
  async (reflow) => {
    pointer('pointerdown');
    await tick(HOLD_MS);
    await tick();
    await tick();
    const buttons = panel()?.querySelectorAll<HTMLElement>('[role="button"]');
    if (!buttons?.[0] || !buttons[1]) throw new Error('Missing quick recipients');
    const first = new DOMRect(16, 104, 48, 48);
    const next = new DOMRect(72, 104, 48, 48);
    buttons[0].getBoundingClientRect = () => first;
    buttons[1].getBoundingClientRect = () => next;
    pointer('pointermove', 32, 128);
    if (reflow) {
      buttons[0].getBoundingClientRect = () => next;
      buttons[1].getBoundingClientRect = () => first;
    }
    pointer('pointerup', 32, 128);
    expect(panel()).toBeNull();
    expect(send.mock.calls).toEqual(reflow ? [] : [['Alex']]);
    expect(tap).not.toHaveBeenCalled();
  },
);

it.each([
  ['ltr', 'ArrowRight'],
  ['rtl', 'ArrowLeft'],
])('moves and restores keyboard focus (%s)', async (dir, next) => {
  document.documentElement.dir = dir;
  act(() => trigger.focus());
  key('F10', true);
  await tick();
  await tick();
  await tick();
  expect(focus()).toBe('Alex');
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  key(next);
  expect(focus()).toBe('Bea');
  key('End');
  expect(focus()).toBe('Daria');
  key('Tab');
  expect(focus()).toBe('Alex');
  key('Escape');
  await tick();
  expect(panel()).toBeNull();
  expect(focus()).toBe('Share');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(send).not.toHaveBeenCalled();
});
