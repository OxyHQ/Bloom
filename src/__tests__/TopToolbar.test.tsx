/**
 * `TopToolbar` — the FLOATING default and the `bar` presentation it replaced.
 *
 * Every `bar` case below names `presentation="bar"` explicitly. That is not
 * noise: the default changed, and a suite that kept relying on the default
 * would have gone on measuring whatever the default happened to be, which is
 * the one thing a gate on a default must not do.
 */
import * as ReactNative from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { TopToolbar } from '../top-toolbar';
import { Button } from '../button';

import { RiSearchLine } from '../icons/remix/RiSearchLine';
import { ToolbarDockProvider, useToolbarDockContext } from '../layout/toolbar-dock';
import { SurfaceLevelProvider } from '../styles/surface-levels';
import type { TopToolbarProps } from '../top-toolbar';
import { resolvedStyle } from './support/rendered-style';
import { mockWindowSize } from './support/window-size';

function renderTopToolbar(props: TopToolbarProps, mode: 'light' | 'dark' = 'light') {
  return render(
    <BloomThemeProvider mode={mode} colorPreset="teal">
      <TopToolbar testID="h" {...props} />
    </BloomThemeProvider>,
  );
}

/** The original flat strip, which is now something a caller asks for by name. */
function renderBar(props: TopToolbarProps, mode: 'light' | 'dark' = 'light') {
  return renderTopToolbar({ presentation: 'bar', ...props }, mode);
}

function setWidth(width: number) {
  mockWindowSize({ width, height: 900, scale: 1, fontScale: 1 });
}

function opacity(node: { props: { [key: string]: unknown } }) {
  return resolvedStyle(node.props.style).opacity;
}

const originalOS = ReactNative.Platform.OS;

afterEach(() => {
  jest.restoreAllMocks();
  (ReactNative.Platform as { OS: string }).OS = originalOS;
});

