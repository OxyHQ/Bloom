import type { ComponentType, ReactNode } from 'react';
import { act, render } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';
import { makeMutable } from 'react-native-reanimated';

import { BottomSheet } from '../bottom-sheet';
import { Dialog } from '../dialog';
import * as Motion from '../hooks/use-prefers-reduced-motion';
import { SurfaceBackGesture } from '../overlay/SurfaceBackGesture';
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

type Frame = { phase: 'start' | 'progress' | 'cancel' | 'commit'; progress: number; edge: 'right' };
function gesture(tree: ReturnType<typeof render>) {
  const callback = tree.UNSAFE_getByType(Host).props.onBloomOverlayBack as (frame: Frame) => void;
  return (phase: Frame['phase'], progress = 0) =>
    act(() => callback({ phase, progress, edge: 'right' }));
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
