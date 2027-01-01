import React from 'react';
import { OverlayRoot } from '../overlay';
import { SurfaceLevelProvider, useSurfaceFill } from '../styles/surface-levels';
import { BloomColorScope } from '../theme/color-scope/ColorScope';
import { useSurfaceLayer } from '../surface/use-surface-layer';
import { resolveButtonPalette } from '../button/shared';
import { contrastRatio } from '../styles/color-contrast';
import { useTheme } from '../theme/use-theme';
import { BloomScope, useBloomAppearance } from '../appearance';
import { Keyboard, Platform, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { Screen, ScreenScrollView, useScreen } from '../screen';
import { ScreenHostContext, type ScreenContextValue } from '../screen/context';
import { resolvedStyle } from './support/rendered-style';
import { BottomEdgeProvider, useClaimBottomEdge } from '../layout/bottom-edge';
import { AppShellRegionContext } from '../layout/app-shell-region';

function wrap(children: React.ReactNode) {
  return <BloomThemeProvider fonts={false}>{children}</BloomThemeProvider>;
}

it('reserves measured chrome once and preserves consumer content padding', () => {
  const tree = render(
    wrap(
      <Screen scroll="content" testID="screen" header={<View />} bottomBar={<View />}>
        <ScreenScrollView
          testID="scroll"
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 12 }}
        />
      </Screen>,
    ),
  );
  fireEvent(tree.getByTestId('screen-header'), 'layout', {
    nativeEvent: { layout: { height: 70 } },
  });
  fireEvent(tree.getByTestId('screen-bottom'), 'layout', {
    nativeEvent: { layout: { height: 92 } },
  });
  expect(resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle)).toMatchObject({
    paddingTop: 78,
    paddingBottom: 120,
  });
});

it("stacks its own bar on the app's bottom navigation and clears both", () => {
  function Navigation() {
    useClaimBottomEdge(64);
    return null;
  }
  const tree = render(
    wrap(
      <BottomEdgeProvider>
        <Navigation />
        <Screen scroll="content" testID="screen" bottomBar={<View />}>
          <ScreenScrollView testID="scroll" />
        </Screen>
      </BottomEdgeProvider>,
    ),
  );
  fireEvent(tree.getByTestId('screen-bottom'), 'layout', {
    nativeEvent: { layout: { height: 72 } },
  });
  expect(resolvedStyle(tree.getByTestId('screen-bottom').props.style)).toMatchObject({
    position: 'absolute',
    bottom: 64,
  });
  expect(resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle)).toMatchObject({
    paddingBottom: 72 + 64 + 16,
  });
});

it('isolates nested motion contexts and only registers the active scroller', () => {
  const states: Record<string, ScreenContextValue> = {};
  function Probe({ id }: { id: string }) {
    states[id] = useScreen();
    return null;
  }
  const tree = render(
    wrap(
      <Screen scroll="content">
        <Probe id="outer" />
        <ScreenScrollView active={false} />
        <Screen scroll="content">
          <Probe id="inner" />
          <ScreenScrollView />
        </Screen>
      </Screen>,
    ),
  );
  expect(states.outer!.activeScrollerId.value).toBeNull();
  expect(states.inner!.activeScrollerId.value).not.toBeNull();
  expect(states.outer!.collapseProgress).not.toBe(states.inner!.collapseProgress);
  tree.unmount();
  expect(states.inner!.activeScrollerId.value).toBeNull();
});

it('keeps pending restored content laid out and forwards the scroll ref', () => {
  const ref = React.createRef<React.ComponentRef<typeof import('react-native').ScrollView>>();
  const tree = render(
    wrap(
      <Screen scroll="content">
        <ScreenScrollView
          ref={ref}
          testID="restored"
          restoration={{ onScroll: jest.fn(), restorePending: true }}
          style={{ flex: 1 }}
        />
      </Screen>,
    ),
  );
  expect(resolvedStyle(tree.getByTestId('restored').props.style)).toMatchObject({
    opacity: 0,
    flex: 1,
  });
  expect(resolvedStyle(tree.getByTestId('restored').props.style).display).toBeUndefined();
});

