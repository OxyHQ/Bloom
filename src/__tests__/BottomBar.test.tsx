import React from 'react';
import { View, Text, Keyboard } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { BottomBarBase } from '../bottom-bar/BottomBarBase';
import type { TabBarProps, TabBarButtonProps } from '../tab-bar/types';
import * as SafeArea from 'react-native-safe-area-context';
import { BottomBarBackdropProvider, BottomBarSlotContext } from '../layout/bottom-bar-slot';
import { useClaimBottomEdge } from '../layout/bottom-edge';
jest.mock('../layout/bottom-edge', () => ({
  ...jest.requireActual('../layout/bottom-edge'),
  useClaimBottomEdge: jest.fn(),
}));
import { resolvedStyle } from './support/rendered-style';
import { useSearchPresentation } from '../search/use-search-presentation';
import { SEARCH_EXPAND } from '../search/context';
import { motionDurationMs } from '../motion/spec';
const Navigation = jest.fn((props: TabBarProps) => (
  <View testID="navigation">{props.children}</View>
));
const Item = ({ item }: TabBarButtonProps) => <Text>{item.label}</Text>;
const Blur = () => <View testID="blur" />;
const items = [
  { name: 'home', label: 'Home', icon: null },
  { name: 'search', label: 'Search', icon: null },
];
it('shares one progress signal and reports semantic destinations', () => {
  const onValueChange = jest.fn();
  const progress = { value: 0.6 } as NonNullable<TabBarProps['minimizeProgress']>;
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="search"
      onValueChange={onValueChange}
      minimizeProgress={progress}
      action={<Text>Compose</Text>}
      testID="bar"
    />,
  );
  const props = Navigation.mock.calls[Navigation.mock.calls.length - 1]![0];
  expect(props.minimizeProgress).toBe(progress);
  expect(props.activeIndex).toBe(1);
  props.onIndexChange?.(0);
  expect(onValueChange).toHaveBeenCalledWith('home');
  expect(
    view.getByTestId('navigation').findAll((node) => node.props.children === 'Compose'),
  ).toHaveLength(0);
  expect(view.getByText('Compose', { includeHiddenElements: true })).toBeTruthy();
  expect(resolvedStyle(view.getByTestId('bar').props.style).height).toBeGreaterThanOrEqual(58);
});
it('always uses shared surface material without a default screen blur band', () => {
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="home"
      onValueChange={() => {}}
    />,
  );
  expect(Navigation.mock.calls[Navigation.mock.calls.length - 1]![0]).not.toHaveProperty(
    'material',
  );
  expect(view.queryByTestId('blur')).toBeNull();
});
it('enables the optional screen blur independently of the capsule', () => {
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="home"
      onValueChange={() => {}}
      blur
    />,
  );
  expect(Navigation.mock.calls[Navigation.mock.calls.length - 1]![0]).not.toHaveProperty(
    'material',
  );
  expect(view.getByTestId('blur')).toBeTruthy();
});
it('omits the blur by default and hides on the native keyboard', () => {
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="home"
      onValueChange={() => {}}
      testID="bar"
    />,
  );
  expect(view.queryByTestId('blur')).toBeNull();
  const calls = (Keyboard.addListener as jest.Mock).mock.calls;
  const show = [...calls].reverse().find((call: unknown[]) => call[0] === 'keyboardDidShow')?.[1];
  act(() => show({ endCoordinates: { screenX: 0, screenY: 500, width: 400, height: 300 } }));
  expect(view.queryByTestId('bar')).toBeNull();
});
it('hides a minimized accessory from hit testing and accessibility and releases its gap', () => {
  const progress = { value: 1 } as NonNullable<TabBarProps['minimizeProgress']>;
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="home"
      onValueChange={() => {}}
      minimizeProgress={progress}
      action={<Text>Compose</Text>}
      testID="bar"
    />,
  );
  const action = view.getByTestId('bar-action', { includeHiddenElements: true });
  expect(action.props.pointerEvents).toBe('none');
  expect(action.props.importantForAccessibility).toBe('no-hide-descendants');
  expect(action.props['aria-hidden']).toBe(true);
  expect(resolvedStyle(action.props.style).opacity).toBe(0);
  expect(resolvedStyle(action.props.style).marginInlineStart).toBe(0);
});
it('takes a hidden bar off its edge and out of hit testing and accessibility', () => {
  const hideProgress = { value: 1 } as NonNullable<TabBarProps['minimizeProgress']>;
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="home"
      onValueChange={() => {}}
      hideProgress={hideProgress}
      testID="bar"
    />,
  );
  const bar = view.getByTestId('bar', { includeHiddenElements: true });
  const style = resolvedStyle(bar.props.style);
  expect(bar.props.pointerEvents).toBe('none');
  expect(bar.props.importantForAccessibility).toBe('no-hide-descendants');
  expect(style.opacity).toBe(0);
  expect(style.transform).toEqual([{ translateY: style.height }]);
});
it.each(['standalone', 'visible'] as const)(
  'keeps a %s action available while minimized',
  (mode) => {
    const progress = { value: 1 } as NonNullable<TabBarProps['minimizeProgress']>;
    const view = render(
      <BottomBarBase
        Navigation={Navigation}
        Item={Item}
        Blur={Blur}
        items={mode === 'standalone' ? [] : items}
        actionBehavior={mode === 'visible' ? 'visible' : 'hide'}
        value="home"
        onValueChange={() => {}}
        minimizeProgress={progress}
        action={<Text>Compose</Text>}
        testID="bar"
      />,
    );
    const action = view.getByTestId('bar-action');
    expect(action.props.pointerEvents).toBe('auto');
    expect(resolvedStyle(action.props.style).opacity).toBe(1);
  },
);

