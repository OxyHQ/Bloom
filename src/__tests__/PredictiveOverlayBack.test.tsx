import type { ComponentType } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { BackHandler, Platform, UIManager } from 'react-native';
import { makeMutable } from 'react-native-reanimated';

import { AppShell } from '../app-shell';
import { DrawerBackGesture } from '../app-shell/DrawerBackGesture';
import { RiHomeLine } from '../icons/remix';
import * as Motion from '../hooks/use-prefers-reduced-motion';
import { OverlayRoot } from '../overlay';
import { hasBackOwner } from '../overlay/back-ownership';
import { usePredictiveOverlayBack } from '../overlay/use-predictive-overlay-back';
import { PortalOutlet, PortalProvider } from '../portal';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { mockWindowSize } from './support/window-size';

jest.mock('react-native', () => ({
  __esModule: true,
  ...jest.requireActual('../../__mocks__/react-native'),
  UIManager: {
    getViewManagerConfig: jest.fn((name) => (name === 'BloomPredictiveOverlayBack' ? {} : null)),
  },
  requireNativeComponent: jest.fn((name) => name),
}));

const NAME = 'BloomPredictiveOverlayBack';
const Host = NAME as unknown as ComponentType;
const originalOS = Platform.OS;
const platform = Platform as { OS: string };

beforeEach(() => {
  platform.OS = 'android';
  jest.clearAllMocks();
  mockWindowSize({ width: 390, height: 900, scale: 1, fontScale: 1 });
  jest.spyOn(Motion, 'usePrefersReducedMotion').mockReturnValue(false);
});

afterEach(() => {
  platform.OS = originalOS;
  jest.restoreAllMocks();
});

const nav = [{ key: 'home', label: 'Home', href: '/', icon: RiHomeLine }];
function shell(drawer: 'overlay' | 'reveal', onChange: (open: boolean) => void, open?: boolean) {
  return (
    <BloomThemeProvider mode="light" colorPreset="teal">
      <PortalProvider>
        <AppShell
          testID="shell"
          drawer={drawer}
          drawerOpen={open}
          onDrawerOpenChange={onChange}
          title="Home"
          sidebar={{ items: nav }}
        />
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>
  );
}

type Frame = { phase: 'start' | 'progress' | 'cancel' | 'commit'; progress: number; edge: 'right' };
function gesture(tree: ReturnType<typeof render>) {
  const callback = tree.UNSAFE_getByType(Host).props.onBloomOverlayBack as (frame: Frame) => void;
  return (phase: Frame['phase'], progress = 0) =>
    act(() => callback({ phase, progress, edge: 'right' }));
}

it('does not resolve a native view for a closed drawer and keeps it out of accessibility', () => {
  const change = jest.fn();
  const tree = render(shell('reveal', change));
  expect(UIManager.getViewManagerConfig).not.toHaveBeenCalledWith(NAME);
  expect(tree.UNSAFE_queryByType(Host)).toBeNull();
  fireEvent.press(tree.getByTestId('shell-header-menu'));
  expect(tree.UNSAFE_getByType(Host).props).toMatchObject({
    accessible: false,
    pointerEvents: 'none',
    collapsable: false,
    ownsBack: true,
  });
  expect(hasBackOwner()).toBe(true);
  const frame = gesture(tree);
  frame('start');
  frame('progress', 0.75);
  expect(tree.getByTestId('shell-navigation-drawer').props.accessibilityViewIsModal).toBe(true);
  frame('cancel');
  expect(change.mock.calls).toEqual([[true]]);
  frame('start');
  frame('commit');
  expect(change.mock.calls).toEqual([[true], [false]]);
  expect(tree.UNSAFE_queryByType(Host)).toBeNull();
  expect(hasBackOwner()).toBe(false);
});

it('takes over a moving drawer in place, restores it on cancel, and ignores a stale commit after unmount', () => {
  const progress = makeMutable(0.68);
  const onClose = jest.fn();
  const tree = render(<DrawerBackGesture inFlow progress={progress} onClose={onClose} />);
  const frame = gesture(tree);
  frame('start', 0.1);
  expect(progress.value).toBeCloseTo(0.612);
  frame('progress', 0.75);
  expect(progress.value).toBeCloseTo(0.17);
  frame('cancel');
  expect(progress.value).toBe(1);
  expect(onClose).not.toHaveBeenCalled();
  tree.unmount();
  frame('commit');
  expect(onClose).not.toHaveBeenCalled();
});

