import React from 'react';
import { AccessibilityInfo, type View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { MockGesture } from '../../__mocks__/react-native-gesture-handler';
import { EngagementAction, EngagementBar, type QuickSendOptions } from '../engagement-bar';
import { PortalOutlet, PortalProvider } from '../portal';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { OxySendPlaneFill } from '../icons/oxy/OxySendPlaneFill';
import { FOCUS_SETTLE_MS } from '../hooks/use-accessibility-focus';

// Jest normally picks the web/default binding. Drive Gesture Handler's native
// activation, move and deactivation callbacks with window coordinates.
jest.mock('../engagement-bar/QuickSendTrigger', () =>
  jest.requireActual('../engagement-bar/QuickSendTrigger.native'),
);
const mockHaptic = jest.fn();
jest.mock('../hooks/use-haptics', () => ({
  ...jest.requireActual('../hooks/use-haptics'),
  useHaptics: () => mockHaptic,
}));

const normal = jest.fn();
const send = jest.fn();
const other = jest.fn();
const recent = jest.fn(() => [
  { id: 'a', name: 'Alex', onSend: () => send('a') },
  { id: 'b', name: 'Bea', onSend: () => send('b') },
]);
const suggestions = jest.fn(async (_signal: AbortSignal) => recent());
type Measure = (x: number, y: number, width: number, height: number) => void;
const source = { measureInWindow: (done: Measure) => done(24, 180, 32, 32) };
const alex = { measureInWindow: (done: Measure) => done(16, 118, 48, 48) };
const bea = { measureInWindow: (done: Measure) => done(72, 118, 48, 48) };
const ref = React.createRef<React.ComponentRef<typeof View>>();

function bar(options: Partial<QuickSendOptions> = {}, disabled = false) {
  return (
    <BloomThemeProvider mode="light" colorPreset="teal">
      <PortalProvider>
        <EngagementBar>
          <EngagementAction
            icon={OxySendPlaneFill}
            accessibilityLabel="Share"
            accessibilityActions={[{ name: 'custom', label: 'Custom' }]}
            onAccessibilityAction={other}
            ref={ref}
            disabled={disabled}
            onPress={normal}
            quickSend={{ label: 'Quick send', recent, suggestions, ...options }}
          />
        </EngagementBar>
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>
  );
}

function mount(options: Partial<QuickSendOptions> = {}) {
  const screen = render(bar(options), {
    createNodeMock: (element) => {
      const label = (element.props as { accessibilityLabel?: string }).accessibilityLabel;
      if (label === 'Share') return source;
      if (label === 'Alex' || label === 'Quick send') return alex;
      return label === 'Bea' ? bea : {};
    },
  });
  const action = () => screen.getByLabelText('Share');
  const pan = () => screen.UNSAFE_getByType(GestureDetector).props.gesture as MockGesture;
  const event = (key: string, absoluteX = 40, absoluteY = 194, canceled = false) =>
    act(async () => {
      pan().__handlers[key]?.({ absoluteX, absoluteY, canceled } as never);
    });
  return { screen, action, pan, event };
}

beforeEach(() => jest.clearAllMocks());

it('keeps the same ref and normal press, with zero directory work before activation', () => {
  const { action, pan } = mount();
  expect(ref.current).toBe(source);
  expect(pan().__config).toMatchObject({
    activateAfterLongPress: 500,
    maxPointers: 1,
    enabled: true,
  });
  fireEvent.press(action());
  expect(normal).toHaveBeenCalledTimes(1);
  expect(mockHaptic).toHaveBeenCalledWith('light');
  expect(recent).not.toHaveBeenCalled();
  expect(suggestions).not.toHaveBeenCalled();
});

it('delivers only once to the aimed recipient, even if a delayed press follows', async () => {
  const { screen, action, event } = mount();
  await event('onActivate');
  expect(mockHaptic).toHaveBeenCalledWith('medium');
  expect(recent).toHaveBeenCalledTimes(1);
  expect(suggestions).not.toHaveBeenCalled();
  await event('onUpdate', 40, 144);
  await event('onUpdate', 92, 144);
  await event('onDeactivate', 92, 144);
  fireEvent.press(action());
  expect(normal).not.toHaveBeenCalled();
  expect(send.mock.calls).toEqual([['b']]);
  expect(screen.queryByLabelText('Bea')).toBeNull();
  await event('onBegin');
  fireEvent.press(action());
  expect(normal).toHaveBeenCalledTimes(1);
});

it.each([
  [90, 144, false],
  [40, 144, true],
  [250, 310, false],
])(
  'cancels on a mismatched target, cancellation or an outside release (%s, %s, %s)',
  async (x, y, canceled) => {
    const { screen, event } = mount();
    await event('onActivate');
    await event('onUpdate', 40, 144);
    await event('onDeactivate', x, y, canceled);
    expect(screen.queryByLabelText('Alex')).toBeNull();
    expect(send).not.toHaveBeenCalled();
    expect(normal).not.toHaveBeenCalled();
  },
);

it('leaves the tray open for a tap after lifting over the trigger', async () => {
  const { screen, event } = mount();
  await event('onActivate');
  await event('onDeactivate');
  fireEvent.press(screen.getByLabelText('Alex'));
  expect(send.mock.calls).toEqual([['a']]);
});

it('exposes the hold to assistive technology and restores focus on escape', async () => {
  jest.useFakeTimers();
  try {
    const { screen, action } = mount();
    expect(action().props.accessibilityActions).toEqual([
      { name: 'custom', label: 'Custom' },
      { name: 'longpress', label: 'Quick send' },
    ]);
    fireEvent(action(), 'accessibilityAction', { nativeEvent: { actionName: 'custom' } });
    expect(other).toHaveBeenCalledTimes(1);
    await act(async () => {
      fireEvent(action(), 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
    });
    act(() => jest.advanceTimersByTime(FOCUS_SETTLE_MS + 1));
    expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledWith(alex, 'focus');
    fireEvent(screen.getByLabelText('Quick send'), 'accessibilityEscape');
    act(() => jest.advanceTimersByTime(FOCUS_SETTLE_MS + 1));
    expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenLastCalledWith(source, 'focus');
    expect(send).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

it('aborts suggestions on row recycling and ignores a late directory response', async () => {
  let finish!: (people: ReturnType<typeof recent>) => void;
  const pending = jest.fn(
    (_signal: AbortSignal) =>
      new Promise<ReturnType<typeof recent>>((resolve) => {
        finish = resolve;
      }),
  );
  const { screen, event } = mount({ contextKey: 'r1', recent: () => [], suggestions: pending });
  await event('onActivate');
  const signal = pending.mock.calls[0]?.[0];
  screen.rerender(bar({ contextKey: 'r2' }));
  expect(signal?.aborted).toBe(true);
  await act(async () => finish(recent()));
  expect(screen.queryByLabelText('Alex')).toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it('uses the regular picker when suggestions are unavailable', async () => {
  const error = new Error('offline');
  const onError = jest.fn();
  const { screen, event } = mount({
    recent: () => [],
    suggestions: async () => {
      throw error;
    },
    onError,
  });
  await event('onActivate');
  await event('onDeactivate');
  expect(onError).toHaveBeenCalledWith(error);
  fireEvent.press(screen.getByRole('button', { name: 'Quick send' }));
  expect(normal).toHaveBeenCalledTimes(1);
  expect(send).not.toHaveBeenCalled();
});

it('cancels the tray if the action is disabled after activation', async () => {
  const { screen, event, action, pan } = mount();
  await event('onActivate');
  await event('onUpdate', 92, 144);
  const release = pan().__handlers.onDeactivate;
  expect(screen.getByLabelText('Bea')).toBeTruthy();
  screen.rerender(bar({}, true));
  expect(screen.queryByLabelText('Bea')).toBeNull();
  expect(screen.UNSAFE_queryByType(GestureDetector)).toBeNull();
  expect(action()).toBeDisabled();
  act(() => {
    release?.({ absoluteX: 92, absoluteY: 144, canceled: false } as never);
  });
  expect(normal).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});
