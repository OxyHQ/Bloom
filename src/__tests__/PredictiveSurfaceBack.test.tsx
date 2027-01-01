import type { ComponentType, ReactNode } from 'react';
import { act, render } from '@testing-library/react-native';
import { BackHandler, Platform, Text, View } from 'react-native';
import { makeMutable } from 'react-native-reanimated';
import { SafeAreaFrameContext } from 'react-native-safe-area-context';

import { BottomSheet } from '../bottom-sheet';
import { Dialog } from '../dialog';
import * as Motion from '../hooks/use-prefers-reduced-motion';
import { RiSettings6Line } from '../icons/remix/RiSettings6Line';
import { SettingsModal } from '../settings-modal/SettingsModal';
import { SurfaceBackGesture } from '../overlay/SurfaceBackGesture';
import { PortalOutlet, PortalProvider } from '../portal';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { VideoFullscreen } from '../video-controls/VideoFullscreen';
import { mockWindowSize } from './support/window-size';

jest.mock('react-native', () => ({
  __esModule: true,
  ...jest.requireActual('../../__mocks__/react-native'),
  UIManager: {
    getViewManagerConfig: jest.fn((name) => (name === 'BloomPredictiveOverlayBack' ? {} : null)),
  },
  requireNativeComponent: jest.fn((name) => name),
}));

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('../../__mocks__/react-native-safe-area-context'),
  SafeAreaFrameContext: require('react').createContext(null),
  SafeAreaView: require('react-native').View,
}));

jest.mock('../settings-modal/modal-portal', () =>
  jest.requireActual('../settings-modal/modal-portal.native'),
);

const NAME = 'BloomPredictiveOverlayBack';
const Host = NAME as unknown as ComponentType;
const originalOS = Platform.OS;
const originalFrame = globalThis.requestAnimationFrame;
const originalCancel = globalThis.cancelAnimationFrame;
const platform = Platform as { OS: string };

beforeEach(() => {
  platform.OS = 'android';
  globalThis.requestAnimationFrame = (callback) =>
    setTimeout(() => callback(Date.now()), 16) as unknown as number;
  globalThis.cancelAnimationFrame = (handle) => clearTimeout(handle);
  jest.clearAllMocks();
  mockWindowSize({ width: 390, height: 900, scale: 1, fontScale: 1 });
  jest.spyOn(Motion, 'usePrefersReducedMotion').mockReturnValue(false);
});

afterEach(() => {
  platform.OS = originalOS;
  globalThis.requestAnimationFrame = originalFrame;
  globalThis.cancelAnimationFrame = originalCancel;
  jest.restoreAllMocks();
});

type Frame = { phase: 'start' | 'progress' | 'cancel' | 'commit'; progress: number; edge: 'right' };
function gesture(tree: ReturnType<typeof render>) {
  const callback = tree.UNSAFE_getByType(Host).props.onBloomOverlayBack as (frame: Frame) => void;
  return (phase: Frame['phase'], progress = 0) =>
    act(() => callback({ phase, progress, edge: 'right' }));
}

function hardwareBack() {
  const calls = jest.mocked(BackHandler.addEventListener).mock.calls;
  const back = calls[calls.length - 1]?.[1];
  act(() => {
    expect(back?.({ type: 'hardwareBackPress', timeStamp: Date.now() })).toBe(true);
  });
}

function wrapper(ui: ReactNode) {
  return (
    <BloomThemeProvider mode="light" colorPreset="teal">
      <PortalProvider>
        {ui}
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>
  );
}

