import { createRef, useState, type ComponentType, type ReactNode } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { BackHandler, Keyboard, Modal, Platform, Text, TextInput, View } from 'react-native';
import { makeMutable } from 'react-native-reanimated';
import { SafeAreaFrameContext } from 'react-native-safe-area-context';

import { BottomSheet } from '../bottom-sheet';
import { Dialog, useDialogHeader } from '../dialog';
import type { DialogControlRefProps } from '../dialog/types';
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
  Keyboard: { dismiss: jest.fn(), isVisible: jest.fn(() => false) },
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

function activeMotion(tree: ReturnType<typeof render>) {
  const active = tree
    .UNSAFE_getAllByType(SurfaceBackGesture)
    .filter(({ props }) => props.enabled && props.open);
  if (active.length !== 1 || !active[0]) throw new Error('Expected one active preview');
  return active[0].props;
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
it('previews only the step inside a guarded sheet, never a blocked dismissal', () => {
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
  expect(tree.UNSAFE_getByType(Host)).toBeTruthy();
  expect(activeMotion(tree).kind).toBe('custom');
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
    const props = activeMotion(tree);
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
    frame('commit'); // A stale close gesture cannot take the new step.
    expect(props.position.value).toBe(origin);
    expect(step).not.toHaveBeenCalled();
    const inner = gesture(tree);
    const page = activeMotion(tree);
    expect(page.kind).toBe('custom');
    inner('start');
    inner('progress', 0.6);
    expect(page.position.value).toBeLessThan(1);
    expect(props.position.value).toBe(origin);
    inner('cancel');
    expect(page.position.value).toBe(1);
    expect(step).not.toHaveBeenCalled();
    inner('start');
    inner('progress', 0.6);
    inner('commit'); // A veto leaves the same page mounted.
    expect(step).toHaveBeenCalledTimes(1);
    expect(page.position.value).toBe(1);
    inner('start');
    inner('progress', 0.8);
    tree.rerender(ui());
    inner('commit'); // The old page gesture must not become a close.
    expect(activeMotion(tree).kind).toBe(props.kind);
    expect(page.position.value).toBe(1);
    expect(step).toHaveBeenCalledTimes(1);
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

  it('keeps a subpage in the dialog and gives Back to its actual caller before the rail', () => {
    const guard = jest.fn(() => true);
    const close = jest.fn();
    const change = jest.fn();
    const ui = (page: string) =>
      wrapper(
        <SettingsModal
          open
          initialView="page"
          page={page}
          testID="settings"
          groups={groups}
          pages={{ ...pages, child: { title: 'Child', content: <Text>Nested details</Text> } }}
          onBeforeLeave={guard}
          onClose={close}
          onPageChange={change}
        />,
      );
    const tree = render(ui('profile'));
    flush();
    const stale = gesture(tree);
    stale('start');
    stale('progress', 0.8);
    tree.rerender(ui('child'));
    stale('commit');
    expect(guard).not.toHaveBeenCalled();
    expect(tree.getByText('Nested details')).toBeTruthy();
    const inner = gesture(tree);
    inner('start');
    inner('progress', 0.7);
    inner('cancel');
    expect(guard).not.toHaveBeenCalled();
    guard.mockReturnValue(false);
    inner('start');
    inner('progress', 0.8);
    inner('commit');
    expect(change).not.toHaveBeenCalled();
    expect(activeMotion(tree).position.value).toBe(1);
    guard.mockReturnValue(true);
    inner('start');
    inner('progress', 0.8);
    inner('commit');
    expect(change.mock.calls).toEqual([['profile']]);
    tree.rerender(ui('profile'));
    flush();
    expect(tree.getByText('Account details')).toBeTruthy();
    expect(activeMotion(tree).position.value).toBe(1);
    hardwareBack();
    expect(tree.getByTestId('settings-nav-profile')).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
    expect(guard.mock.calls).toEqual([['navigation'], ['navigation'], ['navigation']]);
  });

  it('hands off actions only after the native portal and its Back handler have gone', () => {
    const presence: boolean[] = [];
    const ref = createRef<DialogControlRefProps>();
    const tree = render(
      wrapper(
        <SettingsModal
          control={{
            id: 'native-settings',
            ref,
            open: () => ref.current?.open(),
            close: (done) => ref.current?.close(done),
          }}
          groups={groups}
          pages={pages}
          testID="settings"
          onClose={() => {
            presence.push(tree.queryByTestId('settings') !== null);
          }}
        />,
      ),
    );
    act(() => ref.current?.open());
    flush();
    expect(tree.getByTestId('settings')).toBeTruthy();
    hardwareBack();
    flush();
    expect(presence).toEqual([false]);
    expect(tree.UNSAFE_queryByType(Host)).toBeNull();
  });

  it('takes a direct subpage link straight to the list without inserting a parent', () => {
    const change = jest.fn();
    const tree = render(
      wrapper(
        <SettingsModal
          open
          page="child"
          initialView="page"
          testID="settings"
          groups={groups}
          pages={{ ...pages, child: { title: 'Child', content: <Text>Nested details</Text> } }}
          onPageChange={change}
        />,
      ),
    );
    flush();
    expect(tree.getByText('Nested details')).toBeTruthy();
    hardwareBack();
    expect(tree.getByTestId('settings-nav-profile')).toBeTruthy();
    expect(change).not.toHaveBeenCalled();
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

function StepEditor({ back }: { back: (depth: number, value: string) => void }) {
  const [value, setValue] = useState('');
  const [depth, setDepth] = useState(0);
  useDialogHeader({
    title: depth ? 'Edit' : 'Save',
    onBack: depth
      ? () => {
          back(depth, value);
          setDepth(depth - 1);
        }
      : undefined,
  });
  return (
    <>
      <TextInput testID="field" value={value} onChangeText={setValue} />
      <Text onPress={() => setDepth(depth + 1)}>{`Step ${depth}`}</Text>
    </>
  );
}

function ProtectedEditor({ busy, back }: { busy: boolean; back: () => void }) {
  useDialogHeader({ title: 'Highlights', onBack: busy ? undefined : back, showClose: false });
  return <Text>Highlight cover</Text>;
}

describe('In-dialog navigation', () => {
  it.each([true, false])(
    'retains the field and returns one step at a time (scrollable=%s)',
    (scrollable) => {
      const back = jest.fn(),
        close = jest.fn();
      const tree = render(
        wrapper(
          <Dialog
            open
            placement="bottom"
            header={{ title: 'Save', largeTitle: false }}
            scrollable={scrollable}
            onClose={close}
          >
            <StepEditor back={back} />
          </Dialog>,
        ),
      );
      const field = tree.getByTestId('field');
      const root = activeMotion(tree);
      expect(root.kind).toBe('bottom');
      fireEvent.changeText(field, 'Draft');
      fireEvent.press(tree.getByText('Step 0'));
      fireEvent.press(tree.getByText('Step 1'));
      expect(tree.getByTestId('field')).toBe(field);
      expect(tree.getByTestId('field').props.value).toBe('Draft');
      const step = gesture(tree);
      const page = activeMotion(tree);
      expect(page.kind).toBe('custom');
      const baseline = root.position.value;
      step('start');
      step('progress', 0.72);
      expect(page.position.value).toBeLessThan(1);
      expect(root.position.value).toBe(baseline);
      expect(back).not.toHaveBeenCalled();
      step('cancel');
      expect(page.position.value).toBe(1);
      expect(tree.getByText('Step 2')).toBeTruthy();
      step('start');
      step('progress', 0.4);
      fireEvent.changeText(field, 'Latest');
      step('commit');
      expect(back.mock.calls).toEqual([[2, 'Latest']]);
      expect(tree.getByText('Step 1')).toBeTruthy();
      gesture(tree)('commit');
      expect(back.mock.calls).toEqual([
        [2, 'Latest'],
        [1, 'Latest'],
      ]);
      expect(tree.getByText('Step 0')).toBeTruthy();
      expect(tree.getByTestId('field')).toBe(field);
      expect(activeMotion(tree).kind).toBe('bottom');
      expect(close).not.toHaveBeenCalled();
    },
  );

  it('permits a step in a protected editor and drops it when busy or replaced by a custom left slot', () => {
    const back = jest.fn(),
      close = jest.fn();
    const ui = (busy: boolean, custom = false) =>
      wrapper(
        <Dialog
          open
          placement="bottom"
          header={{ title: 'Highlights', left: custom ? <Text>Done</Text> : undefined }}
          scrollable={false}
          dismissOnBack={false}
          dismissOnBackdrop={false}
          onClose={close}
        >
          <ProtectedEditor busy={busy} back={back} />
        </Dialog>,
      );
    const tree = render(ui(false));
    gesture(tree)('commit');
    expect(back).toHaveBeenCalledTimes(1);
    const old = gesture(tree);
    old('start');
    old('progress', 0.65);
    tree.rerender(ui(true));
    old('commit');
    expect(tree.UNSAFE_queryByType(Host)).toBeNull();
    tree.rerender(ui(false, true));
    expect(tree.UNSAFE_queryByType(Host)).toBeNull();
    expect(back).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });

  it('lets the top child take a gesture, preserving its parent and rejecting a late parent commit', () => {
    const parent = jest.fn(),
      child = jest.fn();
    const ui = (showChild: boolean) =>
      wrapper(
        <Dialog open placement="end" header={{ title: 'Parent', onBack: parent }}>
          <Text>Editor</Text>
          {showChild && (
            <Dialog open placement="end" header={{ title: 'Child', onBack: child }}>
              <Text>Cover</Text>
            </Dialog>
          )}
        </Dialog>,
      );
    const tree = render(ui(false));
    const old = gesture(tree);
    const { position } = activeMotion(tree);
    old('start');
    old('progress', 0.64);
    tree.rerender(ui(true));
    old('commit');
    expect(parent).not.toHaveBeenCalled();
    expect(position.value).toBe(1);
    const owners = tree.UNSAFE_getAllByType(Host).filter((node) => node.props.ownsBack);
    expect(owners).toHaveLength(1);
    act(() => owners[0]?.props.onBloomOverlayBack({ phase: 'commit', progress: 1, edge: 'left' }));
    expect(child).toHaveBeenCalledTimes(1);
    expect(parent).not.toHaveBeenCalled();
    tree.rerender(ui(false));
    gesture(tree)('commit');
    expect(parent).toHaveBeenCalledTimes(1);
  });

  it('keeps a wide centered card and its dimmer at rest while a step moves', () => {
    mockWindowSize({ width: 1100, height: 720 });
    const back = jest.fn();
    const tree = render(
      wrapper(
        <Dialog open placement="center" header={{ title: 'Editor', onBack: back }}>
          <Text>Body</Text>
        </Dialog>,
      ),
    );
    const card = tree
      .UNSAFE_getAllByType(SurfaceBackGesture)
      .find((node) => node.props.kind === 'card');
    if (!card) throw new Error('Expected a centered card');
    const { position, backdrop } = card.props;
    const frame = gesture(tree);
    frame('start');
    frame('progress', 0.78);
    expect(activeMotion(tree).position.value).toBeLessThan(1);
    expect([position.value, backdrop.value]).toEqual([1, 1]);
    frame('commit');
    expect(back).toHaveBeenCalledTimes(1);
  });

  it.each(['bottom', 'center'] as const)(
    'dismisses the IME before the nested page in a %s dialog',
    (placement) => {
      const back = jest.fn();
      const tree = render(
        wrapper(
          <Dialog open placement={placement} header={{ title: 'Edit', onBack: back }}>
            <TextInput />
          </Dialog>,
        ),
      );
      const request = () => tree.UNSAFE_getByType(Modal).props.onRequestClose();
      jest.mocked(Keyboard.isVisible).mockReturnValueOnce(true);
      act(request);
      expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
      expect(back).not.toHaveBeenCalled();
      act(request);
      expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
      expect(back).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps native Back and a single step when motion is disabled', () => {
    jest.mocked(Motion.usePrefersReducedMotion).mockReturnValue(true);
    const back = jest.fn(),
      close = jest.fn();
    const tree = render(
      wrapper(
        <Dialog
          open
          placement="bottom"
          dismissOnBack={false}
          header={{ title: 'Edit', onBack: back }}
          onClose={close}
        >
          <Text>Body</Text>
        </Dialog>,
      ),
    );
    expect(tree.UNSAFE_queryByType(Host)).toBeNull();
    act(() => tree.UNSAFE_getByType(Modal).props.onRequestClose());
    expect(back).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });
});