it('seeds custom chrome footprints before any layout and positions a standalone action', () => {
  const tree = render(
    wrap(
      <Screen
        scroll="content"
        testID="screen"
        header={<View />}
        primaryAction={<View testID="action" />}
        headerHeight={88}
        bottomBarHeight={96}
      >
        <ScreenScrollView testID="scroll" />
      </Screen>,
    ),
  );
  expect(resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle)).toMatchObject({
    paddingTop: 88,
    paddingBottom: 112,
  });
  expect(tree.getByTestId('action')).toBeTruthy();
});

it('deactivates all retained screen scroll writers at the scope boundary', () => {
  let state: ScreenContextValue | undefined;
  function Probe() {
    state = useScreen();
    return null;
  }
  const ui = (active: boolean) =>
    wrap(
      <Screen scroll="content" active={active}>
        <Probe />
        <ScreenScrollView />
      </Screen>,
    );
  const tree = render(ui(true));
  expect(state?.activeScrollerId.value).not.toBeNull();
  tree.rerender(ui(false));
  expect(state?.activeScrollerId.value).toBeNull();
  tree.rerender(ui(true));
  expect(state?.activeScrollerId.value).not.toBeNull();
});

const KEYBOARD_SHOWN = { endCoordinates: { screenX: 0, screenY: 500, width: 400, height: 300 } };

it('removes bottom chrome and its reserved footprint while the keyboard is visible', () => {
  const handlers: Record<string, (event?: unknown) => void> = {};
  const originalOS = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  const originalListener = Keyboard.addListener;
  Keyboard.addListener = (name, callback) => {
    handlers[name] = callback as (event?: unknown) => void;
    return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
  };
  try {
    const tree = render(
      wrap(
        <Screen
          scroll="content"
          testID="screen"
          primaryAction={<View testID="action" />}
          bottomBarHeight={96}
        >
          <ScreenScrollView testID="scroll" />
        </Screen>,
      ),
    );
    act(() => handlers.keyboardDidShow?.(KEYBOARD_SHOWN));
    expect(tree.queryByTestId('action')).toBeNull();
    expect(
      resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle).paddingBottom,
    ).toBe(16);
    act(() => handlers.keyboardDidHide?.());
    expect(tree.getByTestId('action')).toBeTruthy();
    expect(
      resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle).paddingBottom,
    ).toBe(112);
    tree.unmount();
  } finally {
    Keyboard.addListener = originalListener;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
  }
});

it('retains a composer and its footprint while the native keyboard is visible', () => {
  const handlers: Record<string, (event?: unknown) => void> = {};
  const originalOS = Platform.OS;
  const originalListener = Keyboard.addListener;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  Keyboard.addListener = (name, callback) => {
    handlers[name] = callback as (event?: unknown) => void;
    return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
  };
  try {
    const tree = render(
      wrap(
        <Screen
          scroll="content"
          bottomBar={<View testID="composer" />}
          bottomBarHeight={96}
          bottomBarKeyboardBehavior="visible"
        >
          <ScreenScrollView testID="scroll" />
        </Screen>,
      ),
    );
    act(() => handlers.keyboardDidShow?.(KEYBOARD_SHOWN));
    expect(tree.getByTestId('composer')).toBeTruthy();
    expect(
      resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle).paddingBottom,
    ).toBe(112);
    tree.unmount();
  } finally {
    Keyboard.addListener = originalListener;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
  }
});