it('lifts the action when measured width cannot fit comfortable targets and reserves its measured height', () => {
  const destinations = [
    ...items,
    { name: 'saved', label: 'Saved', icon: null },
    { name: 'profile', label: 'Profile', icon: null },
  ];
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={destinations}
      value="home"
      onValueChange={() => {}}
      action={<Text>Compose</Text>}
      testID="bar"
    />,
  );
  const heightBefore = Number(resolvedStyle(view.getByTestId('bar').props.style).height);
  act(() =>
    view
      .getByTestId('bar-row')
      .props.onLayout({ nativeEvent: { layout: { width: 280, height: 58 } } }),
  );
  const actionBefore = view.getByTestId('bar-action');
  expect(resolvedStyle(actionBefore.props.style)).toMatchObject({
    position: 'absolute',
    bottom: '100%',
    insetInlineEnd: 12,
    marginBottom: 10,
    marginInlineStart: 0,
  });
  act(() =>
    view
      .getByTestId('bar-action-content')
      .props.onLayout({ nativeEvent: { layout: { width: 50, height: 64 } } }),
  );
  expect(Number(resolvedStyle(view.getByTestId('bar').props.style).height)).toBe(
    heightBefore + 64 + 10,
  );
  act(() =>
    view
      .getByTestId('bar-row')
      .props.onLayout({ nativeEvent: { layout: { width: 500, height: 58 } } }),
  );
  expect(view.getByTestId('bar-action')).toBe(actionBefore);
  expect(resolvedStyle(actionBefore.props.style).position).toBeUndefined();
});
it.each(['above', 'beside'] as const)(
  'honors explicit action placement %s independently of available width',
  (actionPlacement) => {
    const view = render(
      <BottomBarBase
        Navigation={Navigation}
        Item={Item}
        Blur={Blur}
        items={items}
        value="home"
        onValueChange={() => {}}
        actionPlacement={actionPlacement}
        action={<Text>Compose</Text>}
        testID="bar"
      />,
    );
    act(() =>
      view
        .getByTestId('bar-row')
        .props.onLayout({ nativeEvent: { layout: { width: 100, height: 58 } } }),
    );
    expect(resolvedStyle(view.getByTestId('bar-action').props.style).position).toBe(
      actionPlacement === 'above' ? 'absolute' : undefined,
    );
  },
);

