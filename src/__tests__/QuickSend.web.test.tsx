/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native-web'),
  useWindowDimensions: () => ({ width: 360, height: 640, scale: 1, fontScale: 1 }),
}));
jest.mock('../portal', () => jest.requireActual('../portal/index.web'));
jest.mock('../surface/Surface', () => jest.requireActual('../surface/Surface.web'));

import { DropdownMenu, DropdownMenuTrigger } from '../dropdown-menu/DropdownMenu.web';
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

function withShareMenu(quick = true) {
  const menu = jest.fn();
  act(() =>
    root.render(
      <BloomThemeProvider mode="light">
        <EngagementBar>
          <DropdownMenu onOpenChange={menu}>
            <DropdownMenuTrigger asChild label="Share">
              <EngagementAction
                icon={OxySendPlaneFill}
                accessibilityLabel="Share"
                quickSend={quick ? { label: 'Quick send', recent: recipients } : undefined}
              />
            </DropdownMenuTrigger>
          </DropdownMenu>
        </EngagementBar>
      </BloomThemeProvider>,
    ),
  );
  const control = container.querySelector<HTMLElement>('[role="button"][aria-label="Share"]');
  if (!control) throw new Error('Missing share action');
  trigger = control;
  trigger.getBoundingClientRect = () => new DOMRect(12, 168, 32, 28);
  act(() => trigger.focus());
  return menu;
}

it.each([true, false])(
  'keeps the menu as the primary action, including its keyboard open (quick: %s)',
  async (quick) => {
    const menu = withShareMenu(quick);
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    key('ArrowUp');
    await tick();
    await tick();
    expect(menu.mock.calls).toEqual([[true]]);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    key('F10', true);
    await tick();
    expect(recipients).not.toHaveBeenCalled();
    expect(panel()).toBeNull();
    act(() => trigger.click());
    expect(menu.mock.calls).toEqual([[true], [false]]);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  },
);

it('lets a menu trigger offer recipients on Shift+F10 and restores the menu after dismissal', async () => {
  const menu = withShareMenu();
  key('F10', true);
  await tick();
  await tick();
  await tick();
  expect(menu).not.toHaveBeenCalled();
  expect(panel()).not.toBeNull();
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
  key('Escape');
  await tick();
  expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(send).not.toHaveBeenCalled();
  expect(focus()).toBe('Share');
});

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

it('focuses the first recipient during the material fade so the first arrow selects the next person', async () => {
  const menu = withShareMenu();
  key('F10', true);
  await tick();
  await tick();
  const frame = panel()?.closest<HTMLElement>('[style*="--bloom-surface-presence-ms"]');
  expect(frame?.style.getPropertyValue('--bloom-surface-presence-ms')).toBe('145ms');
  expect(focus()).toBe('Alex');
  key('ArrowRight');
  await tick(180);
  expect(focus()).toBe('Bea');
  act(() => (document.activeElement as HTMLElement).click());
  expect(send.mock.calls).toEqual([['Bea']]);
  expect(menu).not.toHaveBeenCalled();
});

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
  // A portaled row may have no enclosing RN Web direction provider. The
  // anchor is on the physical left, so a mirrored row must use a right inset.
  const frame = panel()?.closest<HTMLElement>('[style*="width: 232px"]');
  expect(frame?.style[dir === 'rtl' ? 'right' : 'left']).toBe(dir === 'rtl' ? '118px' : '10px');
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