it('inherits shell navigation motion while keeping route offsets local and modal motion isolated', () => {
  const states: Record<string, ScreenContextValue> = {};
  function Probe({ id }: { id: string }) {
    states[id] = useScreen();
    return null;
  }
  render(
    wrap(
      <Screen scroll="content" navigationScope="shared" bottomBar={<View />} bottomBarHeight={96}>
        <Probe id="shell" />
        <Screen scroll="content" active={false}>
          <Probe id="background" />
          <ScreenScrollView />
        </Screen>
        <Screen scroll="content">
          <Probe id="route" />
          <ScreenScrollView />
        </Screen>
        <Screen scroll="content" navigationScope="isolated">
          <Probe id="modal" />
        </Screen>
      </Screen>,
    ),
  );
  expect(states.route!.collapseProgress).toBe(states.shell!.collapseProgress);
  expect(states.route!.scrollY).not.toBe(states.shell!.scrollY);
  expect(states.route!.bottomInset).toBe(112);
  expect(states.modal!.collapseProgress).not.toBe(states.shell!.collapseProgress);
  act(() => {
    states.route!.collapseProgress.value = 1;
  });
  expect(states.shell!.collapseProgress.value).toBe(1);
  expect(states.modal!.collapseProgress.value).toBe(0);
  expect(states.background!.active).toBe(false);
  expect(states.shell!.activeScrollerId.value).not.toBeNull();
});

it('keeps retained shell descendants inactive even if their own active prop defaults to true', () => {
  let route: ScreenContextValue | undefined;
  function Probe() {
    route = useScreen();
    return null;
  }
  render(
    wrap(
      <Screen scroll="content" navigationScope="shared" active={false}>
        <Screen scroll="content">
          <Probe />
          <ScreenScrollView />
        </Screen>
      </Screen>,
    ),
  );
  expect(route?.active).toBe(false);
  expect(route?.activeScrollerId.value).toBeNull();
});

it('starts without inherited bottom clearance when mounted while the native keyboard is open', () => {
  const originalOS = Platform.OS;
  const originalVisible = Keyboard.isVisible;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  Keyboard.isVisible = () => true;
  try {
    const tree = render(
      wrap(
        <Screen
          scroll="content"
          navigationScope="shared"
          bottomBar={<View testID="bar" />}
          bottomBarHeight={96}
        >
          <Screen scroll="content">
            <ScreenScrollView testID="nested-scroll" />
          </Screen>
        </Screen>,
      ),
    );
    expect(tree.queryByTestId('bar')).toBeNull();
    expect(
      resolvedStyle(tree.getByTestId('nested-scroll').props.contentContainerStyle).paddingBottom,
    ).toBe(16);
    tree.unmount();
  } finally {
    Keyboard.isVisible = originalVisible;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
  }
});

it('isolates overlay screen motion from its trigger screen without losing the visual theme', () => {
  const states: Record<string, ScreenContextValue> = {};
  const colors: Record<string, string> = {};
  const sizes: Record<string, string> = {};
  function Probe({ id }: { id: string }) {
    states[id] = useScreen();
    colors[id] = useTheme().colors.background;
    sizes[id] = useBloomAppearance({}, { size: 'md', tone: 'neutral' }).size;
    return null;
  }
  render(
    wrap(
      <BloomScope size="sm">
        <Screen scroll="content" navigationScope="shared" active={false}>
          <Probe id="background" />
          <OverlayRoot>
            <Screen scroll="content">
              <Probe id="overlay" />
            </Screen>
          </OverlayRoot>
        </Screen>
      </BloomScope>,
    ),
  );
  expect(states.overlay!.active).toBe(true);
  expect(colors.overlay).toBe(colors.background);
  expect(sizes.overlay).toBe('sm');
  expect(states.overlay!.collapseProgress).not.toBe(states.background!.collapseProgress);
  act(() => {
    states.overlay!.collapseProgress.value = 1;
  });
  expect(states.background!.collapseProgress.value).toBe(0);
});