it('forwards continuous pager selection and semantic long presses after item changes', () => {
  const activeProgress = { value: 0.4 } as NonNullable<TabBarProps['activeProgress']>;
  const onValueLongPress = jest.fn();
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="home"
      onValueChange={() => {}}
      activeProgress={activeProgress}
      onValueLongPress={onValueLongPress}
    />,
  );
  let props = Navigation.mock.calls[Navigation.mock.calls.length - 1]![0];
  expect(props.activeProgress).toBe(activeProgress);
  props.onIndexLongPress?.(1);
  expect(onValueLongPress).toHaveBeenLastCalledWith('search');
  view.rerender(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={[...items].reverse()}
      value="home"
      onValueChange={() => {}}
      activeProgress={activeProgress}
      onValueLongPress={onValueLongPress}
    />,
  );
  props = Navigation.mock.calls[Navigation.mock.calls.length - 1]![0];
  props.onIndexLongPress?.(1);
  expect(onValueLongPress).toHaveBeenLastCalledWith('home');
});
it('forwards a press-in by destination, and arms none without a handler', () => {
  const onValuePressIn = jest.fn();
  const base = { Navigation, Item, Blur, items, value: 'home', onValueChange: () => {} };
  const view = render(<BottomBarBase {...base} />);
  expect(
    Navigation.mock.calls[Navigation.mock.calls.length - 1]![0].onIndexPressIn,
  ).toBeUndefined();
  view.rerender(<BottomBarBase {...base} onValuePressIn={onValuePressIn} />);
  Navigation.mock.calls[Navigation.mock.calls.length - 1]![0].onIndexPressIn?.(1);
  expect(onValuePressIn).toHaveBeenLastCalledWith('search');
});
it.each([0, 34])('applies inset %s once and lets a shell own the sole measured claim', (inset) => {
  const safeArea = jest
    .spyOn(SafeArea, 'useSafeAreaInsets')
    .mockReturnValue({ top: 0, left: 0, right: 0, bottom: inset });
  const props = {
    Navigation,
    Item,
    Blur,
    items,
    value: 'home',
    onValueChange: () => {},
    testID: 'bar',
  };
  const view = render(
    <BottomBarSlotContext.Provider value={undefined}>
      <BottomBarBase {...props} />
    </BottomBarSlotContext.Provider>,
  );
  const standaloneHeight = Number(resolvedStyle(view.getByTestId('bar').props.style).height);
  expect(useClaimBottomEdge).toHaveBeenLastCalledWith(standaloneHeight);
  view.rerender(
    <BottomBarSlotContext.Provider value={inset}>
      <BottomBarBase {...props} />
    </BottomBarSlotContext.Provider>,
  );
  expect(Number(resolvedStyle(view.getByTestId('bar').props.style).height) + inset).toBe(
    standaloneHeight,
  );
  expect(useClaimBottomEdge).toHaveBeenLastCalledWith(0);
  safeArea.mockRestore();
});

it('docks the same editable action through keyboard, resize and navigation suppression', () => {
  const draft = <Text testID="draft">Retained editor</Text>;
  const props = {
    Navigation,
    Item,
    Blur,
    items,
    value: 'home',
    onValueChange: () => {},
    action: draft,
    actionBehavior: 'dock' as const,
    testID: 'dock',
  };
  const view = render(<BottomBarBase {...props} />);
  const editor = view.getByTestId('draft');
  expect(Navigation.mock.calls.slice(-1)[0]?.[0].minimizeBehavior).toBe('active');
  view.rerender(<BottomBarBase {...props} navigationVisibility="never" />);
  expect(view.getByTestId('draft')).toBe(editor);
  expect(
    resolvedStyle(view.getByTestId('dock-navigation', { includeHiddenElements: true }).props.style)
      .display,
  ).toBe('none');
  view.rerender(<BottomBarBase {...props} />);
  const show = [...(Keyboard.addListener as jest.Mock).mock.calls]
    .reverse()
    .find((call) => call[0] === 'keyboardDidShow')?.[1];
  act(() => show({ endCoordinates: { screenX: 0, screenY: 500, width: 400, height: 300 } }));
  expect(view.getByTestId('draft')).toBe(editor);
  expect(view.getByTestId('dock')).toBeTruthy();
  expect(
    resolvedStyle(view.getByTestId('dock-navigation', { includeHiddenElements: true }).props.style)
      .display,
  ).toBe('none');
  expect(view.getByTestId('dock-action-content').props.onLayout).toBeUndefined();
  expect(resolvedStyle(view.getByTestId('dock').props.style).height).toBeUndefined();
});

