import { resolveSurfaceFill, resolveSurfaceTint } from '../surface/shared';
import React from 'react';
import type { ReactTestInstance } from 'react-test-renderer';
import { Platform } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import type { ThemeColors } from '../theme/types';
import { useTheme } from '../theme/use-theme';
import { SurfaceLevelProvider, useSurfaceFill, surfaceFillOn } from '../styles/surface-levels';
import { TabBar, TabBarButton } from '../tab-bar';
import { ScreenContext, type ScreenContextValue } from '../screen/context';
import { TabBarGlyph } from '../tab-bar/glyph';
import { resolveTabBarTheme } from '../tab-bar/shared';
import type { TabBarItem, TabBarTheme } from '../tab-bar/types';

/**
 * Behaviour tests for the floating tab bar.
 *
 * Three properties of the environment shape every assertion here:
 *
 *  1. The glyph has no platform fork: `glyph.tsx` is the one file Metro, web
 *     bundlers and Jest all resolve, so what renders here is what every
 *     platform renders — the item's own Bloom icon node.
 *  2. Labels render through `Animated.Text`, a plain host string under the
 *     reanimated mock, so testing-library's text queries cannot see them.
 *     `labelFor` walks the tree instead.
 *  3. The reanimated mock's shared values are plain boxes: writing
 *     `slideIndex.value` does NOT re-render, and `useAnimatedStyle` runs during
 *     render. A mapper reading a shared value that an EFFECT wrote therefore
 *     reflects the write only on the NEXT render — hence `renderSettled`. The
 *     motion itself is verified in a real browser, not here.
 */

/**
 * Stand-in for a Bloom icon element: a host node tagged with the `fill` it was
 * cloned with, so a test can read back the tint the bar injected through
 * `applyIconColor`.
 */
function BareIcon({ id, fill }: { id: string; fill?: string }) {
  return React.createElement('bloom-test-icon', { testID: id, fill });
}

const ITEMS: TabBarItem[] = [
  { name: 'home', label: 'Home', icon: <BareIcon id="home-icon" /> },
  { name: 'search', label: 'Search', icon: <BareIcon id="search-icon" /> },
  { name: 'you', label: 'You', icon: <BareIcon id="you-icon" /> },
];

/**
 * An item whose selected state is a different SHAPE, not a different tint —
 * the icon-set convention (outline vs filled) that `activeIcon` exists for.
 */
const SHAPE_ITEM: TabBarItem = {
  name: 'home',
  label: 'Home',
  icon: <BareIcon id="outline-icon" />,
  activeIcon: <BareIcon id="filled-icon" />,
};

/** Captures the live `ThemeColors` so assertions compare against real tokens. */
function ThemeProbe({ onColors }: { onColors: (colors: ThemeColors) => void }) {
  onColors(useTheme().colors);
  return null;
}

function withTheme(ui: React.ReactElement) {
  return (
    <BloomThemeProvider mode="light" colorPreset="teal">
      {ui}
    </BloomThemeProvider>
  );
}

function renderWithTheme(ui: React.ReactElement) {
  return render(withTheme(ui));
}

/**
 * Render, then re-render an equivalent tree so mappers see the shared-value
 * writes the mount effects made. See note 3 in the file header.
 *
 * Takes a FACTORY, not an element: React bails out of re-rendering a
 * referentially identical element, which would skip the second pass entirely
 * and silently leave the assertion reading first-frame values.
 */
function renderSettled(ui: () => React.ReactElement) {
  const utils = renderWithTheme(ui());
  utils.rerender(withTheme(ui()));
  return utils;
}

/** The theme the bar resolves for `mode="light" colorPreset="teal"`. */
function readTheme(overrides?: Partial<TabBarTheme>): TabBarTheme {
  let resolved: TabBarTheme | undefined;
  renderWithTheme(
    <ThemeProbe
      onColors={(colors) => {
        resolved = resolveTabBarTheme(colors, overrides);
      }}
    />,
  );
  if (!resolved) throw new Error('ThemeProbe never ran');
  return resolved;
}

