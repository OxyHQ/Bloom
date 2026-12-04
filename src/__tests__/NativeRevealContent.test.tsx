import { useEffect } from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { NativeRevealContent } from '../app-shell/NativeRevealContent.native';

it('prepares closed content only while idle, disconnects its effects, and releases it in background', async () => {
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
