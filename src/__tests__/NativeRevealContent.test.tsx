import { useContext, useEffect } from 'react';
import { AppState, Platform, Text, type AppStateStatus } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { NativeRevealContent } from '../app-shell/NativeRevealContent.native';
import { ScreenHostContext } from '../screen/context';

let mockPressure: (() => void) | undefined;
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  NativeModules: { BloomMemoryPressureV1: {} },
  NativeEventEmitter: class {
    addListener(name: string, listener: () => void) {
      if (name !== 'bloomMemoryPressure') throw Error(name);
      mockPressure = listener;
      return {
        remove: () => {
          mockPressure = undefined;
        },
      };
    }
  },
}));

it('prepares closed content only while idle, disconnects its effects, and releases it in background', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const originalState = AppState.currentState;
  const previousIdle = Object.getOwnPropertyDescriptor(globalThis, 'requestIdleCallback');
  const previousCancel = Object.getOwnPropertyDescriptor(globalThis, 'cancelIdleCallback');
  let idle: (() => void) | undefined;
  let change: ((state: AppStateStatus) => void) | undefined;
  let lowMemory: (() => void) | undefined;
  const remove = jest.fn();
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((event, listener) => {
    if (event === 'change') change = listener as (state: AppStateStatus) => void;
    if (event === 'memoryWarning') lowMemory = listener as () => void;
    return { remove };
  });
  Object.defineProperty(globalThis, 'requestIdleCallback', {
    configurable: true,
    value: (callback: () => void) => {
      idle = callback;
      return 1;
    },
  });
  Object.defineProperty(globalThis, 'cancelIdleCallback', {
    configurable: true,
    value: () => {
      idle = undefined;
    },
  });

  const mount = jest.fn();
  const release = jest.fn();
  const renderRow = jest.fn();
  function Row() {
    renderRow();
    useEffect(() => {
      mount();
      return release;
    }, []);
    return <Text>Conversation</Text>;
  }
  const content = (visible: boolean) => (
    <NativeRevealContent visible={visible}>
      <Row />
    </NativeRevealContent>
  );
  try {
    const screen = render(content(false));
    expect(renderRow).not.toHaveBeenCalled();
    await act(async () => idle?.());
    expect(renderRow).toHaveBeenCalled();
    expect(mount).not.toHaveBeenCalled();
    screen.rerender(content(true));
    expect(mount).toHaveBeenCalledTimes(1);
    screen.rerender(content(false));
    expect(release).toHaveBeenCalledTimes(1);
    await act(async () => lowMemory?.());
    expect(screen.queryByText('Conversation', { includeHiddenElements: true })).toBeNull();
    await act(async () => change?.('active'));
    await act(async () => change?.('background'));
    expect(idle).toBeUndefined();
    screen.unmount();
    expect(remove).toHaveBeenCalledTimes(2);
  } finally {
    AppState.currentState = originalState;
    jest.restoreAllMocks();
    if (previousIdle) Object.defineProperty(globalThis, 'requestIdleCallback', previousIdle);
    else Reflect.deleteProperty(globalThis, 'requestIdleCallback');
    if (previousCancel) Object.defineProperty(globalThis, 'cancelIdleCallback', previousCancel);
    else Reflect.deleteProperty(globalThis, 'cancelIdleCallback');
  }
});

it('keeps Android history rows laid out after use, pauses activity, and releases them on pressure or background', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const originalState = AppState.currentState;
  AppState.currentState = 'active';
  let change: ((state: AppStateStatus) => void) | undefined;
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((event, listener) => {
    if (event === 'change') change = listener as (state: AppStateStatus) => void;
    return { remove };
  });
  const subscribe = jest.fn();
  const release = jest.fn();
  function Row() {
    const { active } = useContext(ScreenHostContext);
    useEffect(() => {
      subscribe();
      return release;
    }, []);
    return <Text>{active ? 'Reading' : 'Paused'}</Text>;
  }
  const drawer = (visible: boolean) => (
    <NativeRevealContent visible={visible}>
      <Row />
    </NativeRevealContent>
  );
  try {
    const screen = render(drawer(false));
    expect(subscribe).not.toHaveBeenCalled();
    for (let i = 0; i < 4; i++) {
      screen.rerender(drawer(true));
      expect(screen.getByText('Reading')).toBeTruthy();
      screen.rerender(drawer(false));
      expect(screen.getByText('Paused')).toBeTruthy();
    }
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();

    act(() => mockPressure?.());
    expect(screen.queryByText('Paused', { includeHiddenElements: true })).toBeNull();
    expect(release).toHaveBeenCalledTimes(1);
    screen.rerender(drawer(true));
    expect(subscribe).toHaveBeenCalledTimes(2);
    act(() => mockPressure?.());
    expect(screen.getByText('Reading')).toBeTruthy();
    screen.rerender(drawer(false));
    expect(release).toHaveBeenCalledTimes(2);
    screen.rerender(drawer(true));
    act(() => change?.('background'));
    expect(screen.queryByText('Reading', { includeHiddenElements: true })).toBeNull();
    expect(release).toHaveBeenCalledTimes(3);
    act(() => change?.('active'));
    expect(screen.getByText('Reading')).toBeTruthy();
    expect(subscribe).toHaveBeenCalledTimes(4);
    screen.unmount();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(mockPressure).toBeUndefined();
  } finally {
    AppState.currentState = originalState;
    jest.restoreAllMocks();
  }
});