it('keeps dock navigation expanded when no destination is selected', () => {
  render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="unmatched"
      onValueChange={() => {}}
      action={<Text>Editor</Text>}
      actionBehavior="dock"
      minimizeProgress={{ value: 1 } as NonNullable<TabBarProps['minimizeProgress']>}
    />,
  );
  const navigation = Navigation.mock.calls.slice(-1)[0]?.[0];
  expect(navigation?.activeIndex).toBe(-1);
  expect(navigation?.minimizeProgress?.value).toBe(0);
});

it('gives an expanded editor the whole action lane without replacing its input', () => {
  const props = {
    Navigation,
    Item,
    Blur,
    items,
    value: 'home',
    onValueChange: jest.fn(),
    action: <Text testID="editor">Search</Text>,
    actionBehavior: 'visible' as const,
    testID: 'editor-bar',
  };
  const view = render(<BottomBarBase {...props} actionPlacement="beside" />);
  const editor = view.getByTestId('editor');
  act(() =>
    view.getByTestId('editor-bar-action-content').props.onLayout({
      nativeEvent: { layout: { x: 0, y: 0, width: 44, height: 44 } },
    }),
  );
  expect(resolvedStyle(view.getByTestId('editor-bar-action-content').props.style).width).toBe(44);
  view.rerender(<BottomBarBase {...props} actionPlacement="above" actionSizing="fill" />);
  const actionStyle = resolvedStyle(view.getByTestId('editor-bar-action').props.style);
  expect(actionStyle.width).toBe('auto');
  expect(actionStyle.insetInlineStart).toBe(12);
  expect(actionStyle.insetInlineEnd).toBe(12);
  expect(
    resolvedStyle(view.getByTestId('editor-bar-action-content').props.style).width,
  ).toBeUndefined();
  expect(view.getByTestId('editor')).toBe(editor);
  act(() =>
    view.getByTestId('editor-bar-action-content').props.onLayout({
      nativeEvent: { layout: { x: 0, y: 0, width: 366, height: 44 } },
    }),
  );
  view.rerender(<BottomBarBase {...props} actionPlacement="beside" />);
  expect(resolvedStyle(view.getByTestId('editor-bar-action-content').props.style).width).toBe(44);
  expect(view.getByTestId('editor')).toBe(editor);
});

it.each(['fill', 'adaptive'] as const)(
  'retains a %s editor with the default behavior when its Screen follows the keyboard',
  (actionSizing) => {
    const view = render(
      <BottomBarBase
        Navigation={Navigation}
        Item={Item}
        Blur={Blur}
        items={items}
        value="home"
        onValueChange={jest.fn()}
        action={<Text>Search editor</Text>}
        actionSizing={actionSizing}
        testID="visible-editor-bar"
      />,
    );
    const calls = (Keyboard.addListener as jest.Mock).mock.calls;
    const show = [...calls].reverse().find((call: unknown[]) => call[0] === 'keyboardDidShow')?.[1];
    act(() => show({ endCoordinates: { screenX: 0, screenY: 500, width: 400, height: 300 } }));
    expect(view.getByTestId('visible-editor-bar')).toBeTruthy();
    expect(view.getByText('Search editor')).toBeTruthy();
  },
);

function AdaptiveSearchProbe() {
  const input = React.useRef(null);
  const display = useSearchPresentation({ presentation: 'collapsible' }, input);
  return (
    <View testID="adaptive-search-probe">
      <Text onPress={display.show}>Open search</Text>
      <Text onPress={display.close}>Close search</Text>
    </View>
  );
}

