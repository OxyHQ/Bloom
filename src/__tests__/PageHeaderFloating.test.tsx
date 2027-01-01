import { Text, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { Button } from '../button';
import * as pointer from '../styles/pointer';
import { fontFamilyStyle } from '../typography';
import { RiArrowRightSLine } from '../icons/remix/RiArrowRightSLine';
import { TopEdgeProvider, useTopEdgeInset } from '../layout';
import { PageHeader } from '../page-header';
import type { PageHeaderProps } from '../page-header';
import { hostNodes, resolvedStyle, surfacePanes } from './support/rendered-style';
import { mockWindowSize } from './support/window-size';

function renderHeader(props: PageHeaderProps, mode: 'light' | 'dark' = 'light') {
  return render(
    <BloomThemeProvider mode={mode} colorPreset="teal">
      <PageHeader testID="h" {...props} />
    </BloomThemeProvider>,
  );
}

function setWidth(width: number) {
  mockWindowSize({ width, height: 900, scale: 1, fontScale: 1 });
}

const materialCount = (tree: unknown) => surfacePanes(tree).length;
const opacity = (node: { props: Record<string, unknown> }) =>
  resolvedStyle(node.props.style).opacity;

afterEach(() => jest.restoreAllMocks());

describe('PageHeader, floating', () => {
  beforeEach(() => setWidth(390));

  it('is the DEFAULT, and draws no full-width strip', () => {
    const screen = renderHeader({ title: 'Inbox', onBack: () => {} });
    expect(screen.queryByTestId('h-background')).toBeNull();
    expect(screen.queryByTestId('h-border')).toBeNull();
    expect(screen.queryByTestId('h-shadow')).toBeNull();
    expect(screen.getByTestId('h-scrim')).toBeTruthy();
  });

  it.each([
    { touch: true, height: 68 },
    { touch: false, height: 60 },
  ])(
    'reserves the full centred controls with or without a title (touch=$touch)',
    ({ touch, height }) => {
      jest.spyOn(pointer, 'useTouchInput').mockReturnValue(touch);
      for (const title of [undefined, 'Photo']) {
        const screen = renderHeader({ title, titleAlign: 'center', onBack: () => {} });
        expect(resolvedStyle(screen.getByTestId('h-bar').props.style).minHeight).toBe(height);
        screen.unmount();
      }
    },
  );

  it('keeps a title-only row at its normal minimum when it has no controls', () => {
    const screen = renderHeader({ title: 'Photos', titleAlign: 'center' });
    expect(resolvedStyle(screen.getByTestId('h-bar').props.style).minHeight).toBe(56);
  });

  it('puts the back control in an island of its own, and names it', () => {
    const onBack = jest.fn();
    const screen = renderHeader({ title: 'Inbox', onBack, backLabel: 'Go back' });
    const island = screen.getByTestId('h-back');
    // Its own capsule, not a member of the page's action group: a `group` of
    // one is a container a screen reader steps into for nothing.
    expect(island.props.role).not.toBe('group');
    expect(materialCount(screen.toJSON())).toBe(1);
    const back = screen.getByTestId('h-back');
    expect(back.props.accessibilityLabel).toBe('Go back');
    // A floating header's controls are Apple's 44pt: the visible capsule is the
    // touch floor, so it needs no slop.
    expect(back.props.hitSlop).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
    fireEvent.press(back);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('keeps a back count inside the same actionable capsule, including zero', () => {
    const onBack = jest.fn();
    const screen = renderHeader({
      title: 'Conversation',
      onBack,
      backLabel: 'Back to chats, 0 unread',
      backCount: 0,
    });
    expect(screen.getByText('0')).toBeTruthy();
    expect(materialCount(screen.toJSON())).toBe(1);
    expect(screen.getByTestId('h-back').props.accessibilityLabel).toBe('Back to chats, 0 unread');
    fireEvent.press(screen.getByTestId('h-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('makes the visual, title and supporting line one identity action', () => {
    const onPressTitle = jest.fn();
    const screen = renderHeader({
      title: 'Study group',
      subtitle: 'Two people online',
      titleVisual: <Text>Group portrait</Text>,
      titleAlign: 'center',
      titleLayout: 'stacked',
      titleAppearance: 'capsule',
      onPressTitle,
      titleAccessibilityLabel: 'Open group profile',
    });
    const identity = screen.getByTestId('h-identity');
    expect(identity.props.accessibilityLabel).toBe('Open group profile');
    expect(identity.props.accessibilityRole).toBe('button');
    expect(resolvedStyle(identity.props.style)).not.toHaveProperty('backgroundColor');
    expect(resolvedStyle(identity.props.style)).not.toHaveProperty('transform');
    expect(materialCount(screen.toJSON())).toBe(1);
    expect(screen.UNSAFE_queryByType(RiArrowRightSLine)).toBeNull();
    expect(resolvedStyle(screen.getByTestId('h-title').props.style)).toMatchObject({
      ...fontFamilyStyle('sans'),
      fontSize: 16,
      fontWeight: '600',
    });
    fireEvent(identity, 'pressIn');
    expect(opacity(screen.getByTestId('h-title-capsule'))).toBe(0.8);
    expect(opacity(screen.getByTestId('h-visual-band'))).toBeUndefined();
    fireEvent(identity, 'pressOut');
    expect(opacity(screen.getByTestId('h-title-capsule'))).toBeUndefined();
    fireEvent.press(screen.getByText('Group portrait'));
    expect(onPressTitle).toHaveBeenCalledTimes(1);
    fireEvent.press(identity);
    expect(onPressTitle).toHaveBeenCalledTimes(2);
  });

  it.each([
    { touch: true, rowTop: 12 },
    { touch: false, rowTop: 8 },
  ])(
    'anchors navigation at $rowTop below the safe area while the portrait grows downward',
    ({ touch, rowTop }) => {
      jest.spyOn(pointer, 'useTouchInput').mockReturnValue(touch);
      const screen = render(
        <SafeAreaInsetsContext.Provider value={{ top: 47, left: 0, right: 0, bottom: 0 }}>
          <BloomThemeProvider mode="light" colorPreset="teal">
            <PageHeader
              testID="h"
              title="Study group"
              titleAlign="center"
              titleLayout="stacked"
              titleAppearance="capsule"
              titleVisual={<View style={{ height: 44, width: 44 }} />}
              onBack={() => {}}
              actions={
                <Button.Group accessibilityLabel="Page actions">
                  <Button iconOnly accessibilityLabel="Share" />
                </Button.Group>
              }
            />
          </BloomThemeProvider>
        </SafeAreaInsetsContext.Provider>,
      );
      const band = screen.getByTestId('h-visual-band');
      const start = screen.getByTestId('h-start');
      const end = screen.getByTestId('h-end');
      const marginTop = (node: typeof start) => resolvedStyle(node.props.style).marginTop ?? 0;
      expect(resolvedStyle(screen.getByTestId('h').props.style).paddingTop).toBe(47);
      expect(resolvedStyle(band.props.style)).toMatchObject({
        minHeight: touch ? 44 : 36,
        justifyContent: 'center',
      });
      // The portrait sits in flow. Yoga positions each absolute side from the row's border.
      function expectNavigationRow() {
        expect(resolvedStyle(screen.getByTestId('h-bar').props.style).paddingTop).toBe(rowTop);
        for (const side of [start, end]) {
          expect(resolvedStyle(side.props.style).top).toBe(rowTop);
          expect(marginTop(side)).toBe(0);
        }
      }
      expectNavigationRow();
      for (const height of [44, 52, 80]) {
        fireEvent(band, 'layout', { nativeEvent: { layout: { height } } });
        expectNavigationRow();
      }
      expect(resolvedStyle(band.props.style).zIndex).toBe(1);
      expect(resolvedStyle(screen.getByTestId('h-title-capsule').props.style)).toMatchObject({
        marginTop: -10,
        paddingTop: 10,
        paddingBottom: 6,
        paddingHorizontal: 13,
        minHeight: 40,
      });
      expect(resolvedStyle(screen.getByTestId('h').props.style).paddingTop).toBe(47);
    },
  );

  it('does not expose a hidden identity action during heading handoff', () => {
    const onPressTitle = jest.fn();
    const screen = renderHeader({
      title: 'Profile',
      titleAppearance: 'capsule',
      titleReveal: 'onScroll',
      titleRevealOffset: 100,
      scrollY: { value: 50 } as never,
      onPressTitle,
    });
    expect(screen.queryByRole('button', { name: 'Profile' })).toBeNull();
    expect(
      resolvedStyle(
        screen.getByTestId('h-title-block', { includeHiddenElements: true }).props.style,
      ).opacity,
    ).toBe(0);
  });

  it('gives a declared action group ONE island, without the caller naming a variant', () => {
    const screen = renderHeader({
      title: 'Inbox',
      onBack: () => {},
      actions: (
        <Button.Group accessibilityLabel="Page actions">
          <Button testID="search" iconOnly accessibilityLabel="Search" />
          <Button testID="share" iconOnly accessibilityLabel="Share" />
        </Button.Group>
      ),
    });
    // One for the back capsule, one for the group. Two controls in the group,
    // and no third material under either of them.
    expect(materialCount(screen.toJSON())).toBe(2);
    expect(resolvedStyle(screen.getByTestId('search').props.style).backgroundColor).toBe(
      'transparent',
    );
    expect(resolvedStyle(screen.getByTestId('share').props.style).backgroundColor).toBe(
      'transparent',
    );
  });

  it('gives TWO declared groups two islands', () => {
    const screen = renderHeader({
      title: 'Inbox',
      actions: (
        <>
          <Button.Group accessibilityLabel="Page actions">
            <Button iconOnly accessibilityLabel="Search" />
            <Button iconOnly accessibilityLabel="Share" />
          </Button.Group>
          <Button.Group accessibilityLabel="More">
            <Button iconOnly accessibilityLabel="More" />
          </Button.Group>
        </>
      ),
    });
    expect(materialCount(screen.toJSON())).toBe(2);
  });

  it('fades the edge effect in with scroll, and takes always/none literally', () => {
    const rest = renderHeader({ title: 'A', scrollY: { value: 0 } as never });
    expect(opacity(rest.getByTestId('h-scrim'))).toBe(0);
    rest.unmount();
    const scrolled = renderHeader({ title: 'A', scrollY: { value: 20 } as never });
    expect(opacity(scrolled.getByTestId('h-scrim'))).toBe(1);
    scrolled.unmount();
    const always = renderHeader({ title: 'A', scrim: 'always', scrollY: { value: 0 } as never });
    expect(opacity(always.getByTestId('h-scrim'))).toBe(1);
    always.unmount();
    const none = renderHeader({ title: 'A', scrim: 'none', scrollY: { value: 500 } as never });
    expect(opacity(none.getByTestId('h-scrim'))).toBe(0);
  });

  it.each(['light', 'dark'] as const)(
    'keeps image headings readable with a dark translucent scrim in %s',
    (mode) => {
      const screen = renderHeader({ title: 'Library', tone: 'onImage', scrim: 'always' }, mode);
      const stops = hostNodes(screen.toJSON()).filter((node) => node.type === 'Stop');
      expect(stops.length).toBeGreaterThan(1);
      expect(stops.every((node) => node.props.stopColor === '#000000')).toBe(true);
      expect(opacity(screen.getByTestId('h-scrim'))).toBe(0.72);
      expect(resolvedStyle(screen.getByTestId('h-title').props.style).color).toBe('#FFFFFF');
      expect(opacity(screen.getByTestId('h-title-block'))).toBe(1);
      screen.unmount();
      const custom = renderHeader(
        { title: 'Library', tone: 'onImage', scrim: 'always', scrimColor: '#123456' },
        mode,
      );
      expect(
        hostNodes(custom.toJSON())
          .filter((node) => node.type === 'Stop')
          .every((node) => node.props.stopColor === '#123456'),
      ).toBe(true);
      expect(opacity(custom.getByTestId('h-scrim'))).toBe(1);
    },
  );

  it('passes a linear falloff to its edge effect without dimming the title', () => {
    const screen = renderHeader({
      title: 'Video',
      titleReveal: 'always',
      scrim: 'always',
      scrimColor: '#000000',
      scrimFalloff: 'linear',
    });
    expect(
      hostNodes(screen.toJSON())
        .filter((node) => node.type === 'Stop')
        .map((node) => node.props.stopOpacity),
    ).toEqual([1, 0]);
    expect(opacity(screen.getByTestId('h-title-block'))).toBe(1);
    expect(opacity(screen.getByTestId('h-scrim'))).toBe(1);
  });

  it('ends the gradient BELOW its own box, so the fade has nowhere to make a line', () => {
    const screen = renderHeader({ title: 'A', scrim: 'always' });
    act(() => {
      fireEvent(screen.getByTestId('h'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 56 } },
      });
    });
    const scrimHeight = resolvedStyle(screen.getByTestId('h-scrim').props.style).height as number;
    expect(scrimHeight).toBeGreaterThan(56);
  });

  it('fades from the PAGE colour, and from whatever colour the screen hands it', () => {
    // The ramp's job is to fade content into the surface it is leaving, so its
    // colour has to be that surface — and the header cannot read the pixel
    // behind it. Both halves are asserted: the default is the theme's, and an
    // explicit colour reaches every stop rather than only the first.
    const stopsOf = (tree: unknown) =>
      hostNodes(tree)
        .filter((n) => n.type === 'Stop')
        .map((n) => n.props.stopColor);

    const themed = renderHeader({ title: 'A', scrim: 'always' });
    const themeBackground = stopsOf(themed.toJSON())[0];
    expect(typeof themeBackground).toBe('string');
    expect(stopsOf(themed.toJSON()).every((c) => c === themeBackground)).toBe(true);
    themed.unmount();

    const custom = renderHeader({ title: 'A', scrim: 'always', scrimColor: '#1d3b53' });
    const stops = stopsOf(custom.toJSON());
    expect(stops.length).toBeGreaterThanOrEqual(3);
    expect(stops.every((c) => c === '#1d3b53')).toBe(true);
    // The alpha is the RAMP's and travels in its own prop — a stop colour
    // carrying alpha renders at full strength on native (react-native-svg drops
    // the channel inside `stopColor`), which is the defect `SURFACE_SHEEN_CSS`
    // documents.
    const opacities = hostNodes(custom.toJSON())
      .filter((n) => n.type === 'Stop')
      .map((n) => n.props.stopOpacity);
    expect(opacities[0]).toBe(1);
    expect(opacities[opacities.length - 1]).toBe(0);
  });

  it('sizes its gradient, because an absolutely-filling svg does not', () => {
    // An `<svg>` is a replaced element: without a width it falls back to CSS's
    // 300 x 150 and `left: 0; right: 0` does not stretch it. Measured in
    // Chrome before this prop existed: a 760px header painted a 300 x 150 block
    // with a hard vertical edge down the middle. The source scan in
    // `svg-absolute-fill-size.test.ts` covers the whole tree; this pins the
    // header's own.
    const screen = renderHeader({ title: 'A', scrim: 'always' });
    const svg = hostNodes(screen.toJSON()).find((n) => n.type === 'Svg');
    expect(svg?.props.width).toBe('100%');
    expect(svg?.props.height).toBe('100%');
  });

  it('the scrim takes no presses, and neither do the gaps between islands', () => {
    const screen = renderHeader({
      title: 'A',
      onBack: () => {},
      actions: (
        <Button.Group accessibilityLabel="Page actions">
          <Button iconOnly accessibilityLabel="Search" />
        </Button.Group>
      ),
    });
    // A floating header covers content it does not own. A decoration that ate
    // presses across the width of the screen would be invisible and total.
    expect(resolvedStyle(screen.getByTestId('h-scrim').props.style).pointerEvents).toBe('none');
    expect(resolvedStyle(screen.getByTestId('h-bar').props.style).pointerEvents).toBe('box-none');
    expect(resolvedStyle(screen.getByTestId('h-actions').props.style).pointerEvents).toBe(
      'box-none',
    );
  });

  it('inline placement occupies layout and claims nothing', () => {
    let seen = -1;
    function Probe() {
      seen = useTopEdgeInset();
      return null;
    }
    render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <TopEdgeProvider>
          <PageHeader testID="h" title="A" />
          <Probe />
        </TopEdgeProvider>
      </BloomThemeProvider>,
    );
    expect(seen).toBe(0);
  });

  it.each([
    ['default', 56],
    ['compact', 32],
  ] as const)('%s overlay reports its resting and measured clearance', (density, restingHeight) => {
    let seen = -1;
    function Probe() {
      seen = useTopEdgeInset();
      return <Text testID="probe">{String(seen)}</Text>;
    }
    const screen = render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <TopEdgeProvider>
          <View>
            <PageHeader testID="h" title="A" placement="overlay" density={density} />
            <Probe />
          </View>
        </TopEdgeProvider>
      </BloomThemeProvider>,
    );
    const style = resolvedStyle(screen.getByTestId('h').props.style);
    expect(style.position).toBe('absolute');
    expect(resolvedStyle(screen.getByTestId('h').props.style).pointerEvents).toBe('box-none');
    // The resting claim: the safe-area inset (0 here) plus the 56pt bar, before
    // any measurement has landed.
    expect(seen).toBe(restingHeight);

    act(() => {
      fireEvent(screen.getByTestId('h'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 92 } },
      });
    });
    // And the measured height once there is one — a subtitle, a larger font or
    // a notch all land here rather than in a constant the app has to guess.
    expect(seen).toBe(92);
  });
});
