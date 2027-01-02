import React from 'react';
import {
  BackHandler,
  Keyboard,
  Platform,
  Text,
  type View,
  type KeyboardEvent as NativeKeyboardEvent,
} from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SuggestionList } from '../chat-composer/SuggestionList';
import { hasBackOwner } from '../overlay/back-ownership';
import { SuggestionPanel } from '../chat-composer/SuggestionPanel';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { hostNodes, resolvedStyle } from './support/rendered-style';
jest.mock('../portal', () => ({
  Portal: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  Keyboard: { ...jest.requireActual('react-native').Keyboard, metrics: () => undefined },
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
}));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('../../__mocks__/react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 24, bottom: 12, left: 0, right: 0 }),
}));
const wrapper = ({ children }: React.PropsWithChildren) => (
  <BloomThemeProvider fonts={false}>{children}</BloomThemeProvider>
);
it('uses the same placement resolver without a modal or keyboard-blurring backdrop, bounded above the keyboard', () => {
  const listeners = new Map<string, (event: NativeKeyboardEvent) => unknown>();
  const listener = jest.spyOn(Keyboard, 'addListener').mockImplementation((name, callback) => {
    listeners.set(name, callback);
    return { remove: jest.fn() };
  });
  const close = jest.fn();
  const anchor = {
    contextRef: React.createRef<React.ComponentRef<typeof View>>(),
    getRect: () => ({ top: 400, bottom: 420, left: 20, right: 20 }),
  };
  const tree = render(
    <SuggestionPanel
      anchor={anchor}
      open
      onOpenChange={close}
      listboxId="options"
      label="Commands"
      maxHeight={320}
      scrollRef={React.createRef()}
      style={undefined}
      testID="panel"
    >
      <Text>Heading</Text>
    </SuggestionPanel>,
    { wrapper },
  );
  const keyboardEvent: NativeKeyboardEvent = {
    duration: 0,
    easing: 'keyboard',
    endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 344 },
  };
  act(() => listeners.get('keyboardDidShow')?.(keyboardEvent));
  fireEvent(tree.getByTestId('panel'), 'layout', {
    nativeEvent: { layout: { width: 300, height: 180, x: 0, y: 0 } },
  });
  const nodes = hostNodes(tree.toJSON());
  const panel = nodes.find((node) => node.props.testID === 'panel')!;
  expect(resolvedStyle(panel.props.style).top).toBe(216);
  expect(resolvedStyle(panel.props.style).maxHeight).toBe(320);
  expect(nodes.filter((node) => node.props.keyboardShouldPersistTaps === 'always')).toHaveLength(1);
  expect(nodes.some((node) => node.props.accessibilityViewIsModal === true)).toBe(false);
  act(() => listeners.get('keyboardDidHide')?.(keyboardEvent));
  expect(close).toHaveBeenCalledWith(false);
  listener.mockRestore();
});

it('releases Android Back after dismissing an anchored list without a change handler', () => {
  const previous = Platform.OS;
  Platform.OS = 'android';
  const remove = jest.fn();
  const back = jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({ remove });
  const keyboard = jest.spyOn(Keyboard, 'addListener').mockReturnValue({ remove: jest.fn() });
  const choose = jest.fn();
  const list = (open: boolean, onOpenChange?: (next: boolean) => void) => (
    <SuggestionList
      kind="command"
      suggestions={[{ id: 'heading', label: 'Heading' }]}
      anchor={{
        contextRef: { current: null },
        getRect: () => ({ top: 180, bottom: 200, left: 10, right: 10 }),
      }}
      open={open}
      onOpenChange={onOpenChange}
      onSelectSuggestion={choose}
      testID="panel"
    />
  );
  const pressBack = () =>
    act(() => {
      const calls = back.mock.calls;
      const handler = calls[calls.length - 1]?.[1];
      expect(handler?.({ type: 'hardwareBackPress', timeStamp: Date.now() })).toBe(true);
    });
  try {
    const tree = render(list(true), { wrapper });
    expect(tree.getByTestId('panel')).toBeTruthy();
    expect(hasBackOwner()).toBe(true);
    pressBack();
    expect(tree.queryByTestId('panel')).toBeNull();
    expect(hasBackOwner()).toBe(false);
    expect(remove).toHaveBeenCalledTimes(1);
    tree.rerender(list(true));
    expect(tree.queryByTestId('panel')).toBeNull();
    tree.rerender(list(false));
    tree.rerender(list(true));
    expect(tree.getByTestId('panel')).toBeTruthy();
    const close = jest.fn();
    tree.rerender(list(true, close));
    pressBack();
    expect(close.mock.calls).toEqual([[false]]);
    expect(tree.getByTestId('panel')).toBeTruthy();
    tree.rerender(list(false, close));
    expect(hasBackOwner()).toBe(false);
    expect(choose).not.toHaveBeenCalled();
  } finally {
    back.mockRestore();
    keyboard.mockRestore();
    Platform.OS = previous;
  }
});