it.each(['light', 'dark'] as const)(
  'leaves a painted surface to paint itself on %s screens, with caller overrides preserved',
  (mode) => {
    let inherited: string | undefined;
    function Probe() {
      inherited = useSurfaceFill();
      return null;
    }
    const tree = render(
      <BloomThemeProvider fonts={false} mode={mode}>
        <SurfaceLevelProvider level={1} fill="#334455">
          <Screen scroll="content" testID="screen">
            <Probe />
          </Screen>
          <Screen scroll="content" testID="override" style={{ backgroundColor: '#123456' }} />
        </SurfaceLevelProvider>
        <Screen scroll="content" testID="standalone" />
      </BloomThemeProvider>,
    );
    expect(resolvedStyle(tree.getByTestId('screen').props.style).backgroundColor).toBe(
      'transparent',
    );
    expect(inherited).toBe('#334455');
    expect(resolvedStyle(tree.getByTestId('override').props.style).backgroundColor).toBe('#123456');
    expect(resolvedStyle(tree.getByTestId('standalone').props.style).backgroundColor).toBeTruthy();
  },
);

it('hands the app bottom bar to its scroller under it when it has no bar of its own (native)', () => {
  function Claim() {
    useClaimBottomEdge(80);
    return null;
  }
  const tree = render(
    wrap(
      <BottomEdgeProvider>
        <Claim />
        <AppShellRegionContext.Provider
          value={{
            flow: 'bounded',
            framed: false,
            gutter: 0,
            viewportInset: { top: 0, bottom: 0 },
            bottomReserve: 0,
            underBottomBar: true,
            revealed: false,
            maskColor: '#ffffff',
          }}
        >
          <Screen scroll="content" testID="screen">
            <ScreenScrollView testID="scroll" />
          </Screen>
        </AppShellRegionContext.Provider>
      </BottomEdgeProvider>,
    ),
  );
  expect(resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle)).toMatchObject({
    paddingBottom: 96,
  });
});

it('floats its own floating action over the content, which pads its end clear of it (native)', () => {
  const tree = render(
    wrap(
      <Screen testID="screen" scroll="auto" primaryAction={<View />}>
        <ScreenScrollView testID="scroll" />
      </Screen>,
    ),
  );
  fireEvent(tree.getByTestId('screen-bottom'), 'layout', {
    nativeEvent: { layout: { height: 72 } },
  });
  expect(resolvedStyle(tree.getByTestId('screen-content').props.style).paddingBottom).toBe(0);
  expect(resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle)).toMatchObject({
    paddingBottom: 72 + 16,
  });
});

it.each([
  { placement: 'overlay', own: false, padding: 0 },
  { placement: 'inset', own: false, padding: 110 + 16 },
  { placement: 'overlay', own: true, padding: 110 + 16 },
] as const)(
  'respects the panel footer placement $placement and local bar $own',
  ({ placement, own, padding }) => {
    const tree = render(
      wrap(
        <ScreenHostContext.Provider
          value={{
            active: true,
            bottomBar: <View testID="promo" />,
            bottomBarPlacement: placement,
          }}
        >
          <Screen testID="screen" scroll="auto" bottomBar={own ? <View /> : undefined}>
            <ScreenScrollView testID="scroll" />
          </Screen>
        </ScreenHostContext.Provider>,
      ),
    );
    fireEvent(tree.getByTestId('screen-bottom'), 'layout', {
      nativeEvent: { layout: { height: 110 } },
    });
    expect(tree.getAllByTestId('promo')).toHaveLength(1);
    // Each transparent layer must let content behind the fade receive touches.
    expect(tree.getByTestId('screen-bottom').props.pointerEvents).toBe('box-none');
    const footer = tree.getByTestId('screen-bottom');
    let ancestor = tree.getByTestId('promo').parent;
    while (ancestor && ancestor !== footer) {
      if (typeof ancestor.type === 'string') {
        expect(ancestor.props.pointerEvents).toBe('box-none');
      }
      ancestor = ancestor.parent;
    }
    expect(ancestor).toBe(footer);
    expect(resolvedStyle(tree.getByTestId('screen-content').props.style).paddingBottom).toBe(
      padding,
    );
    if (!padding) {
      expect(resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle)).toMatchObject({
        paddingBottom: 110 + 16,
      });
    }
  },
);