it.each(['overlay', 'reveal'] as const)(
  'keeps the %s drawer usable when a controlled parent declines Back',
  (drawer) => {
    const change = jest.fn();
    const tree = render(shell(drawer, change, true));
    const frame = gesture(tree);
    const progress = tree.UNSAFE_getByType(DrawerBackGesture).props.progress;
    frame('start');
    frame('progress', 0.6);
    expect(progress.value).toBeCloseTo(0.4);
    frame('commit');
    expect(change.mock.calls).toEqual([[false]]);
    expect(progress.value).toBe(1);
    expect(tree.UNSAFE_getByType(Host).props.ownsBack).toBe(true);
    frame('commit'); // hardware button, no start or progress
    expect(change.mock.calls).toEqual([[false], [false]]);
  },
);

it.each(['overlay', 'reveal'] as const)(
  'keeps regular Back for the %s drawer with reduced motion',
  (drawer) => {
    jest.mocked(Motion.usePrefersReducedMotion).mockReturnValue(true);
    const change = jest.fn();
    const tree = render(shell(drawer, change, true));
    expect(tree.UNSAFE_queryByType(Host)).toBeNull();
    const registrations = (BackHandler.addEventListener as jest.Mock).mock.calls;
    const hardware = registrations[registrations.length - 1]?.[1];
    act(() => {
      expect(hardware()).toBe(true);
    });
    expect(change.mock.calls).toEqual([[false]]);
  },
);

it.each(['missing', 'throws', 'ios', 'web'])(
  'never requests an unregistered native host (%s)',
  (reason) => {
    jest.isolateModules(() => {
      const rn = require('react-native');
      rn.Platform.OS = reason === 'ios' || reason === 'web' ? reason : 'android';
      rn.UIManager.getViewManagerConfig.mockImplementation(() => {
        if (reason === 'throws') throw new Error('unregistered');
        return null;
      });
      const {
        isPredictiveOverlayBackAvailable,
      } = require('../overlay/use-predictive-overlay-back');
      expect(isPredictiveOverlayBackAvailable()).toBe(false);
      expect(rn.requireNativeComponent).not.toHaveBeenCalledWith(NAME);
    });
  },
);

function Surface({
  covered,
  current,
  start,
  cancel,
}: {
  covered: boolean;
  current: () => void;
  start: () => void;
  cancel: () => void;
}) {
  const back = usePredictiveOverlayBack({
    enabled: true,
    onStart: start,
    onProgress: jest.fn(),
    onCancel: cancel,
    onCommit: current,
  });
  return (
    <>
      <OverlayRoot>{back}</OverlayRoot>
      {covered ? <OverlayRoot>{null}</OverlayRoot> : null}
    </>
  );
}

it('assigns ownership at the mount point, yields to plain overlays and rejects queued commits', () => {
  const start = jest.fn();
  const close = jest.fn();
  const cancel = jest.fn();
  const tree = render(<Surface start={start} cancel={cancel} covered={false} current={close} />);
  const frame = gesture(tree);
  const owns = () => tree.UNSAFE_getByType(Host).props.ownsBack;
  expect(owns()).toBe(true);
  frame('start');
  expect(start).toHaveBeenCalledWith('right');
  tree.rerender(<Surface start={start} cancel={cancel} covered current={close} />);
  expect(owns()).toBe(false);
  frame('commit');
  expect(close).not.toHaveBeenCalled();
  expect(cancel).toHaveBeenCalledTimes(1);
  const next = jest.fn();
  tree.rerender(<Surface start={start} cancel={cancel} covered={false} current={next} />);
  expect(owns()).toBe(true);
  frame('commit');
  expect(close).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledTimes(1);
});

it('yields the in-flow drawer to the first portal, even without a predictive handler above it', () => {
  const progress = makeMutable(1);
  const close = jest.fn();
  const drawer = <DrawerBackGesture inFlow progress={progress} onClose={close} />;
  const tree = render(
    <>
      {drawer}
      <OverlayRoot>{null}</OverlayRoot>
    </>,
  );
  expect(tree.UNSAFE_getByType(Host).props.ownsBack).toBe(false);
  tree.rerender(drawer);
  expect(tree.UNSAFE_getByType(Host).props.ownsBack).toBe(true);
});