it('adaptive actions retain the borrowed lane until Search finishes closing', () => {
  const priorFrame = global.requestAnimationFrame;
  const priorCancel = global.cancelAnimationFrame;
  jest.useFakeTimers();
  global.requestAnimationFrame = jest.fn((cb) => setTimeout(() => cb(0), 0) as unknown as number);
  global.cancelAnimationFrame = jest.fn((id) => clearTimeout(id));
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="home"
      onValueChange={jest.fn()}
      actionSizing="adaptive"
      actionBehavior="visible"
      action={<AdaptiveSearchProbe />}
      testID="adaptive-bar"
    />,
  );
  const input = view.getByTestId('adaptive-search-probe');
  act(() => view.getByText('Open search').props.onPress());
  expect(resolvedStyle(view.getByTestId('adaptive-bar-action').props.style).position).toBe(
    'absolute',
  );
  act(() => view.getByText('Close search').props.onPress());
  expect(resolvedStyle(view.getByTestId('adaptive-bar-action').props.style).position).toBe(
    'absolute',
  );
  act(() => jest.advanceTimersByTime(motionDurationMs(SEARCH_EXPAND) - 1));
  expect(resolvedStyle(view.getByTestId('adaptive-bar-action').props.style).position).toBe(
    'absolute',
  );
  act(() => jest.advanceTimersByTime(1));
  expect(resolvedStyle(view.getByTestId('adaptive-bar-action').props.style).position).not.toBe(
    'absolute',
  );
  expect(view.getByTestId('adaptive-search-probe')).toBe(input);
  view.unmount();
  jest.useRealTimers();
  global.requestAnimationFrame = priorFrame;
  global.cancelAnimationFrame = priorCancel;
});

it('preserves keyboard dismissal for an intrinsic visible action', () => {
  const view = render(
    <BottomBarBase
      Navigation={Navigation}
      Item={Item}
      Blur={Blur}
      items={items}
      value="home"
      onValueChange={jest.fn()}
      action={<Text>Create</Text>}
      actionBehavior="visible"
      testID="intrinsic-action-bar"
    />,
  );
  const calls = (Keyboard.addListener as jest.Mock).mock.calls;
  const show = [...calls].reverse().find((call: unknown[]) => call[0] === 'keyboardDidShow')?.[1];
  act(() => show({ endCoordinates: { screenX: 0, screenY: 500, width: 400, height: 300 } }));
  expect(view.queryByTestId('intrinsic-action-bar')).toBeNull();
});

it('lays one decorative backdrop behind native tabs through the inset supplied by the shell', () => {
  const props = {
    Navigation,
    Item,
    Blur,
    items,
    value: 'home',
    onValueChange: jest.fn(),
    testID: 'bar',
  };
  const background = <View testID="gradient" />;
  function bar(
    inset?: number,
    content: React.ReactNode = background,
    appearance: 'bare' | 'glass' = 'glass',
  ) {
    return (
      <BottomBarBackdropProvider value={content}>
        <BottomBarSlotContext.Provider value={inset}>
          <BottomBarBase {...props} appearance={appearance} />
        </BottomBarSlotContext.Provider>
      </BottomBarBackdropProvider>
    );
  }
  const tree = render(bar(34, null));
  expect(tree.queryByTestId('bar-backdrop', { includeHiddenElements: true })).toBeNull();
  tree.rerender(bar(34));
  const backdrop = tree.getByTestId('bar-backdrop', { includeHiddenElements: true });
  expect(resolvedStyle(backdrop.props.style)).toMatchObject({
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: -34,
  });
  expect(backdrop.props.pointerEvents).toBe('none');
  expect(backdrop.props.accessibilityElementsHidden).toBe(true);
  expect(tree.queryAllByTestId('gradient', { includeHiddenElements: true })).toHaveLength(1);
  expect(tree.queryByTestId('blur')).toBeNull();
  expect(tree.getByText('Home')).toBeTruthy();
  tree.rerender(bar(34, background, 'bare'));
  expect(
    resolvedStyle(tree.getByTestId('bar-backdrop', { includeHiddenElements: true }).props.style)
      .top,
  ).toBeLessThan(0);
  tree.rerender(bar());
  expect(
    resolvedStyle(tree.getByTestId('bar-backdrop', { includeHiddenElements: true }).props.style)
      .bottom,
  ).toBe(0);
});