// Flatten a (possibly nested / conditional) RN style prop into one object.
function flattenStyle(style: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const visit = (s: unknown): void => {
    if (Array.isArray(s)) s.forEach(visit);
    else if (s && typeof s === 'object') Object.assign(out, s);
  };
  visit(style);
  return out;
}

/**
 * The host tag a node renders as, or `null` for a composite.
 *
 * `ReactTestInstance['type']` is typed as `ElementType`, whose string arm is the
 * union of KNOWN intrinsic tags — so comparing it directly to a mock host name
 * like `'Animated.Text'` is a TS2367 "no overlap" error. Widening to `string`
 * behind this accessor is the honest fix: these really are host tags, they are
 * just ones the RN/reanimated mocks invent.
 */
function hostName(node: ReactTestInstance): string | null {
  const { type } = node;
  return typeof type === 'string' ? type : null;
}

/**
 * Every tab trigger, in bar order.
 *
 * Restricted to HOST nodes: the tree carries both the composite `Pressable` and
 * the host element it renders, and both hold the same props — counting them all
 * would double every tab.
 */
function triggers(root: ReactTestInstance): ReactTestInstance[] {
  return root.findAll((node) => hostName(node) !== null && node.props?.accessibilityRole === 'tab');
}

/** The `Animated.Text` label node of the tab whose text is `label`. */
function labelFor(root: ReactTestInstance, label: string): ReactTestInstance {
  const found = root.findAll(
    (node) => hostName(node) === 'Animated.Text' && node.props?.children === label,
  );
  const first = found[0];
  if (!first) throw new Error(`No tab label rendered with text "${label}"`);
  return first;
}

/**
 * Read `aria-selected`, not `accessibilityState.selected`. The latter reaches
 * native only: react-native-web's `createDOMProps` never consults
 * `accessibilityState`, so a bar that set only that rendered tabs announcing no
 * selection at all on web. React Native folds `aria-selected` back into
 * `accessibilityState`, making this the one spelling both platforms honour —
 * the same contract `Tabs.test.tsx` pins for the tab strip.
 */
function selectedFlags(root: ReactTestInstance): boolean[] {
  return triggers(root).map((node) => node.props['aria-selected']);
}

function Bar({
  activeIndex,
  onIndexChange,
  theme,
  focusedIndex,
}: {
  activeIndex?: number;
  onIndexChange?: (index: number) => void;
  theme?: Partial<TabBarTheme>;
  /** When set, drives the FOCUS path (`isFocused`) instead of `activeIndex`. */
  focusedIndex?: number;
}) {
  return (
    <TabBar activeIndex={activeIndex} onIndexChange={onIndexChange} theme={theme}>
      {ITEMS.map((item, index) => (
        <TabBarButton
          key={item.name}
          item={item}
          index={index}
          isFocused={focusedIndex === undefined ? undefined : focusedIndex === index}
        />
      ))}
    </TabBar>
  );
}

