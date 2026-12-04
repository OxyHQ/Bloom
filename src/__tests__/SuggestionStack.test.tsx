import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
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
    expect(coverTop - stop).toBe(112 + 16);
    scrollTo(stop);
    layout(843);
    expect(scrollLimit()).toBeDefined();
    fireEvent(scroll, 'touchStart');
    expect(scrollLimit()).toBeUndefined();
    scrollTo(0);
    layout(844);
    expect(scrollLimit()).toBe(limit);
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