it('follows the actual height of the sheet, cancels to rest and asks the guard only on commit', () => {
  const guard = jest.fn(() => false);
  const dismiss = jest.fn();
  const tree = render(
    wrapper(
      <BottomSheet open previewBackDismissal onDismissAttempt={guard} onDismiss={dismiss}>
        <Text>Photos</Text>
      </BottomSheet>,
    ),
  );
  const frame = gesture(tree);
  const { height, position } = tree.UNSAFE_getByType(SurfaceBackGesture).props;
  height.value = 200;
  frame('start');
  frame('progress', 0.5);
  expect(position.value).toBeCloseTo(35);
  expect(guard).not.toHaveBeenCalled();
  frame('cancel');
  expect(position.value).toBe(0);
  height.value = 700;
  frame('start');
  frame('progress', 0.5);
  expect(position.value).toBeCloseTo(48);
  frame('commit');
  expect(guard.mock.calls).toEqual([['back']]);
  expect(position.value).toBe(0);
  expect(dismiss).not.toHaveBeenCalled();
  guard.mockReturnValue(true);
  frame('commit');
  expect(guard).toHaveBeenCalledTimes(2);
});
it('does not preview an arbitrary guard, a nested step or a modal that blocks Back', () => {
  const step = jest.fn();
  const tree = render(
    wrapper(
      <BottomSheet open onDismissAttempt={jest.fn()}>
        <Text>Photo</Text>
      </BottomSheet>,
    ),
  );
  expect(tree.UNSAFE_queryByType(Host)).toBeNull();
  tree.rerender(
    wrapper(
      <Dialog open placement="bottom" header={{ title: 'Step', onBack: step }}>
        <Text>Photo</Text>
      </Dialog>,
    ),
  );
  expect(tree.UNSAFE_queryByType(Host)).toBeNull();
  expect(step).not.toHaveBeenCalled();
  tree.rerender(
    wrapper(
      <Dialog open placement="bottom" dismissOnBack={false}>
        <Text>Photo</Text>
      </Dialog>,
    ),
  );
  expect(tree.UNSAFE_queryByType(Host)).toBeNull();
  tree.rerender(
    wrapper(
      <Dialog open placement="bottom">
        <Text>Photo</Text>
      </Dialog>,
    ),
  );
  expect(tree.UNSAFE_getByType(Host)).toBeTruthy();
});

it.each(['end', 'bottom', 'center'] as const)(
  'restores a %s dialog when interrupted, including if the header gains a step',
  (placement) => {
    const step = jest.fn(),
      close = jest.fn();
    const ui = (back?: () => void) =>
      wrapper(
        <Dialog
          open
          placement={placement}
          header={{ title: 'Details', onBack: back }}
          onClose={close}
        >
          <Text>Photos</Text>
        </Dialog>,
      );
    const tree = render(ui());
    const frame = gesture(tree);
    const props = tree.UNSAFE_getByType(SurfaceBackGesture).props;
    if (props.kind === 'bottom') props.height.value = 420;
    const origin = props.position.value;
    frame('start');
    frame('progress', 0.54);
    expect(props.position.value).not.toBe(origin);
    frame('cancel');
    expect(props.position.value).toBe(origin);
    frame('start');
    frame('progress', 0.3);
    tree.rerender(ui(step));
    expect(tree.UNSAFE_queryByType(Host)).toBeNull();
    expect(props.position.value).toBe(origin);
    expect(step).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  },
);

it('supports a centered card on wider screens, moving and restoring the dimmer together', () => {
  const position = makeMutable(1),
    backdrop = makeMutable(1),
    close = jest.fn(() => true);
  const tree = render(
    <SurfaceBackGesture
      open
      enabled
      kind="card"
      position={position}
      backdrop={backdrop}
      onRequestClose={close}
    />,
  );
  const frame = gesture(tree);
  frame('start');
  frame('progress', 0.55);
  expect(position.value).toBeCloseTo(0.824);
  expect(backdrop.value).toBeCloseTo(0.769);
  frame('cancel');
  expect(position.value).toBe(1);
  expect(backdrop.value).toBe(1);
  expect(close).not.toHaveBeenCalled();
  frame('commit');
  expect(close).toHaveBeenCalledTimes(1);
});

it('keeps ordinary dismissal when motion is reduced', () => {
  jest.mocked(Motion.usePrefersReducedMotion).mockReturnValue(true);
  const tree = render(
    wrapper(
      <Dialog open placement="end">
        <Text>Photo</Text>
      </Dialog>,
    ),
  );
  expect(tree.UNSAFE_queryByType(Host)).toBeNull();
});

