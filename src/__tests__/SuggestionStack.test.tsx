import { fireEvent, render } from '@testing-library/react-native';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Screen } from '../screen/Screen';
import { ScreenScrollView } from '../screen/ScreenScrollView';
import {
  coveredTop,
  deckPhase,
  detailAt,
  restingTop,
  stackMotion,
  unfoldAt,
  wheelTarget,
} from '../suggestion-stack/motion';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { SuggestionStack, type SuggestionStackItem } from '../suggestion-stack';

// Drive the scroll worklet from a native scroll event in Jest. The shared Reanimated
// mock reevaluates its reactions on a React render instead of a UI frame.
const mockScrollTo = jest.fn();
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../__mocks__/react-native-reanimated'),
  scrollTo: (...args: unknown[]) => mockScrollTo(...args),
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

function mount(
  items: SuggestionStackItem[],
  topInset?: number,
  onReadingChange?: (value: boolean) => void,
) {
  const onSelect = jest.fn();
  const result = render(
    <BloomThemeProvider mode="light">
      <SuggestionStack
        greeting="Welcome"
        subtitle="Where to begin?"
        items={items}
        topInset={topInset}
        onSelect={onSelect}
        onReadingChange={onReadingChange}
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
      ui
        .getAllByText('A full description of two', { includeHiddenElements: true })
        .some((node) => node.props.numberOfLines == null),
    ).toBe(true);
    fireEvent.press(cover);
    expect(ui.onSelect).not.toHaveBeenCalled();
  });
  it('exposes each supplied card action once after opening, retaining its item identity', () => {
    const onSelect = jest.fn();
    const ui = render(
      <BloomThemeProvider mode="light">
        <SuggestionStack
          greeting="Fallback greeting"
          items={suggestions}
          renderHeading={() => <Text>Custom heading</Text>}
          renderSummary={(item) => <Text>{`Preview ${item.id}`}</Text>}
          renderDetail={(item, select, accessibility) => (
            <Pressable
              accessible
              testID={`detail-${item.id}`}
              accessibilityElementsHidden={accessibility?.hidden}
              accessibilityRole="button"
              accessibilityLabel={item.actionLabel}
              onPress={select}
            >
              <Text>{`Details ${item.id}`}</Text>
            </Pressable>
          )}
          onSelect={onSelect}
          testID="deck"
        />
      </BloomThemeProvider>,
    );
    expect(ui.getByText('Custom heading')).toBeTruthy();
    expect(ui.queryByText('Fallback greeting', { includeHiddenElements: true })).toBeNull();
    expect(ui.getByText('Preview one')).toBeTruthy();
    expect(ui.queryByText('Details one')).toBeNull();
    expect(
      ui.getByTestId('detail-one', { includeHiddenElements: true }).props
        .accessibilityElementsHidden,
    ).toBe(true);
    const scroll = ui.getByTestId('deck');
    fireEvent(scroll, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
    });
    fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y: 500 } } });
    fireEvent(scroll, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 843 } },
    });
    for (const item of suggestions) {
      expect(ui.getByTestId(`detail-${item.id}`).props.accessibilityElementsHidden).toBe(false);
      fireEvent.press(ui.getByRole('button', { name: item.actionLabel }));
      expect(ui.queryByText(item.body, { includeHiddenElements: true })).toBeNull();
    }
    expect(onSelect.mock.calls).toEqual(suggestions.map(({ id }) => [id]));
  });

  it('keeps decorative glyphs compact while the suggestion text uses the reading size', () => {
    const item = {
      id: 'compiler',
      title: 'Compiler update',
      body: 'Review the new compiler.',
      icon: '🟦🟨✅',
      actionLabel: 'Review',
    };
    const ui = mount([item]);
    const ornaments = ui.getAllByText(item.icon, { includeHiddenElements: true });
    for (const ornament of ornaments) {
      expect(ornament.props.allowFontScaling).toBe(false);
      expect(StyleSheet.flatten(ornament.props.style).fontSize).toBe(12);
    }
    for (const title of ui.getAllByText(item.title, { includeHiddenElements: true })) {
      expect(title.props.allowFontScaling).not.toBe(false);
    }
  });
  it('opens on scrolling, exposes every action once, and restores the cover on scrolling back', () => {
    const ui = mount(suggestions);
    const scroll = ui.getByTestId('deck');
    const frame = (y: number, height: number) => {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });
      fireEvent(scroll, 'layout', { nativeEvent: { layout: { height, width: 390, x: 0, y: 0 } } });
    };
    frame(0, 844);
    frame(500, 843);
    expect(ui.queryByLabelText('Title one. A full description of one')).toBeNull();
    for (const item of suggestions) fireEvent.press(ui.getByLabelText(item.actionLabel));
    expect(ui.onSelect.mock.calls).toEqual([['one'], ['two'], ['three']]);
    frame(0, 844);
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
    const coverTop = Math.round(844 * 0.39) + 70 + 24;
    expect(coverTop - stop).toBe(112 + 16);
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

  it('fans out neighboring cards together while the first card tracks the upward drag', () => {
    const start = 419;
    const { unfold, stop } = stackMotion(start, 128, 298, 72);
    const tops = (scroll: number) =>
      [0, 314, 678, 952].map((natural, i) => {
        const t = unfoldAt(scroll, unfold, false);
        return start - scroll + restingTop(i, 6) * (1 - t) + natural * t;
      });
    expect(tops(0)).toEqual([419, 425, 431, 431]);
    const [first = 0, second = 0, third = 0, fourth = 0] = tops(unfold / 2);
    expect(first).toBeCloseTo(start - unfold / 2);
    expect(second).toBeGreaterThan(425);
    expect(third).toBeGreaterThan(second);
    expect(fourth).toBeGreaterThan(third);
    expect(tops(stop)[0]).toBe(128);
    expect(unfoldAt(-30, unfold, false)).toBe(0);
    expect(unfoldAt(unfold * 0.3, unfold, true)).toBe(0);
    expect(unfoldAt(unfold * 0.7, unfold, true)).toBe(1);
  });

  it('notifies the header only when the first card crosses the viewport and resets on exit', () => {
    const notify = jest.fn();
    const ui = mount(suggestions, 112, notify);
    const scroll = ui.getByTestId('deck');
    fireEvent(scroll, 'layout', {
      nativeEvent: { layout: { height: 844, width: 390, x: 0, y: 0 } },
    });
    const marker = Math.round(844 * 0.39) + 70 + 24;
    for (const y of [0, marker - 32, marker, marker + 1, marker + 38, marker - 1, 0]) {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });
    }
    expect(notify.mock.calls).toEqual([[true], [false]]);
    ui.unmount();
    expect(notify.mock.calls).toEqual([[true], [false], [false]]);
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
    expect(ui.root.findAll((node) => String(node.type) === 'Animated.ScrollView')).toHaveLength(1);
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

  it('separates a bounded panel from a screen behind it and lets its single cover open to the footer', () => {
    const choose = jest.fn();
    const ui = render(
      <BloomThemeProvider mode="light">
        <Screen scroll="auto">
          <SuggestionStack
            embedded
            testID="panel"
            greeting="Hello"
            items={suggestions.slice(0, 1)}
            onSelect={choose}
            footer={<Text>Recent conversations</Text>}
          />
        </Screen>
      </BloomThemeProvider>,
    );
    expect(ui.UNSAFE_queryByType(ScreenScrollView)).toBeNull();
    expect(ui.queryByText('Recent conversations')).toBeNull();
    const scroller = ui.getByTestId('panel');
    fireEvent(scroller, 'layout', { nativeEvent: { layout: { height: 380 } } });
    fireEvent.press(ui.getByRole('button'));
    expect(choose).not.toHaveBeenCalled();
    fireEvent.scroll(scroller, { nativeEvent: { contentOffset: { y: 340 } } });
    fireEvent(scroller, 'layout', { nativeEvent: { layout: { height: 379 } } });
    expect(ui.getByText('Recent conversations')).toBeTruthy();
    const action = ui.getByLabelText('Choose one');
    expect(action.props.accessibilityRole).toBe('button');
    fireEvent.press(action);
    expect(choose.mock.calls).toEqual([['one']]);
    fireEvent.scroll(scroller, { nativeEvent: { contentOffset: { y: 0 } } });
    fireEvent(scroller, 'layout', { nativeEvent: { layout: { height: 380 } } });
    expect(ui.queryByText('Recent conversations')).toBeNull();
  });

  it('keeps a single suggestion readable when the editor has a draft, including custom actions', () => {
    const choose = jest.fn();
    const ui = render(
      <BloomThemeProvider mode="dark">
        <SuggestionStack
          embedded
          testID="panel"
          greeting="Hello"
          items={suggestions.slice(0, 1)}
          actionDisabled
          onSelect={choose}
          renderDetail={(item, select, a11y) => (
            <Pressable
              accessibilityRole="button"
              accessible
              accessibilityLabel={item.title}
              accessibilityState={{ disabled: a11y?.actionDisabled }}
              onPress={select}
            >
              <Text>{item.body}</Text>
            </Pressable>
          )}
        />
      </BloomThemeProvider>,
    );
    const scroller = ui.getByTestId('panel');
    fireEvent(scroller, 'layout', { nativeEvent: { layout: { height: 168 } } });
    fireEvent.press(ui.getByRole('button'));
    expect(choose).not.toHaveBeenCalled();
    fireEvent.scroll(scroller, { nativeEvent: { contentOffset: { y: 155 } } });
    fireEvent(scroller, 'layout', { nativeEvent: { layout: { height: 169 } } });
    const action = ui.getByRole('button', { name: 'Title one' });
    expect(action.props.accessibilityState.disabled).toBe(true);
    action.props.onPress();
    expect(choose).not.toHaveBeenCalled();
  });

  it('keeps the same line at the top while a keyboard reduces the viewport', () => {
    const ui = mount(suggestions);
    const scroller = ui.getByTestId('deck');
    const layout = (height: number) =>
      fireEvent(scroller, 'layout', { nativeEvent: { layout: { height } } });
    layout(844);
    const stop = scroller.props.snapToOffsets[1];
    fireEvent.scroll(scroller, { nativeEvent: { contentOffset: { y: stop + 72 } } });
    layout(400);
    expect(mockScrollTo).toHaveBeenLastCalledWith(
      expect.anything(),
      0,
      scroller.props.snapToOffsets[1] + 72,
      false,
    );
  });

  it('keeps the covers legible during the fan and releases scrolling at the opening stop', () => {
    expect(detailAt(0.22)).toEqual(0);
    expect(detailAt(0.35)).toBeCloseTo(0.5);
    expect(detailAt(0.48)).toEqual(1);
    expect([0, 1, 2, 3].map((i) => coveredTop(i, 0, 72, 16, 6))).toEqual([0, 66, 66, 72]);
    expect(coveredTop(1, 0.5, 72, 16, 6)).toBe(25);
    expect(coveredTop(2, 1, 72, 16, 6)).toBe(0);
    expect([0, 30, 92, 300].map((y) => deckPhase(y, 300, Math.min(1, y / 100)))).toEqual([
      0, 1, 2, 3,
    ]);
    expect(wheelTarget(0, 2, 300)).toBe(300);
    expect(wheelTarget(300, 2, 300)).toBeNull();
    expect(wheelTarget(310, -2, 300)).toBeNull();
    expect(wheelTarget(300, -2, 300)).toEqual(0);
    expect(wheelTarget(0, -2, 300)).toBeNull();
  });
});