describe('TopToolbar', () => {
  it('provides the progressive edge for floating chrome at rest and leaves flat bars alone', () => {
    const floating = renderTopToolbar({ title: 'Settings' });
    expect(floating.getByTestId('h-edge-blur')).toBeTruthy();
    expect(opacity(floating.getByTestId('h-scrim'))).toBe(1);
    expect(renderBar({ title: 'Home' }).queryByTestId('h-edge-blur')).toBeNull();
    expect(renderTopToolbar({ title: 'Home', scrim: 'none' }).queryByTestId('h-scrim')).toBeNull();
  });

  it('holds the page colour over the status bar only, then fades across the top toolbar to nothing', () => {
    // Apple's scroll edge: solid at the top of the screen, one eased fade to nothing just past the
    // top toolbar's foot. The whole top toolbar held opaque with only a 12pt fade below it cut the text
    // passing under it sharply at the foot (Mention's Home, Pixel 8a).
    const screen = render(
      <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 0, left: 0, right: 0 }}>
        <BloomThemeProvider mode="light" colorPreset="teal">
          <TopToolbar testID="h" title="Record" scrim="always" safeArea />
        </BloomThemeProvider>
      </SafeAreaInsetsContext.Provider>,
    );
    for (const height of [103, 144, 92]) {
      fireEvent(screen.getByTestId('h'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
      });
      const box = Number(resolvedStyle(screen.getByTestId('h-scrim').props.style).height);
      const stops = screen
        .getByTestId('h-scrim-gradient')
        .findAll((node) => String(node.type) === 'Stop');
      const lastOpaque = stops.filter((node) => node.props.stopOpacity === 1).slice(-1)[0]!;
      expect(Number(lastOpaque.props.offset) * box).toBeCloseTo(47);
      // Under the top toolbar's foot most of the content already shows; nothing of the colour is
      // left a short way past it.
      const at = (y: number) => {
        const offsets = stops.map((node) => ({
          offset: Number(node.props.offset) * box,
          opacity: Number(node.props.stopOpacity),
        }));
        const next = offsets.findIndex((stop) => stop.offset >= y);
        const a = offsets[next - 1]!;
        const b = offsets[next]!;
        return a.opacity + ((b.opacity - a.opacity) * (y - a.offset)) / (b.offset - a.offset);
      };
      expect(at(height)).toBeLessThan(0.15);
      expect(at((47 + height) / 2)).toBeGreaterThan(0.3);
      expect(stops.length).toBeGreaterThan(10);
      expect(stops.slice(-1)[0]!.props).toMatchObject({ offset: '1', stopOpacity: 0 });
      expect(opacity(screen.getByTestId('h-scrim'))).toBe(1);
    }
  });

  it('ends the scroll edge a short fade past the measured top toolbar, however tall the status bar', () => {
    // A ratio of the whole top toolbar grew with the status bar: 0.55 of a 120pt
    // top toolbar laid a 66pt band over Mention's Home tabs (Pixel 8a).
    const screen = renderTopToolbar({ title: 'Home', scrim: 'always' });
    for (const height of [56, 92, 120]) {
      fireEvent(screen.getByTestId('h'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
      });
      const box = Number(resolvedStyle(screen.getByTestId('h-scrim').props.style).height);
      expect(box).toBe(height + 12);
    }
  });

  it.each([{ tone: 'onImage' as const }, { scrimFalloff: 'linear' as const }])(
    'preserves explicit image and linear full-box fades: %o',
    (props) => {
      const screen = renderTopToolbar({ title: 'Photo', scrim: 'always', ...props });
      const stops = screen
        .getByTestId('h-scrim-gradient')
        .findAll((node) => String(node.type) === 'Stop');
      expect(stops.filter((node) => node.props.stopOpacity === 1)).toHaveLength(1);
      expect(stops[0]!.props.offset).toBe('0');
      expect(stops.slice(-1)[0]!.props).toMatchObject({ offset: '1', stopOpacity: 0 });
    },
  );

  it('keeps breadcrumb context in the same measured top toolbar as its title and actions', () => {
    const press = jest.fn();
    const screen = renderTopToolbar({
      title: 'Project',
      overline: <Button onPress={press}>Workspace</Button>,
      actions: <Button>Share</Button>,
    });
    expect(screen.getByTestId('h-overline').findByType(Button)).toBeTruthy();
    expect(screen.getByTestId('h-title').props['aria-level']).toBe(1);
    fireEvent.press(screen.getByText('Workspace'));
    expect(press).toHaveBeenCalledTimes(1);
  });

  it('renders the back button only with onBack, named by backLabel, and calls it', () => {
    setWidth(390);
    const onBack = jest.fn();
    const none = renderBar({ title: 'Inbox' });
    expect(none.queryByTestId('h-back')).toBeNull();
    none.unmount();

    const screen = renderBar({ title: 'Inbox', onBack, backLabel: 'Go back' });
    const back = screen.getByTestId('h-back');
    expect(screen.getByLabelText('Go back')).toBeTruthy();
    fireEvent.press(back);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('title is a heading on headline-medium; subtitle on body-2-regular', () => {
    setWidth(390);
    const screen = renderBar({ title: 'Inbox', subtitle: '12 unread', headingLevel: 2 });
    const title = screen.getByTestId('h-title');
    expect(title.props.role).toBe('heading');
    expect(title.props['aria-level']).toBe(2);
    expect(resolvedStyle(title.props.style)).toMatchObject({
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '500',
    });
    const subtitle = screen.getByTestId('h-subtitle');
    expect(resolvedStyle(subtitle.props.style)).toMatchObject({
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '400',
    });
    expect(subtitle.props.role).toBeUndefined();
  });

  it('uses the shared title type ramp while retaining heading semantics and image contrast', () => {
    const screen = renderTopToolbar({
      title: 'Library',
      titleVariant: 'title-1-bold',
      tone: 'onImage',
      subtitle: '24 items',
      headingLevel: 2,
    });
    const title = screen.getByTestId('h-title');
    expect(title.props.role).toBe('heading');
    expect(title.props['aria-level']).toBe(2);
    expect(resolvedStyle(title.props.style)).toMatchObject({
      fontSize: 24,
      lineHeight: 34,
      fontWeight: '700',
      color: '#FFFFFF',
    });
    expect(screen.getByTestId('h-subtitle').props.role).toBeUndefined();
  });

  it('a node title / subtitle renders as-is', () => {
    setWidth(390);
    const screen = renderBar({
      title: <ReactNative.Text testID="custom-title">Custom</ReactNative.Text>,
      subtitle: <ReactNative.View testID="custom-subtitle" />,
    });
    expect(screen.getByTestId('custom-title')).toBeTruthy();
    expect(screen.getByTestId('custom-subtitle')).toBeTruthy();
    expect(screen.queryByTestId('h-title')).toBeNull();
  });

  it('uses equal outer insets on all four sides, 12px at every width', () => {
    setWidth(390);
    const phone = renderBar({ title: 'A' });
    expect(resolvedStyle(phone.getByTestId('h-bar').props.style).minHeight).toBe(56);
    expect(resolvedStyle(phone.getByTestId('h-bar').props.style)).toMatchObject({
      paddingLeft: 12,
      paddingRight: 12,
      paddingTop: 12,
      paddingBottom: 12,
    });
    phone.unmount();
    setWidth(1024);
    const wide = renderBar({ title: 'A' });
    expect(resolvedStyle(wide.getByTestId('h-bar').props.style)).toMatchObject({
      paddingLeft: 12,
      paddingRight: 12,
      paddingTop: 12,
      paddingBottom: 12,
    });
  });

  it('offers compact panel geometry without fixing the content height', () => {
    setWidth(1024);
    const screen = renderBar({ title: 'A', density: 'compact' });
    expect(resolvedStyle(screen.getByTestId('h-bar').props.style)).toMatchObject({
      minHeight: 32,
      paddingBlock: 0,
    });
    expect(resolvedStyle(screen.getByTestId('h-bar').props.style)).toMatchObject({
      paddingLeft: 12,
      paddingRight: 12,
    });
    expect(resolvedStyle(screen.getByTestId('h-bar').props.style).height).toBeUndefined();
  });

  it('keeps normal spacing when a desktop panel narrows', () => {
    // A narrower panel must not change the standard control spacing.
    setWidth(1440);
    const screen = renderBar({ title: 'A' });
    expect(resolvedStyle(screen.getByTestId('h-bar').props.style).paddingLeft).toBe(12);
    act(() => {
      fireEvent(screen.getByTestId('h'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 380, height: 56 } },
      });
    });
    expect(resolvedStyle(screen.getByTestId('h-bar').props.style).paddingLeft).toBe(12);
  });

  it('leading renders between the back button and the title; both sides share an 8pt gap', () => {
    setWidth(390);
    const screen = renderBar({
      onBack: () => {},
      title: 'Maya',
      leading: <ReactNative.View testID="avatar" />,
      actions: <ReactNative.View testID="action" />,
    });
    expect(screen.getByTestId('avatar')).toBeTruthy();
    expect(resolvedStyle(screen.getByTestId('h-actions').props.style)).toMatchObject({ gap: 8 });
    const leadingMeasure = screen.getByTestId('h-leading-measure');
    expect(resolvedStyle(screen.getByTestId('h-start').props.style)).toMatchObject({ gap: 0 });
    fireEvent(leadingMeasure, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 80, height: 36 } },
    });
    expect(resolvedStyle(screen.getByTestId('h-start').props.style)).toMatchObject({ gap: 8 });
    fireEvent(leadingMeasure, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 0, height: 0 } },
    });
    expect(resolvedStyle(screen.getByTestId('h-start').props.style)).toMatchObject({ gap: 0 });
  });

  it('centred title is inset by the wider side', () => {
    setWidth(390);
    const screen = renderBar({
      onBack: () => {},
      title: 'Messages',
      titleAlign: 'center',
      actions: <ReactNative.View testID="action" />,
    });
    act(() => {
      fireEvent(screen.getByTestId('h-start'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 36, height: 36 } },
      });
      fireEvent(screen.getByTestId('h-actions'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 82, height: 36 } },
      });
    });
    // The wider side (82) + the 8 gap, on both sides of the title, as flex:
    // spacers that give the centre up as the room narrows (Yoga resolves it as
    // the window resizes), each down to its own side + the gap and no further.
    expect(resolvedStyle(screen.getByTestId('h-center-before').props.style)).toMatchObject({
      flexGrow: 0,
      flexShrink: 1,
      width: 90,
      minWidth: 36 + 8,
    });
    expect(resolvedStyle(screen.getByTestId('h-center-after').props.style)).toMatchObject({
      flexGrow: 0,
      flexShrink: 1,
      width: 90,
      minWidth: 82 + 8,
    });
    expect(resolvedStyle(screen.getByTestId('h-center').props.style)).toMatchObject({
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 96,
      minWidth: 0,
    });
    expect(screen.queryByTestId('h-title')).toBeTruthy();
  });

  it('a centred title that does not fit centred slides off-centre, never under a side', () => {
    // Mention's Home on a Pixel 8a (411): menu and search at the start, the
    // Spanish "Pregunta a Alia" pill and the bell at the end, and the 28 logo
    // centred between them. Centred, the logo sat under the pill, and the
    // pill's glass refracted it into a bright streak. Neither spacer may give
    // up its own side's room, so the title can only move into the room the
    // sides leave, and narrow with it.
    setWidth(411);
    const screen = renderBar({
      onBack: () => {},
      title: 'Mention',
      titleAlign: 'center',
      actions: <ReactNative.View testID="action" />,
    });
    act(() => {
      fireEvent(screen.getByTestId('h-start'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 96, height: 44 } },
      });
      fireEvent(screen.getByTestId('h-actions'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 232, height: 44 } },
      });
    });
    const before = resolvedStyle(screen.getByTestId('h-center-before').props.style);
    const after = resolvedStyle(screen.getByTestId('h-center-after').props.style);
    expect(before).toMatchObject({ flexShrink: 1, width: 240, minWidth: 104 });
    // The wider side's spacer is already at its floor: it cannot shrink.
    expect(after).toMatchObject({ width: 240, minWidth: 240 });
    expect(resolvedStyle(screen.getByTestId('h-center').props.style)).toMatchObject({
      flexShrink: 1,
      minWidth: 0,
    });
  });

  it('never insets the centred title past the container — no negative width', () => {
    // 320 wide, both sides wider than half of it. Unclamped this asks for
    // `left + right = 2 * (16 + 130 + 8) = 308` inside 320 minus the insets,
    // which is a box of negative width: on web the title collapses to nothing,
    // on native the layout logs an error. The title narrows to the room between them.
    setWidth(320);
    const screen = renderBar({
      onBack: () => {},
      title: 'A very long screen title that will not fit',
      titleAlign: 'center',
      actions: <ReactNative.View testID="action" />,
    });
    act(() => {
      fireEvent(screen.getByTestId('h-start'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 130, height: 36 } },
      });
      fireEvent(screen.getByTestId('h-actions'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 130, height: 36 } },
      });
    });
    // The spacers shrink, to their own side + the gap at most, and the title
    // narrows with the room that leaves rather than lie under either side.
    for (const side of ['before', 'after'])
      expect(resolvedStyle(screen.getByTestId(`h-center-${side}`).props.style)).toMatchObject({
        flexShrink: 1,
        width: 138,
        minWidth: 138,
      });
    expect(resolvedStyle(screen.getByTestId('h-center').props.style)).toMatchObject({
      flexShrink: 1,
      flexBasis: 96,
      minWidth: 0,
    });
  });

  it('forgets a slot that is no longer rendered, instead of centring around it', () => {
    // `onLayout` does not fire on unmount, so the last measurement of a slot
    // outlives the slot. A top toolbar whose actions go away would keep the offset
    // they asked for, and the title would sit permanently off-centre with
    // nothing on screen to explain why.
    setWidth(390);
    const screen = render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <TopToolbar
          testID="h"
          presentation="bar"
          title="Messages"
          titleAlign="center"
          actions={<ReactNative.View />}
        />
      </BloomThemeProvider>,
    );
    act(() => {
      fireEvent(screen.getByTestId('h-actions'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 120, height: 36 } },
      });
    });
    expect(resolvedStyle(screen.getByTestId('h-center-before').props.style).width).toBe(120 + 8);
    screen.rerender(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <TopToolbar testID="h" presentation="bar" title="Messages" titleAlign="center" />
      </BloomThemeProvider>,
    );
    expect(resolvedStyle(screen.getByTestId('h-center-before').props.style).width).toBe(8);
  });

  it('border: auto is hidden at rest, always is drawn, none never', () => {
    setWidth(390);
    const auto = renderBar({ title: 'A' });
    expect(opacity(auto.getByTestId('h-border'))).toBe(0);
    expect(opacity(auto.getByTestId('h-shadow'))).toBe(0);
    expect(opacity(auto.getByTestId('h-background'))).toBe(1);
    auto.unmount();
    const always = renderBar({ title: 'A', border: 'always' });
    expect(opacity(always.getByTestId('h-border'))).toBe(1);
    always.unmount();
    const none = renderBar({ title: 'A', border: 'none', scrollY: { value: 500 } as never });
    expect(opacity(none.getByTestId('h-border'))).toBe(0);
  });

  it('scrollY at the threshold brings in border, shadow and (transparent) background', () => {
    setWidth(390);
    const scrolled = renderBar({ title: 'A', transparent: true, scrollY: { value: 20 } as never });
    expect(opacity(scrolled.getByTestId('h-border'))).toBe(1);
    expect(opacity(scrolled.getByTestId('h-shadow'))).toBe(1);
    expect(opacity(scrolled.getByTestId('h-background'))).toBe(1);
    scrolled.unmount();
    const rest = renderBar({ title: 'A', transparent: true, scrollY: { value: 0 } as never });
    expect(opacity(rest.getByTestId('h-background'))).toBe(0);
  });

  it('`transparent` no longer hides the title — that is `titleReveal`', () => {
    // The contract change this pins. A bar that fades its background in with
    // scroll used to take the title with it, so every top toolbar that wanted one
    // behaviour inherited both.
    setWidth(390);
    const kept = renderBar({ title: 'A', transparent: true, scrollY: { value: 0 } as never });
    expect(opacity(kept.getByTestId('h-title-block'))).toBe(1);
    kept.unmount();
    const held = renderBar({ title: 'A', titleReveal: 'onScroll', scrollY: { value: 0 } as never });
    expect(opacity(held.getByTestId('h-title-block', { includeHiddenElements: true }))).toBe(0);
    held.unmount();
    const arrived = renderBar({
      title: 'A',
      titleReveal: 'onScroll',
      scrollY: { value: 20 } as never,
    });
    expect(opacity(arrived.getByTestId('h-title-block'))).toBe(1);
  });

  it('delays both title lines independently of the scrim and hides them from accessibility at rest', () => {
    for (const [offset, expected] of [
      [20, 0],
      [99, 0],
      [100, 0],
      [110, 0.5],
      [120, 1],
    ] as const) {
      const tree = renderBar({
        title: 'Library',
        subtitle: 'Saved items',
        presentation: 'floating',
        scrim: 'always',
        titleReveal: 'onScroll',
        titleRevealOffset: 100,
        scrollThreshold: 20,
        scrollY: { value: offset } as never,
      });
      const block = tree.getByTestId('h-title-block', { includeHiddenElements: true });
      expect(opacity(block)).toBe(expected);
      if (offset === 20) expect(opacity(tree.getByTestId('h-scrim'))).toBe(1);
      expect(block.props['aria-hidden']).toBe(expected === 0);
      expect(resolvedStyle(block.props.style).pointerEvents).toBe(expected === 0 ? 'none' : 'auto');
      expect(tree.getByTestId('h-subtitle', { includeHiddenElements: true })).toBeTruthy();
      tree.unmount();
    }
  });

  it('inherits the containing surface for both the scrim and bar, including fill changes', () => {
    const tree = (fill: string) => (
      <BloomThemeProvider mode="light" colorPreset="teal">
        <SurfaceLevelProvider level={1} fill={fill}>
          <TopToolbar testID="floating" title="Feed" scrim="always" />
          <TopToolbar testID="bar" title="Feed" presentation="bar" />
        </SurfaceLevelProvider>
      </BloomThemeProvider>
    );
    const screen = render(tree('#e4edcf'));
    const stops = () =>
      screen
        .getByTestId('floating-scrim-gradient')
        .findAll((node) => node.props.stopColor !== undefined);
    expect(stops().length).toBeGreaterThan(0);
    expect(stops().every((node) => node.props.stopColor === '#e4edcf')).toBe(true);
    expect(resolvedStyle(screen.getByTestId('bar-background').props.style).backgroundColor).toBe(
      '#e4edcf',
    );
    screen.rerender(tree('#d3dabc'));
    expect(stops().every((node) => node.props.stopColor === '#d3dabc')).toBe(true);
    expect(resolvedStyle(screen.getByTestId('bar-background').props.style).backgroundColor).toBe(
      '#d3dabc',
    );
  });

  it('separator and background follow the theme ramps in light and dark', () => {
    setWidth(390);
    const light = renderBar({ title: 'A' }, 'light');
    const lightBorder = resolvedStyle(light.getByTestId('h-border').props.style).backgroundColor;
    const lightBg = resolvedStyle(light.getByTestId('h-background').props.style).backgroundColor;
    light.unmount();
    const dark = renderBar({ title: 'A' }, 'dark');
    expect(resolvedStyle(dark.getByTestId('h-border').props.style).backgroundColor).not.toBe(
      lightBorder,
    );
    expect(resolvedStyle(dark.getByTestId('h-background').props.style).backgroundColor).not.toBe(
      lightBg,
    );
    expect(resolvedStyle(dark.getByTestId('h-border').props.style)).toMatchObject({
      height: 1,
      bottom: 0,
    });
  });

  it('native: pads by the safe-area top inset unless safeArea is false; no sticky', () => {
    setWidth(390);
    const insets = { top: 47, right: 0, bottom: 34, left: 0 };
    const withInsets = (props: TopToolbarProps) =>
      render(
        <SafeAreaInsetsContext.Provider value={insets}>
          <BloomThemeProvider mode="light" colorPreset="teal">
            <TopToolbar testID="h" presentation="bar" {...props} />
          </BloomThemeProvider>
        </SafeAreaInsetsContext.Provider>,
      );
    const padded = withInsets({ title: 'A' });
    const style = resolvedStyle(padded.getByTestId('h').props.style);
    expect(style).toMatchObject({ paddingTop: 47 });
    expect(style.position).not.toBe('sticky');
    padded.unmount();
    const flush = withInsets({ title: 'A', safeArea: false });
    expect(resolvedStyle(flush.getByTestId('h').props.style)).toMatchObject({ paddingTop: 0 });
  });

  it('web: sticky at top 0 by default, off with sticky={false}; no safe-area pad by default', () => {
    setWidth(1024);
    (ReactNative.Platform as { OS: string }).OS = 'web';
    const sticky = renderBar({ title: 'A' });
    expect(resolvedStyle(sticky.getByTestId('h').props.style)).toMatchObject({
      position: 'sticky',
      top: 'var(--bloom-panel-sticky-top, 0px)',
      paddingTop: 0,
    });
    sticky.unmount();
    const flow = renderBar({ title: 'A', sticky: false });
    expect(resolvedStyle(flow.getByTestId('h').props.style).position).toBe('relative');
  });
});