describe('Settings levels', () => {
  const groups = [
    {
      label: 'Settings',
      items: [{ key: 'profile', label: 'Profile', page: 'profile', icon: RiSettings6Line }],
    },
  ];
  const pages = { profile: { title: 'Profile', content: <Text>Account details</Text> } };
  const settings = (guard: () => boolean, close: () => void, open = true) =>
    wrapper(
      <SettingsModal
        open={open}
        initialView="page"
        testID="settings"
        groups={groups}
        pages={pages}
        onBeforeLeave={guard}
        onClose={close}
      />,
    );
  const flush = () =>
    act(() => {
      jest.advanceTimersByTime(400);
    });

  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('previews only the compact page, checks its guard on commit and closes on the next Back', () => {
    const guard = jest.fn(() => false),
      close = jest.fn();
    const tree = render(settings(guard, close));
    flush();
    const frame = gesture(tree);
    const [card, page] = tree.UNSAFE_getAllByType(SurfaceBackGesture);
    if (!card || !page) throw new Error('Expected both Settings levels');
    const { position, backdrop } = card.props;
    const inner = page.props.position;
    frame('start');
    frame('progress', 0.8);
    expect(inner.value).toBeLessThan(1);
    expect([position.value, backdrop.value]).toEqual([1, 1]);
    frame('cancel');
    expect(inner.value).toBe(1);
    expect(guard).not.toHaveBeenCalled();
    frame('start');
    frame('progress', 0.8);
    frame('commit');
    expect(guard.mock.calls).toEqual([['navigation']]);
    expect(inner.value).toBe(1);
    expect(tree.getByText('Account details')).toBeTruthy();
    guard.mockReturnValue(true);
    frame('start');
    frame('progress', 0.8);
    frame('commit');
    expect(tree.getByTestId('settings-nav-profile')).toBeTruthy();
    expect(tree.queryByText('Account details')).toBeNull();
    frame('commit'); // The previous page cannot close its parent after unmount.
    expect(close).not.toHaveBeenCalled();
    const root = gesture(tree);
    root('start');
    root('progress', 0.75);
    expect(position.value).toBeLessThan(1);
    expect(backdrop.value).toBeLessThan(1);
    root('commit');
    expect(guard.mock.calls).toEqual([['navigation'], ['navigation'], ['close']]);
    expect(close).toHaveBeenCalledTimes(1);
    tree.rerender(settings(guard, close, false));
    expect(tree.UNSAFE_queryByType(Host)).toBeNull();
    flush();
    expect(tree.queryByTestId('settings')).toBeNull();
    expect([position.value, backdrop.value]).toEqual([0, 0]);
  });

  it('drops a stale page commit on resize and restores the panel when the owner keeps it open', () => {
    const guard = jest.fn(() => true),
      close = jest.fn();
    const tree = render(settings(guard, close));
    flush();
    const stale = gesture(tree);
    stale('start');
    stale('progress', 0.7);
    mockWindowSize({ width: 900, height: 390 });
    tree.rerender(settings(guard, close));
    stale('commit');
    expect(guard).not.toHaveBeenCalled();
    const root = gesture(tree);
    const { position, backdrop } = tree.UNSAFE_getByType(SurfaceBackGesture).props;
    root('start');
    root('progress', 0.75);
    root('commit');
    expect(guard.mock.calls).toEqual([['close']]);
    expect(close).toHaveBeenCalledTimes(1);
    flush();
    expect([position.value, backdrop.value]).toEqual([1, 1]);
    expect(tree.getByText('Account details')).toBeTruthy();
  });

  it('preserves inner-first hardware Back with reduced motion', () => {
    jest.mocked(Motion.usePrefersReducedMotion).mockReturnValue(true);
    const guard = jest.fn(() => true),
      close = jest.fn();
    const tree = render(settings(guard, close));
    flush();
    expect(tree.UNSAFE_queryByType(Host)).toBeNull();
    hardwareBack();
    expect(close).not.toHaveBeenCalled();
    expect(tree.getByTestId('settings-nav-profile')).toBeTruthy();
    hardwareBack();
    expect(guard.mock.calls).toEqual([['navigation'], ['close']]);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('Fullscreen video returning to portrait', () => {
  const portrait = { x: 0, y: 0, width: 390, height: 900 };
  const landscape = { ...portrait, width: 900, height: 390 };
  const advance = (ms: number) =>
    act(() => {
      jest.advanceTimersByTime(ms);
    });
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  function player() {
    const close = jest.fn();
    const orientation = {
      OrientationLock: { LANDSCAPE: 5, OTHER: 8, UNKNOWN: 9 },
      getOrientationLockAsync: jest.fn(async () => 3),
      lockAsync: jest.fn(async (_lock: number) => {}),
    };
    const picture = (open: boolean, safeFrame = landscape, child?: ReactNode) =>
      wrapper(
        <SafeAreaFrameContext.Provider value={safeFrame}>
          <VideoFullscreen
            testID="player"
            open={open}
            onClose={close}
            orientation={orientation}
            aspectRatio={16 / 9}
          >
            <View>
              <Text>Film</Text>
              {child}
            </View>
          </VideoFullscreen>
        </SafeAreaFrameContext.Provider>,
      );
    const tree = render(picture(true, portrait));
    mockWindowSize(landscape);
    tree.rerender(picture(true));
    const frame = gesture(tree);
    const { position } = tree.UNSAFE_getByType(SurfaceBackGesture).props;
    frame('start');
    frame('progress', 0.75);
    expect(position.value).toBeLessThan(1);
    return { tree, frame, position, picture, close };
  }

  it('does not spring back or dismiss again during an accepted exit with a stale landscape frame', () => {
    const { tree, frame, position, picture, close } = player();
    const released = position.value;
    frame('commit');
    expect(close).toHaveBeenCalledTimes(1);
    tree.rerender(picture(false));
    advance(300);
    expect(position.value).toBe(released);
    expect(tree.UNSAFE_queryByType(Host)).toBeNull();
    frame('commit');
    hardwareBack();
    expect(close).toHaveBeenCalledTimes(1);
    mockWindowSize(portrait);
    tree.rerender(picture(false, landscape));
    advance(300);
    expect(position.value).toBe(released);
    const fade = tree.getByTestId('player').props.exiting();
    expect(fade.initialValues.opacity).toBe(released);
    expect(fade.animations.opacity).toBe(0);
    expect(tree.getAllByText('Film')).toHaveLength(1);
    tree.rerender(picture(false, portrait));
    expect(tree.queryByTestId('player')).toBeNull();
    expect(tree.getAllByText('Film')).toHaveLength(1);
  });

  it('leaves Back to a nested fullscreen control even during the picture handoff', () => {
    const { tree, frame, picture, close } = player();
    const inner = jest.fn();
    frame('commit');
    const controls = (
      <Dialog open presentation="fullscreen" onClose={inner}>
        <Text>Playback options</Text>
      </Dialog>
    );
    tree.rerender(picture(false, landscape, controls));
    advance(100);
    const active = tree.UNSAFE_getByType(Host);
    expect(active.props.ownsBack).toBe(true);
    gesture(tree)('commit');
    expect(inner).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('restores a cancelled preview or declined close and accepts a real reopen during rotation', () => {
    const { tree, frame, position, picture, close } = player();
    frame('cancel');
    expect(position.value).toBe(1);
    expect(close).not.toHaveBeenCalled();
    frame('start');
    frame('progress', 0.75);
    frame('commit');
    advance(300);
    expect(position.value).toBe(1);
    expect(close).toHaveBeenCalledTimes(1);
    frame('start');
    frame('progress', 0.75);
    frame('commit');
    tree.rerender(picture(false));
    advance(150);
    expect(position.value).toBeLessThan(1);
    tree.rerender(picture(true));
    advance(2000);
    expect(position.value).toBe(1);
    expect(tree.getAllByText('Film')).toHaveLength(1);
    gesture(tree)('commit');
    expect(close).toHaveBeenCalledTimes(3);
  });
});