describe('TabBar', () => {
  it('renders every item label', () => {
    const { UNSAFE_root } = renderWithTheme(<Bar activeIndex={0} />);
    for (const item of ITEMS) expect(labelFor(UNSAFE_root, item.label)).toBeTruthy();
  });

  it("renders each item's own icon node, on both crossfade layers", () => {
    const { getAllByTestId } = renderWithTheme(<Bar activeIndex={0} />);
    // The bar renders the glyph twice per tab: an inactive layer with the
    // active layer crossfading on top.
    for (const id of ['home-icon', 'search-icon', 'you-icon']) {
      expect(getAllByTestId(id)).toHaveLength(2);
    }
  });

  it('injects the layer tint as the icon fill, from theme tokens', () => {
    const theme = readTheme();
    const { getAllByTestId } = renderWithTheme(<Bar activeIndex={0} />);
    const fills = getAllByTestId('home-icon').map((node) => node.props.fill);
    expect(fills).toEqual(expect.arrayContaining([theme.inactiveTint, theme.activeTint]));
  });

  it('marks the tab at activeIndex as selected for accessibility', () => {
    const { UNSAFE_root } = renderWithTheme(<Bar activeIndex={1} />);
    expect(selectedFlags(UNSAFE_root)).toEqual([false, true, false]);
  });

  it('moves the selection when activeIndex changes', () => {
    const { UNSAFE_root, rerender } = renderWithTheme(<Bar activeIndex={0} />);
    rerender(withTheme(<Bar activeIndex={2} />));
    expect(selectedFlags(UNSAFE_root)).toEqual([false, false, true]);
  });

  it('tints the label of the tab the highlight sits on', () => {
    const theme = readTheme();
    const { UNSAFE_root } = renderSettled(() => <Bar activeIndex={1} />);
    expect(flattenStyle(labelFor(UNSAFE_root, 'Search').props.style).color).toBe(theme.activeTint);
    expect(flattenStyle(labelFor(UNSAFE_root, 'Home').props.style).color).toBe(theme.inactiveTint);
  });

  it('calls onIndexChange with the pressed index', () => {
    const onIndexChange = jest.fn();
    const { UNSAFE_root } = renderWithTheme(<Bar activeIndex={0} onIndexChange={onIndexChange} />);
    fireEvent.press(triggers(UNSAFE_root)[2] as ReactTestInstance);
    expect(onIndexChange).toHaveBeenCalledTimes(1);
    expect(onIndexChange).toHaveBeenCalledWith(2);
  });

  it('does not report the press itself on the focus-driven path', () => {
    // With `isFocused` supplied the router trigger's own onPress navigates;
    // reporting through the bar as well would navigate twice.
    const onIndexChange = jest.fn();
    const { UNSAFE_root } = renderWithTheme(<Bar focusedIndex={0} onIndexChange={onIndexChange} />);
    fireEvent.press(triggers(UNSAFE_root)[1] as ReactTestInstance);
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  /**
   * The bar's `Tap` gesture reports every pointer tap on its own, and outside
   * iOS nothing cancels the button's press, so that press must not report the
   * same tap again. Gesture arbitration itself is not observable here (the
   * shared mock discards gestures); what IS decidable is which presses the
   * button forwards, from the event react-native-web actually delivers.
   */
  describe('presses the gesture already reported', () => {
    const click = { nativeEvent: { type: 'click' } };
    const keyup = { nativeEvent: { type: 'keyup', key: 'Enter' } };
    afterEach(() => jest.restoreAllMocks());

    it('does not select again on a web pointer click', () => {
      jest.replaceProperty(Platform, 'OS', 'web');
      const onIndexChange = jest.fn();
      const { UNSAFE_root } = renderWithTheme(
        <Bar activeIndex={0} onIndexChange={onIndexChange} />,
      );
      fireEvent.press(triggers(UNSAFE_root)[2] as ReactTestInstance, click);
      expect(onIndexChange).not.toHaveBeenCalled();
    });

    it('selects on web keyboard activation, which the gesture never sees', () => {
      jest.replaceProperty(Platform, 'OS', 'web');
      const onIndexChange = jest.fn();
      const { UNSAFE_root } = renderWithTheme(
        <Bar activeIndex={0} onIndexChange={onIndexChange} />,
      );
      fireEvent.press(triggers(UNSAFE_root)[2] as ReactTestInstance, keyup);
      expect(onIndexChange).toHaveBeenCalledTimes(1);
      expect(onIndexChange).toHaveBeenCalledWith(2);
    });

    it('does not navigate twice through a router trigger on a web pointer click', () => {
      jest.replaceProperty(Platform, 'OS', 'web');
      const onPress = jest.fn();
      const { UNSAFE_root } = renderWithTheme(
        <TabBar>
          {ITEMS.map((item, index) => (
            <TabBarButton
              key={item.name}
              item={item}
              index={index}
              isFocused={index === 0}
              onPress={onPress}
            />
          ))}
        </TabBar>,
      );
      fireEvent.press(triggers(UNSAFE_root)[1] as ReactTestInstance, click);
      expect(onPress).not.toHaveBeenCalled();
      fireEvent.press(triggers(UNSAFE_root)[1] as ReactTestInstance, keyup);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('keeps a scrollable bar’s pointer clicks, since it has no gesture to report them', () => {
      jest.replaceProperty(Platform, 'OS', 'web');
      const onIndexChange = jest.fn();
      const { UNSAFE_root } = renderWithTheme(
        <TabBar activeIndex={0} onIndexChange={onIndexChange} scrollable>
          {ITEMS.map((item, index) => (
            <TabBarButton key={item.name} item={item} index={index} />
          ))}
        </TabBar>,
      );
      fireEvent.press(triggers(UNSAFE_root)[1] as ReactTestInstance, click);
      expect(onIndexChange).toHaveBeenCalledWith(1);
    });

    it('stands down on Android, where every press may be a reported touch', () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      const onIndexChange = jest.fn();
      const { UNSAFE_root } = renderWithTheme(
        <Bar activeIndex={0} onIndexChange={onIndexChange} />,
      );
      fireEvent.press(triggers(UNSAFE_root)[2] as ReactTestInstance, {});
      expect(onIndexChange).not.toHaveBeenCalled();
    });
  });

  it('lets isFocused override the bar activeIndex', () => {
    const { UNSAFE_root } = renderWithTheme(
      <TabBar activeIndex={0}>
        {ITEMS.map((item, index) => (
          <TabBarButton key={item.name} item={item} index={index} isFocused={index === 2} />
        ))}
      </TabBar>,
    );
    // Index 0 is the bar's activeIndex, but every button carries an explicit
    // isFocused, so focus comes from the buttons alone.
    expect(selectedFlags(UNSAFE_root)).toEqual([false, false, true]);
  });

  it('drives the highlight from isFocused when the bar is uncontrolled', () => {
    const theme = readTheme();
    // The router path: `RouterTabBarProps` omits `activeIndex` on purpose, so
    // the focused BUTTON is the only writer of the highlight. This is what
    // keeps the pill correct through deep links and back gestures.
    const { UNSAFE_root } = renderSettled(() => <Bar focusedIndex={2} />);
    // The label tint follows the sliding highlight, so it reports where the
    // pill actually is.
    expect(flattenStyle(labelFor(UNSAFE_root, 'You').props.style).color).toBe(theme.activeTint);
    expect(flattenStyle(labelFor(UNSAFE_root, 'Home').props.style).color).toBe(theme.inactiveTint);
  });

  describe('activeIcon', () => {
    function ShapeBar() {
      return (
        <TabBar activeIndex={0}>
          <TabBarButton item={SHAPE_ITEM} index={0} />
        </TabBar>
      );
    }

    it('renders the item icon underneath and activeIcon on the crossfade layer', () => {
      // A tint crossfade cannot express an outline-to-filled swap: both layers
      // would draw the same path in two colors. The layers must render two
      // different NODES.
      const { getAllByTestId } = renderWithTheme(<ShapeBar />);
      expect(getAllByTestId('outline-icon')).toHaveLength(1);
      expect(getAllByTestId('filled-icon')).toHaveLength(1);
    });

    it('puts activeIcon on the ACTIVE layer, not the inactive one', () => {
      // The tint each node was cloned with is what identifies its layer — the
      // crossfading layer is the one painted with `activeTint`.
      const theme = readTheme();
      const { getAllByTestId } = renderWithTheme(<ShapeBar />);
      expect(getAllByTestId('filled-icon')[0]?.props.fill).toBe(theme.activeTint);
      expect(getAllByTestId('outline-icon')[0]?.props.fill).toBe(theme.inactiveTint);
    });

    it('falls back to icon on both layers when the item has no activeIcon', () => {
      // Full backward compatibility: an item that only carries `icon` behaves
      // exactly as it did before `activeIcon` existed.
      const theme = readTheme();
      const { getAllByTestId } = renderWithTheme(<Bar activeIndex={0} />);
      const fills = getAllByTestId('home-icon').map((node) => node.props.fill);
      expect(fills).toHaveLength(2);
      expect(fills).toEqual(expect.arrayContaining([theme.inactiveTint, theme.activeTint]));
    });

    it('is honoured by the glyph itself, per crossfade layer', () => {
      const theme = readTheme();
      const active = renderWithTheme(
        <TabBarGlyph item={SHAPE_ITEM} tint={theme.activeTint} size={21} active />,
      );
      expect(active.queryByTestId('filled-icon')).toBeTruthy();
      expect(active.queryByTestId('outline-icon')).toBeNull();

      const inactive = renderWithTheme(
        <TabBarGlyph item={SHAPE_ITEM} tint={theme.inactiveTint} size={21} active={false} />,
      );
      expect(inactive.queryByTestId('outline-icon')).toBeTruthy();
      expect(inactive.queryByTestId('filled-icon')).toBeNull();
    });
  });

  describe('theming', () => {
    it('resolves its defaults from Bloom tokens, never a hardcoded palette', () => {
      const theme = readTheme();
      // Upstream shipped a fixed dark palette; every role must instead come
      // from the active preset, which resolves to Bloom's `rgb(...)` tokens.
      for (const [role, value] of Object.entries(theme)) {
        expect([role, value]).toEqual([role, expect.stringMatching(/^rgba?\(/)]);
      }
      expect(theme.activeTint).not.toBe('#FFFFFF');
      expect(theme.activeTint).not.toBe(theme.inactiveTint);
    });

    it('paints the highlight with the resolved highlight token', () => {
      const theme = readTheme();
      const { UNSAFE_root } = renderWithTheme(<Bar activeIndex={0} />);
      const painted = UNSAFE_root.findAll(
        (node) => flattenStyle(node.props?.style).backgroundColor === theme.highlight,
      );
      expect(painted.length).toBeGreaterThan(0);
    });

    it('applies a partial theme override without dropping the other roles', () => {
      const defaults = readTheme();
      const overridden = readTheme({ highlight: 'rgb(1 2 3)' });
      expect(overridden.highlight).toBe('rgb(1 2 3)');
      expect(overridden.activeTint).toBe(defaults.activeTint);
      expect(overridden.blurTint).toBe(defaults.blurTint);
    });

    it('never lets an explicit undefined in a partial punch a hole', () => {
      const defaults = readTheme();
      expect(readTheme({ activeTint: undefined }).activeTint).toBe(defaults.activeTint);
    });

    it('paints the bar with an overridden highlight', () => {
      const { UNSAFE_root } = renderWithTheme(
        <Bar activeIndex={0} theme={{ highlight: 'rgb(9 9 9)' }} />,
      );
      const painted = UNSAFE_root.findAll(
        (node) => flattenStyle(node.props?.style).backgroundColor === 'rgb(9 9 9)',
      );
      expect(painted.length).toBeGreaterThan(0);
    });
  });

  describe('glyph on every platform', () => {
    it.each(['ios', 'android', 'web'] as const)(
      'renders the item icon, tinted for its layer, on %s',
      (os) => {
        jest.replaceProperty(Platform, 'OS', os);
        const theme = readTheme();
        const { getByTestId } = renderWithTheme(
          <TabBarGlyph item={ITEMS[0] as TabBarItem} tint={theme.activeTint} size={21} active />,
        );
        expect(getByTestId('home-icon').props.fill).toBe(theme.activeTint);
      },
    );
  });
});

describe('TabBar shared surface hierarchy', () => {
  it.each(['light', 'dark'] as const)(
    'publishes nested and overridden solid fills in %s mode',
    (mode) => {
      let actual = '',
        expected = '';
      function Probe() {
        actual = useSurfaceFill();
        return null;
      }
      function Scene({ override }: { override?: string }) {
        const theme = useTheme();
        expected = resolveSurfaceFill(
          resolveSurfaceTint(override ?? resolveTabBarTheme(theme.colors).blurTint),
          '#445566',
        );
        return (
          <SurfaceLevelProvider level={3} fill="#445566">
            <TabBar blur={false} theme={override ? { blurTint: override } : undefined}>
              <Probe />
            </TabBar>
          </SurfaceLevelProvider>
        );
      }
      const tree = render(
        <BloomThemeProvider mode={mode} colorPreset="teal">
          <Scene />
        </BloomThemeProvider>,
      );
      expect(actual).toBe(expected);
      expect(actual).not.toBe('#445566');
      tree.rerender(
        <BloomThemeProvider mode={mode} colorPreset="teal">
          <Scene override="#123456" />
        </BloomThemeProvider>,
      );
      expect(actual).toBe(expected);
    },
  );
});

it('keeps folded destinations out of interaction and expands the same controlled signal', () => {
  const progress = { value: 1 } as NonNullable<
    React.ComponentProps<typeof TabBar>['minimizeProgress']
  >;
  const select = jest.fn();
  const view = render(
    <BloomThemeProvider>
      <TabBar
        embedded
        minimizeBehavior="active"
        minimizeProgress={progress}
        activeIndex={1}
        onIndexChange={select}
      >
        {ITEMS.map((item, index) => (
          <TabBarButton key={item.name} item={item} index={index} />
        ))}
      </TabBar>
    </BloomThemeProvider>,
  );
  expect(view.queryByLabelText('Home')).toBeNull();
  fireEvent.press(view.getByLabelText('Search'));
  expect(progress.value).toBe(0);
  expect(select).not.toHaveBeenCalled();
});

it('retains destination long presses when the folding bar uses direct button gestures', () => {
  const longPress = jest.fn();
  const view = render(
    <BloomThemeProvider>
      <TabBar embedded minimizeBehavior="active" activeIndex={1} onIndexLongPress={longPress}>
        {ITEMS.map((item, index) => (
          <TabBarButton key={item.name} item={item} index={index} />
        ))}
      </TabBar>
    </BloomThemeProvider>,
  );
  fireEvent(view.getByLabelText('Search'), 'longPress');
  expect(longPress).toHaveBeenCalledWith(1);
});

it('expanding a local screen bar also resets its scroll target', () => {
  const progress = { value: 1 } as ScreenContextValue['collapseProgress'];
  const target = { value: 1 } as ScreenContextValue['collapseTarget'];
  const screen = {
    active: true,
    collapseProgress: progress,
    collapseTarget: target,
    scrollY: { value: 0 },
    activeScrollerId: { value: null },
    topInset: 0,
    bottomInset: 0,
  } as ScreenContextValue;
  const view = render(
    <BloomThemeProvider>
      <ScreenContext.Provider value={screen}>
        <TabBar embedded minimizeBehavior="active" minimizeProgress={progress} activeIndex={1}>
          {ITEMS.map((item, index) => (
            <TabBarButton key={item.name} item={item} index={index} />
          ))}
        </TabBar>
      </ScreenContext.Provider>
    </BloomThemeProvider>,
  );
  fireEvent.press(view.getByLabelText('Search'));
  expect(progress.value).toBe(0);
  expect(target.value).toBe(0);
});

it('keeps the focused tab accessible as the bar folds and expands before selecting', () => {
  const progress = { value: 0 } as NonNullable<
    React.ComponentProps<typeof TabBar>['minimizeProgress']
  >;
  const select = jest.fn();
  const bar = (activeIndex: number) => (
    <BloomThemeProvider>
      <TabBar
        embedded
        minimizeBehavior="active"
        minimizeProgress={progress}
        activeIndex={activeIndex}
        onIndexChange={select}
      >
        {ITEMS.map((item, index) => (
          <TabBarButton key={item.name} item={item} index={index} />
        ))}
      </TabBar>
    </BloomThemeProvider>
  );
  const view = render(bar(0));
  expect(view.getByLabelText('Search')).toBeTruthy();
  progress.value = 1;
  view.rerender(bar(0));
  expect(view.queryByLabelText('Search')).toBeNull();
  view.rerender(bar(1));
  expect(view.queryByLabelText('Home')).toBeNull();
  fireEvent(view.getByLabelText('Search'), 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });
  expect(progress.value).toBe(0);
  expect(select).not.toHaveBeenCalled();
  view.rerender(bar(1));
  fireEvent(view.getByLabelText('Home'), 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });
  expect(select).toHaveBeenCalledTimes(1);
  expect(select).toHaveBeenCalledWith(0);
});
