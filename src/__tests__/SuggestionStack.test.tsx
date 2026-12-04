import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Screen } from '../screen/Screen';
import { ScreenScrollView } from '../screen/ScreenScrollView';
import { stackMotion, unfoldAt } from '../suggestion-stack/motion';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { SuggestionStack, type SuggestionStackItem } from '../suggestion-stack';

// Drive the scroll worklet from a native scroll event in Jest. The shared Reanimated
// mock reevaluates its reactions on a React render instead of a UI frame.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../__mocks__/react-native-reanimated'),
  useAnimatedScrollHandler:
    (handler: (event: { contentOffset: { y: number } }) => void) =>
    (event: { nativeEvent: { contentOffset: { y: number } } }) =>
      handler(event.nativeEvent),
}));

const suggestions: SuggestionStackItem[] = ['one', 'two', 'three'].map((id) => ({
  id,
  title: `Title ${id}`,
  body: `A full description of ${id}`,
  icon: '✎',
  actionLabel: `Choose ${id}`,
}));

function mount(items: SuggestionStackItem[], topInset?: number) {
  const onSelect = jest.fn();
  const result = render(
    <BloomThemeProvider mode="light">
      <SuggestionStack
        greeting="Welcome"
        subtitle="Where to begin?"
        items={items}
        topInset={topInset}
        onSelect={onSelect}
        testID="deck"
      />
    </BloomThemeProvider>,
  );
  return { ...result, onSelect };
}

describe('SuggestionStack', () => {
  it('offers one cover before expanding and reserves the first tap while the keyboard is open', () => {
    const ui = mount(suggestions);
    expect(ui.getAllByRole('button')).toHaveLength(1);
    const cover = ui.getByRole('button', { name: 'Title one. A full description of one' });
    expect(cover.props.accessibilityState.expanded).toBe(false);
    expect(ui.getByTestId('deck').props.keyboardShouldPersistTaps).toBe('handled');
    expect(ui.queryByRole('button', { name: 'Choose two' })).toBeNull();
    expect(
      ui.getByText('A full description of two', { includeHiddenElements: true }).props
        .numberOfLines,
    ).toBeUndefined();
    fireEvent.press(cover);
    expect(ui.onSelect).not.toHaveBeenCalled();
  });
  it('opens on scrolling, exposes every action once, and restores the cover on scrolling back', () => {
    const ui = mount(suggestions);
    const scroll = ui.getByTestId('deck');
    const frame = (y: number, height: number) => {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });
      fireEvent(scroll, 'layout', { nativeEvent: { layout: { height, width: 390, x: 0, y: 0 } } });
    };
    frame(500, 844);
    expect(ui.queryByLabelText('Title one. A full description of one')).toBeNull();
    for (const item of suggestions) fireEvent.press(ui.getByLabelText(item.actionLabel));
    expect(ui.onSelect.mock.calls).toEqual([['one'], ['two'], ['three']]);
    frame(0, 843);
    expect(ui.queryByLabelText('Choose three')).toBeNull();
    expect(ui.getByRole('button', { name: 'Title one. A full description of one' })).toBeTruthy();
  });

  it('ends the first physical gesture below the overlay, releases following gestures, and rearms on return', () => {
    const ui = mount(suggestions, 112);
    const scroll = ui.getByTestId('deck');
    const layout = (height: number) =>
      fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } });
    const scrollTo = (y: number) =>
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });
    const scrollLimit = () => StyleSheet.flatten(scroll.props.contentContainerStyle)?.height;
    layout(844);
    const limit = scrollLimit();
    const stop = limit - 844;
    const coverTop = Math.round(844 * 0.39) + 70 + 16;
    expect(coverTop + stackMotion(844, coverTop, 128).offset - stop).toBe(112 + 16);
    expect(scroll.props.snapToOffsets).toEqual([0, stop]);
    // Rounding or an interrupted native fling may stop a few points short.
    scrollTo(stop - 8);
    layout(843);
    expect(scrollLimit()).toBeDefined();
    fireEvent(scroll, 'touchStart');
    expect(scrollLimit()).toBeUndefined();
    expect(scroll.props.snapToOffsets).toBeUndefined();
    scrollTo(0);
    layout(844);
    expect(scrollLimit()).toBe(limit);
  });

  it('unfolds downward before lifting the first open card to the header', () => {
    const start = 401;
    const clear = 128;
    const { unfold, offset, stop } = stackMotion(844, start, clear);
    const y = (scroll: number) => start + offset * unfoldAt(scroll, unfold, false) - scroll;
    expect(y(0)).toBe(start);
    expect(y(unfold / 2)).toBeGreaterThan(start + 30);
    expect(y(unfold)).toBeCloseTo(start + 70);
    expect(y(unfold + 70)).toBeCloseTo(start);
    expect(y(stop)).toBeCloseTo(clear);
    expect(unfoldAt(stop + 1000, unfold, false)).toBe(1);
    expect(unfoldAt(unfold * 0.3, unfold, true)).toBe(0);
    expect(unfoldAt(unfold * 0.7, unfold, true)).toBe(1);
  });

  it('uses the native Screen viewport as the single scroller and leaves both indicators off', () => {
    const ui = render(
      <BloomThemeProvider mode="light">
        <Screen scroll="auto">
          <SuggestionStack
            greeting="Welcome"
            items={suggestions}
            onSelect={jest.fn()}
            testID="owned"
          />
        </Screen>
      </BloomThemeProvider>,
    );
    expect(ui.UNSAFE_getAllByType(ScreenScrollView)).toHaveLength(1);
    expect(ui.getByTestId('owned').props.showsVerticalScrollIndicator).toBe(false);
    expect(ui.getByTestId('owned').props.showsHorizontalScrollIndicator).toBe(false);
    expect(
      ui.root.findAll(
        (node) => typeof node.type === 'string' && node.type === 'Animated.ScrollView',
      ),
    ).toHaveLength(1);
  });

  it('offers a single suggestion directly, without announcing an expansion or a second action', () => {
    const ui = mount(suggestions.slice(1, 2));
    const cover = ui.getByRole('button', { name: 'Title two. A full description of two' });
    expect(cover.props.accessibilityState?.expanded).toBeUndefined();
    fireEvent.press(cover);
    expect(ui.onSelect.mock.calls).toEqual([['two']]);
  });
  it('keeps the greeting when there are no suggestions and does not offer a cover', () => {
    const ui = mount([]);
    expect(ui.getByText('Welcome')).toBeTruthy();
    expect(ui.getByText('Where to begin?')).toBeTruthy();
    expect(ui.queryByRole('button')).toBeNull();
    expect(ui.getByTestId('deck').props.scrollEnabled).toBe(false);
  });
});