it('floats an overlay bar over an auto screen and hands its height to the scroller (native)', () => {
  const tree = render(
    wrap(
      <Screen testID="screen" scroll="auto" bottomBarPlacement="overlay" bottomBar={<View />}>
        <ScreenScrollView testID="scroll" />
      </Screen>,
    ),
  );
  fireEvent(tree.getByTestId('screen-bottom'), 'layout', {
    nativeEvent: { layout: { height: 72 } },
  });
  expect(resolvedStyle(tree.getByTestId('screen-content').props.style).paddingBottom).toBe(0);
  expect(resolvedStyle(tree.getByTestId('scroll').props.contentContainerStyle)).toMatchObject({
    paddingBottom: 72 + 16,
  });
});

it.each(['light', 'dark'] as const)(
  'publishes the screen painted backing under an opposite %s palette',
  (outer) => {
    const inner = outer === 'light' ? 'dark' : 'light';
    const background = inner === 'dark' ? '#000000' : '#ffffff';
    let actual = '';
    let contrast = 0;
    function Probe() {
      const theme = useTheme();
      actual = useSurfaceFill();
      const layer = useSurfaceLayer();
      const paint = resolveButtonPalette(
        'subtle',
        theme,
        'neutral',
        undefined,
        layer.fill,
        'surface',
      ).rest;
      contrast = contrastRatio(paint.foreground, paint.background);
      return null;
    }
    render(
      <BloomThemeProvider mode={outer} fonts={false}>
        <SurfaceLevelProvider level={1} fill={outer === 'light' ? '#ffffff' : '#000000'}>
          <BloomColorScope mode={inner}>
            <Screen scroll="content" style={{ backgroundColor: background }}>
              <Probe />
            </Screen>
          </BloomColorScope>
        </SurfaceLevelProvider>
      </BloomThemeProvider>,
    );
    expect(actual).toBe(background);
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  },
);

it('defaults to reserving chrome around a native scroll view, its content running under the header', () => {
  // The scroller pads its own content clear of the header: padding the content box ended the
  // scroller at the header's foot, and every row was cut there in a hard line (Mention's Home,
  // Pixel 8a), with nothing under the header for its scroll edge to fade.
  const tree = render(
    wrap(
      <Screen testID="default" header={<View />} bottomBar={<View />}>
        <ScreenScrollView testID="default-list" />
      </Screen>,
    ),
  );
  fireEvent(tree.getByTestId('default-header'), 'layout', {
    nativeEvent: { layout: { height: 70 } },
  });
  fireEvent(tree.getByTestId('default-bottom'), 'layout', {
    nativeEvent: { layout: { height: 92 } },
  });
  expect(resolvedStyle(tree.getByTestId('default-content').props.style)).toMatchObject({
    paddingTop: 0,
    paddingBottom: 108,
  });
  expect(resolvedStyle(tree.getByTestId('default-list').props.contentContainerStyle)).toMatchObject(
    {
      paddingTop: 70,
      paddingBottom: 0,
    },
  );
});

it('pads a native content box clear of the header while no scroller has bound', () => {
  const tree = render(
    wrap(
      <Screen testID="plain" header={<View />}>
        <View />
      </Screen>,
    ),
  );
  fireEvent(tree.getByTestId('plain-header'), 'layout', {
    nativeEvent: { layout: { height: 70 } },
  });
  expect(resolvedStyle(tree.getByTestId('plain-content').props.style)).toMatchObject({
    paddingTop: 70,
  });
});

it('keeps its root a native parent so the header slot can overflow it', () => {
  // A floating header's scroll-edge fade runs past the header's own box. A
  // collapsable root let Fabric hoist the header slot into react-native-screens'
  // Screen, which clips each child to its bounds on Android: the fade stopped
  // half-opaque at the header's foot (Mention Videos, Pixel 8a).
  const tree = render(
    wrap(
      <Screen testID="screen" headerPlacement="overlay" header={<View />}>
        <View />
      </Screen>,
    ),
  );
  const root = tree.getByTestId('screen');
  expect(root.props.collapsable).toBe(false);
  expect(root).toContainElement(tree.getByTestId('screen-header'));
});