it.each(['android', 'ios', 'web'] as const)(
  'layers an overlay above its native list without reserving flow space (%s)',
  (platform) => {
    (ReactNative.Platform as { OS: string }).OS = platform;
    const screen = renderTopToolbar({ placement: 'overlay', title: 'Profile', onBack: jest.fn() });
    const topToolbar = screen.getByTestId('h');
    const style = resolvedStyle(topToolbar.props.style);
    expect(style).toMatchObject({ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 });
    expect(style.elevation).toBe(platform === 'web' ? undefined : 10);
    expect(style.marginBottom).toBeUndefined();
    expect(resolvedStyle(topToolbar.props.style).pointerEvents).toBe('box-none');
    expect(screen.getByLabelText('Back')).toBeTruthy();
  },
);

it('keeps Android floating back and action controls mounted and operable while its title is hidden', () => {
  (ReactNative.Platform as { OS: string }).OS = 'android';
  const onBack = jest.fn();
  const onAction = jest.fn();
  const screen = renderTopToolbar({
    placement: 'overlay',
    presentation: 'floating',
    title: 'Profile',
    titleReveal: 'onDock',
    onBack,
    actions: (
      <Button.Group>
        <Button
          iconOnly
          leadingIcon={RiSearchLine}
          accessibilityLabel="Search profile"
          onPress={onAction}
        />
      </Button.Group>
    ),
  });
  expect(
    screen.getByTestId('h-title-block', { includeHiddenElements: true }).props['aria-hidden'],
  ).toBe(true);
  expect(screen.getByTestId('h-back')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Back'));
  fireEvent.press(screen.getByLabelText('Search profile'));
  expect(onBack).toHaveBeenCalledTimes(1);
  expect(onAction).toHaveBeenCalledTimes(1);
});

describe('measured title reveal', () => {
  it('takes UI-thread measurements without tying the title fade to the scrim', () => {
    const screen = renderTopToolbar({
      title: 'Account',
      scrim: 'always',
      titleReveal: 'onScroll',
      titleRevealOffset: { value: 10 } as never,
      titleRevealDistance: { value: 20 } as never,
      scrollY: { value: 20 } as never,
      scrollThreshold: 20,
    });
    expect(opacity(screen.getByTestId('h-title-block'))).toBe(0.5);
    expect(opacity(screen.getByTestId('h-scrim'))).toBe(1);
  });

  it('keeps media titles readable with the same top toolbar primitive', () => {
    const screen = renderTopToolbar({ title: 'Photo', subtitle: 'Album', tone: 'onImage' });
    expect(resolvedStyle(screen.getByTestId('h-title').props.style).color).toBe('#FFFFFF');
    expect(resolvedStyle(screen.getByTestId('h-subtitle').props.style).color).toBe(
      'rgba(255,255,255,0.82)',
    );
  });
});

describe('automatic title reveal', () => {
  it('uses a declared content heading without a titleReveal prop', () => {
    const screen = renderTopToolbar({
      title: 'Account',
      titleRevealOffset: 10,
      titleRevealDistance: 20,
      scrollY: { value: 20 } as never,
    });
    expect(opacity(screen.getByTestId('h-title-block'))).toBe(0.5);
  });

  it('keeps the sole title visible in a scroll container without a heading relationship', () => {
    const screen = renderTopToolbar({ title: 'Account', scrollY: { value: 0 } as never });
    expect(opacity(screen.getByTestId('h-title-block'))).toBe(1);
    expect(screen.getByTestId('h-title-block').props['aria-hidden']).toBe(false);
  });

  it('keeps a native title visible when an offset has no scroll owner', () => {
    (ReactNative.Platform as { OS: string }).OS = 'ios';
    const screen = renderTopToolbar({ title: 'Account', titleRevealOffset: 100 });
    expect(opacity(screen.getByTestId('h-title-block'))).toBe(1);
  });

  it('honors always as an override of the automatic heading relationship', () => {
    const screen = renderTopToolbar({
      title: 'Account',
      titleReveal: 'always',
      titleRevealOffset: 100,
      scrollY: { value: 0 } as never,
    });
    expect(opacity(screen.getByTestId('h-title-block'))).toBe(1);
  });

  it('follows only a registered docking target, reverting when the target disappears', () => {
    let dock: ReturnType<typeof useToolbarDockContext>;
    function Probe() {
      dock = useToolbarDockContext();
      return null;
    }
    const draw = (revision: number) => (
      <BloomThemeProvider>
        <ToolbarDockProvider>
          <Probe />
          <TopToolbar title="Account" subtitle={String(revision)} testID="auto-dock" />
        </ToolbarDockProvider>
      </BloomThemeProvider>
    );
    const screen = render(draw(0));
    expect(opacity(screen.getByTestId('auto-dock-title-block'))).toBe(1);
    act(() => {
      if (!dock) throw new Error('Dock provider missing');
      dock.sectionOffset.value = 200;
      dock.progress.value = 0.5;
    });
    screen.rerender(draw(1));
    expect(
      opacity(screen.getByTestId('auto-dock-title-block', { includeHiddenElements: true })),
    ).toBe(0);
    act(() => {
      if (!dock) throw new Error('Dock provider missing');
      dock.sectionOffset.value = Infinity;
      dock.progress.value = 0;
    });
    screen.rerender(draw(2));
    expect(opacity(screen.getByTestId('auto-dock-title-block'))).toBe(1);
  });
});

it('adapts native actions to the measured panel width rather than the window seed', () => {
  setWidth(1000);
  const actions = jest.fn(({ compact }: { compact: boolean }) => (
    <ReactNative.Text>{compact ? 'Compact' : 'Full'}</ReactNative.Text>
  ));
  const screen = renderBar({ title: 'Page', actions });
  expect(actions).toHaveBeenLastCalledWith({ compact: false, spacious: false });
  fireEvent(screen.getByTestId('h'), 'layout', {
    nativeEvent: { layout: { width: 639, height: 56 } },
  });
  expect(actions).toHaveBeenLastCalledWith({ compact: true, spacious: false });
  fireEvent(screen.getByTestId('h'), 'layout', {
    nativeEvent: { layout: { width: 640, height: 56 } },
  });
  expect(actions).toHaveBeenLastCalledWith({ compact: false, spacious: false });
  fireEvent(screen.getByTestId('h'), 'layout', {
    nativeEvent: { layout: { width: 1280, height: 56 } },
  });
  expect(actions).toHaveBeenLastCalledWith({ compact: false, spacious: true });
});

it('keeps navigation chrome compact and native actions touch-sized', () => {
  const screen = renderTopToolbar({
    presentation: 'navigation',
    title: 'Page',
    actions: <Button testID="navigation-action">Share</Button>,
  });
  expect(resolvedStyle(screen.getByTestId('h-bar').props.style).minHeight).toBe(44);
  expect(resolvedStyle(screen.getByTestId('h-bar').props.style)).toMatchObject({
    paddingLeft: 12,
    paddingRight: 12,
    gap: 2,
  });
  expect(resolvedStyle(screen.getByTestId('h-actions').props.style).gap).toBe(2);
  expect(resolvedStyle(screen.getByTestId('navigation-action').props.style).height).toBe(44);
});
