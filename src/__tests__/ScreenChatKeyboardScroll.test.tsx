import { act, render } from '@testing-library/react-native';
import React, { createRef, type ComponentRef, type PropsWithChildren } from 'react';
import { View, type ScrollView } from 'react-native';
import { makeMutable } from 'react-native-reanimated';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { ScreenContext, type ScreenContextValue } from '../screen/context';
import { createScreenScrollView } from '../screen/ScreenScrollViewBase';
import type { ScreenKeyboardComponents } from '../screen/keyboard-components';
import { resolvedStyle } from './support/rendered-style';

const Chat = React.forwardRef<ComponentRef<typeof ScrollView>, PropsWithChildren>(
  ({ children, ...props }, ref) => React.createElement('KeyboardChat', { ...props, ref }, children),
);
const keyboard: ScreenKeyboardComponents = {
  KeyboardAwareScrollView: Chat,
  KeyboardChatScrollView: Chat,
  KeyboardStickyView: View,
};
const ChatScroll = createScreenScrollView(
  () => null,
  () => keyboard,
);

it('follows only the end, reserves the closed safe edge once and preserves the underlying native ref', () => {
  const ref = createRef<ComponentRef<typeof ScrollView>>();
  const handle = { scrollTo: jest.fn(), scrollToEnd: jest.fn() };
  const onScroll = jest.fn();
  const initial = {
    active: true,
    scrollY: makeMutable(0),
    collapseProgress: makeMutable(0),
    collapseTarget: makeMutable(0),
    activeScrollerId: makeMutable<string | null>(null),
    topInset: 44,
    bottomInset: 80,
    keyboardChat: true,
    keyboardChatOffset: 24,
  } satisfies ScreenContextValue;
  const scene = (active: boolean) => (
    <BloomThemeProvider fonts={false}>
      <ScreenContext.Provider value={{ ...initial, active }}>
        <ChatScroll ref={ref} contentContainerStyle={{ paddingBottom: 5 }} onScroll={onScroll} />
      </ScreenContext.Provider>
    </BloomThemeProvider>
  );
  const tree = render(scene(true), {
    createNodeMock: (element) => (element.type === 'KeyboardChat' ? handle : null),
  });
  const host = tree.UNSAFE_getByType(Chat);
  expect(host.props).toMatchObject({
    keyboardLiftBehavior: 'whenAtEnd',
    offset: 24,
    freeze: false,
  });
  expect(host.props).not.toHaveProperty('extraKeyboardSpace');
  expect(resolvedStyle(host.props.contentContainerStyle)).toMatchObject({
    paddingTop: 44,
    paddingBottom: 85,
  });
  expect(ref.current).toBe(handle);
  act(() => ref.current?.scrollToEnd({ animated: false }));
  expect(handle.scrollToEnd).toHaveBeenCalledWith({ animated: false });
  expect(host.props.onScroll).toBeDefined();
  tree.rerender(scene(false));
  expect(host.props.freeze).toBe(true);
  expect(handle.scrollTo).not.toHaveBeenCalled();
});
