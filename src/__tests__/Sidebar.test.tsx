import type { ReactTestInstance } from 'react-test-renderer';
import {
  SurfaceLevelProvider,
  useSurfaceFill,
  useSurfaceLevelValue,
} from '../styles/surface-levels';
import React from 'react';
import { Linking, Pressable, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { buildTheme } from '../theme/build-theme';
import { APP_COLOR_NAMES } from '../theme/color-presets';
import { parseRgba } from '../theme/color-utils';
import {
  RiComputerLine,
  RiHomeFill,
  RiHomeLine,
  RiKanbanView2,
  RiSearchLine,
  RiSettings4Line,
} from '../icons/remix';
import {
  Sidebar,
  SidebarFolder,
  SidebarItem,
  SidebarModeSwitcher,
  SIDEBAR_METRICS,
} from '../sidebar';
import { resolveSidebarPalette } from '../sidebar/palette';
import type { SidebarMode, SidebarNavItem, SidebarTree } from '../sidebar';
import { pressHost } from './support/press-host';
import { resolvedStyle } from './support/rendered-style';

const ITEMS: SidebarNavItem[] = [
  { key: 'home', label: 'Home', icon: RiHomeLine, href: '/home', badge: 152 },
  { key: 'board', label: 'Project board', icon: RiKanbanView2, href: '/board' },
];

function renderIn(ui: React.ReactElement, mode: 'light' | 'dark' = 'light') {
  return render(
    <BloomThemeProvider mode={mode} colorPreset="teal">
      {ui}
    </BloomThemeProvider>,
  );
}

describe('Sidebar', () => {
  it.each(['panel', 'rail'] as const)(
    'forwards secondary long press in the %s variant without navigating',
    (variant) => {
      const onPress = jest.fn();
      const onLongPress = jest.fn();
      const screen = renderIn(
        <Sidebar
          variant={variant}
          items={[{ key: 'folder', label: 'Folder', icon: RiHomeLine, onPress, onLongPress }]}
        />,
      );
      fireEvent(screen.getByLabelText('Folder'), 'longPress');
      expect(onLongPress).toHaveBeenCalledTimes(1);
      expect(onPress).not.toHaveBeenCalled();
    },
  );

  it('uses canonical surfaces and paired selected colours in every preset and mode', () => {
    const luminance = (color: string) => {
      const rgba = parseRgba(color)!;
      const linear = [rgba.r, rgba.g, rgba.b].map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
    };
    for (const preset of APP_COLOR_NAMES)
      for (const mode of ['light', 'dark'] as const) {
        const theme = buildTheme(preset, mode);
        const palette = resolveSidebarPalette(theme);
        expect(palette.panel).toBe(theme.colors.backgroundSecondary);
        expect(palette.panelBorder).toBe(theme.colors.borderLight);
        expect(palette.selected).toBe(theme.colors.primary);
        expect(palette.selectedForeground).toBe(theme.colors.primaryForeground);
        expect(palette.badgePrimary).toBe(theme.colors.secondary);
        expect(palette.badgePrimaryForeground).toBe(theme.colors.secondaryForeground);
        expect(palette.avatar.pink).toEqual({
          background: theme.colors.tertiarySubtle,
          foreground: theme.colors.tertiarySubtleForeground,
        });
        for (const [fill, foreground] of [
          [palette.selected, palette.selectedForeground],
          [palette.badgePrimary, palette.badgePrimaryForeground],
        ]) {
          const a = luminance(fill!);
          const b = luminance(foreground!);
          expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
        }
      }
  });

  it('keeps the floating panel geometry and tokens', () => {
    const screen = renderIn(<Sidebar testID="sb" items={ITEMS} selected="home" />, 'dark');
    const { colors } = buildTheme('teal', 'dark');
    const panel = resolvedStyle(screen.getByTestId('sb').props.style);
    expect(panel).toMatchObject({
      height: '100%',
      flexShrink: 0,
      borderRadius: 28,
      borderWidth: 1,
      backgroundColor: 'transparent',
      borderColor: colors.borderLight,
    });
    expect(panel.paddingHorizontal).toBeUndefined();
    // Chrome fills the viewport; its content owns the inset instead of clipping fades.
    expect(resolvedStyle(screen.getByTestId('sb-fixed-header').props.style)).toMatchObject({
      paddingTop: 12,
      paddingLeft: 12,
      paddingRight: 12,
    });
    expect(resolvedStyle(screen.getByTestId('sb-main-region').props.style)).toMatchObject({
      paddingLeft: 12,
      paddingRight: 12,
    });
    expect(resolvedStyle(screen.getByTestId('sb-sticky-footer').props.style)).toMatchObject({
      paddingBottom: 12,
      paddingLeft: 12,
      paddingRight: 12,
    });
  });

  it('surface="plain" drops the panel chrome', () => {
    const screen = renderIn(<Sidebar testID="sb" surface="plain" mobile items={ITEMS} />);
    const panel = resolvedStyle(screen.getByTestId('sb').props.style);
    expect(panel.borderWidth).toBeUndefined();
    expect(panel.borderRadius).toBeUndefined();
  });

  it('surface="docked" squares the corners and spends its edge on the ONE hairline facing the content', () => {
    const screen = renderIn(<Sidebar testID="sb" surface="docked" items={ITEMS} />);
    const panel = resolvedStyle(screen.getByTestId('sb').props.style);
    expect(panel.borderRadius).toBeUndefined();
    expect(panel.borderWidth).toBeUndefined();
    expect(panel.boxShadow).toBeUndefined();
    const light = resolveSidebarPalette(buildTheme('teal', 'light'));
    expect(panel.height).toBe('100%');
    expect(panel.flexShrink).toBe(0);
    // The END edge, so the hairline faces the content in either direction.
    expect(panel.borderEndWidth).toBe(1);
    expect(panel.borderRightWidth).toBeUndefined();
    expect(panel.backgroundColor).toBe('transparent');
    // Docked chrome uses the shared hairline against the panel surface.
    expect(panel.borderEndColor).toBe(light.dockedEdge);
    expect(panel.borderEndColor).not.toBe(light.panelBorder);
  });

  it('size drives the row, the glyph and the panel together — and the collapsed width is the square plus the panel', () => {
    for (const [size, expected] of [
      [
        'sm',
        {
          padding: 6,
          icon: 18,
          square: 30,
          minHeight: 26,
          rowFloor: 30,
          paddingVertical: 4,
          collapsed: 46,
          expanded: 232,
        },
      ],
      [
        'md',
        {
          padding: 9,
          icon: 22,
          square: 40,
          minHeight: 40,
          rowFloor: 40,
          paddingVertical: 9,
          collapsed: 56,
          expanded: 260,
        },
      ],
      [
        'lg',
        {
          padding: 10,
          icon: 24,
          square: 44,
          minHeight: 46,
          rowFloor: 46,
          paddingVertical: 10,
          collapsed: 60,
          expanded: 300,
        },
      ],
    ] as const) {
      const metrics = SIDEBAR_METRICS[size];
      expect(metrics.row.padding).toBe(expected.padding);
      expect(metrics.row.paddingVertical).toBe(expected.paddingVertical);
      expect(metrics.row.icon).toBe(expected.icon);
      expect(metrics.row.square).toBe(expected.square);
      expect(metrics.row.minHeight).toBe(expected.minHeight);
      expect(metrics.expanded).toBe(expected.expanded);
      // The rail is the square plus the panel's own collapsed padding and border.
      expect(metrics.collapsed).toBe(expected.square + metrics.collapsedPaddingX * 2 + 2);
      expect(metrics.collapsed).toBe(expected.collapsed);

      const screen = renderIn(<Sidebar testID="sb" size={size} items={ITEMS} />);
      const row = resolvedStyle(screen.getByTestId('sidebar-item-home').props.style);
      expect(row.paddingLeft).toBe(expected.padding);
      // Expanded, the content floor is independent of the collapsed square
      // and remains a minimum so larger system fonts can grow the row.
      expect(row.minHeight).toBe(expected.rowFloor);
      expect(row.paddingTop).toBe(expected.paddingVertical);
      expect(row.paddingBottom).toBe(expected.paddingVertical);
      expect(row.height).toBeUndefined();
      screen.unmount();
    }
  });

  it('a standalone row takes its own size, and the collapsed square follows it', () => {
    const screen = renderIn(
      <SidebarItem testID="row" icon={RiHomeLine} label="Home" size="lg" collapsed />,
    );
    expect(resolvedStyle(screen.getByTestId('row').props.style)).toMatchObject({
      width: 44,
      height: 44,
      paddingLeft: 10,
      paddingRight: 10,
    });
  });

  it('moves one decorative selection without moving the destination links', () => {
    const choose = jest.fn();
    const sidebar = (selected: string) => (
      <BloomThemeProvider mode="dark" colorPreset="teal">
        <Sidebar items={ITEMS} selected={selected} onNavigate={choose} />
      </BloomThemeProvider>
    );
    const screen = render(sidebar('home'));
    const home = screen.getByTestId('sidebar-item-home');
    const board = screen.getByTestId('sidebar-item-board');
    expect(screen.queryByTestId('sidebar-selection', { includeHiddenElements: true })).toBeNull();
    const selected = resolvedStyle(home.props.style).backgroundColor;
    fireEvent(home, 'layout', {
      nativeEvent: { layout: { x: 4, y: 0, width: 212, height: 52 } },
    });
    fireEvent(board, 'layout', {
      nativeEvent: { layout: { x: 4, y: 56, width: 212, height: 40 } },
    });
    const marker = screen.getByTestId('sidebar-selection', { includeHiddenElements: true });
    expect(marker.props.pointerEvents).toBe('none');
    expect(resolvedStyle(marker.props.style).backgroundColor).toEqual(selected);
    expect(resolvedStyle(home.props.style).backgroundColor).toBe('transparent');
    fireEvent.press(board);
    expect(choose).toHaveBeenCalledWith(ITEMS[1]);
    screen.rerender(sidebar('board'));
    expect(screen.getByTestId('sidebar-selection', { includeHiddenElements: true })).toBe(marker);
    expect(screen.getByTestId('sidebar-item-board')).toBe(board);
    expect(board.props.accessibilityState.selected).toBe(true);
    expect(home.props.accessibilityState.selected).toBe(false);
    screen.rerender(sidebar('missing'));
    expect(screen.queryByTestId('sidebar-selection', { includeHiddenElements: true })).toBeNull();
  });

  it('keeps a pinned selection out of the scrolling destination group', () => {
    const screen = renderIn(
      <Sidebar items={ITEMS.slice(0, 1)} secondaryItems={ITEMS.slice(1)} selected="board" />,
    );
    for (const key of ['home', 'board']) {
      fireEvent(screen.getByTestId(`sidebar-item-${key}`), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 200, height: 44 } },
      });
    }
    expect(
      screen.getByTestId('sidebar-secondary-selection', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByTestId('sidebar-selection', { includeHiddenElements: true })).toBeNull();
  });

  it('selected row: named link with selected state, a solid pill and no ring', () => {
    const screen = renderIn(<Sidebar items={ITEMS} selected="home" />);
    const home = screen.getByTestId('sidebar-item-home');
    expect(home.props.role).toBe('link');
    expect(home.props.accessibilityLabel).toBe('Home');
    expect(home.props.accessibilityState).toEqual({ selected: true });
    const style = resolvedStyle(home.props.style);
    expect(style).toMatchObject({ paddingLeft: 9, paddingRight: 9, borderRadius: 9999 });
    expect(style.boxShadow).toBeUndefined();
    expect(screen.getByTestId('sidebar-item-board').props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it('routes href rows through onNavigate, and action rows through their own onPress', () => {
    const onNavigate = jest.fn();
    const onSettings = jest.fn();
    const screen = renderIn(
      <Sidebar
        items={ITEMS}
        secondaryItems={[
          { key: 'settings', label: 'Settings', icon: RiSettings4Line, onPress: onSettings },
        ]}
        onNavigate={onNavigate}
      />,
    );
    pressHost(screen.getByTestId('sidebar-item-board'));
    expect(onNavigate).toHaveBeenCalledWith(ITEMS[1]);
    pressHost(screen.getByTestId('sidebar-item-settings'));
    expect(onSettings).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('the collapse control names its action, reports expanded, and toggles', () => {
    const onCollapsedChange = jest.fn();
    const screen = renderIn(<Sidebar items={ITEMS} onCollapsedChange={onCollapsedChange} />);
    const control = screen.getByTestId('sidebar-collapse');
    expect(control.props.accessibilityLabel).toBe('Collapse sidebar');
    expect(control.props['aria-expanded']).toBe(true);
    pressHost(control);
    expect(onCollapsedChange).toHaveBeenCalledWith(true);
    const collapsed = screen.getByTestId('sidebar-collapse');
    expect(collapsed.props.accessibilityLabel).toBe('Expand sidebar');
    expect(collapsed.props['aria-expanded']).toBe(false);
  });

  it.each([false, true])('reuses one PageHeader for contextual controls (mobile=%s)', (mobile) => {
    const close = jest.fn();
    const cancel = jest.fn();
    const logo = { icon: <Text>Mark</Text>, wordmark: 'Brand' };
    const context = {
      title: 'Two selected',
      leading: (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel selection"
          onPress={cancel}
        >
          <Text>Cancel</Text>
        </Pressable>
      ),
      actions: <Text>Selection actions</Text>,
    };
    const ui = (selecting: boolean) => (
      <BloomThemeProvider>
        <Sidebar
          mobile={mobile}
          logo={logo}
          items={ITEMS}
          showSearch={false}
          onClose={close}
          contextualHeader={selecting ? context : undefined}
          toolbar={<Text testID="test-toolbar">Tools</Text>}
        />
      </BloomThemeProvider>
    );
    const screen = render(ui(false));
    const header = screen.getByTestId('sidebar-header');
    const bar = screen.getByTestId('sidebar-header-bar');
    const control = screen.getByTestId('sidebar-header-control');
    const height =
      resolvedStyle(bar.props.style).height ?? resolvedStyle(bar.props.style).minHeight;
    expect(isInside(screen.getByTestId('sidebar-logo'), header)).toBe(true);
    expect(isInside(screen.getByTestId('test-toolbar'), header)).toBe(false);
    expect(resolvedStyle(control.props.style).insetInlineStart).toBe(mobile ? 0 : '100%');

    screen.rerender(ui(true));
    expect(screen.getByTestId('sidebar-header')).toBe(header);
    expect(screen.getByTestId('sidebar-header-bar')).toBe(bar);
    expect(resolvedStyle(bar.props.style).height ?? resolvedStyle(bar.props.style).minHeight).toBe(
      height,
    );
    expect(screen.queryByTestId('sidebar-logo')).toBeNull();
    expect(isInside(screen.getByRole('heading', { name: 'Two selected' }), header)).toBe(true);
    expect(isInside(screen.getByText('Selection actions'), header)).toBe(true);
    expect(isInside(screen.getByTestId('test-toolbar'), header)).toBe(false);
    expect(screen.getByTestId('sidebar-header-control')).toBe(control);
    expect(resolvedStyle(control.props.style)).toMatchObject({
      insetInlineStart: 0,
      top: 0,
      width: mobile ? 44 : 32,
      transform: [{ translateX: 0 }],
    });
    expect(resolvedStyle(screen.getByTestId('sidebar-header-start').props.style)).toMatchObject({
      insetInlineEnd: 0,
      top: 0,
    });
    pressHost(screen.getByLabelText('Cancel selection'));
    expect(cancel).toHaveBeenCalledTimes(1);
    screen.rerender(ui(false));
    expect(resolvedStyle(control.props.style).insetInlineStart).toBe(mobile ? 0 : '100%');
    if (mobile) {
      screen.rerender(ui(true));
      pressHost(screen.getByTestId('sidebar-close'));
      expect(close).toHaveBeenCalledTimes(1);
      screen.rerender(ui(false));
    } else {
      screen.rerender(ui(true));
      pressHost(screen.getByTestId('sidebar-collapse'));
      expect(screen.getByTestId('sidebar-collapse').props.accessibilityLabel).toBe(
        'Expand sidebar',
      );
    }
    expect(screen.queryByText('Two selected')).toBeNull();
    expect(screen.getByTestId('sidebar-logo')).toBeTruthy();
  });

  it.each([false, true])(
    'an empty header has no phantom account gap (collapsed=%s)',
    (collapsed) => {
      const screen = renderIn(
        <Sidebar collapsed={collapsed} showSearch={false} showThemeToggle={false} />,
      );
      expect(resolvedStyle(screen.getByTestId('sidebar-header').props.style).height).toBe(32);
    },
  );

  it.each([false, true])('preserves the account header endpoints (collapsed=%s)', (collapsed) => {
    const screen = renderIn(<Sidebar collapsed={collapsed} account={{ name: 'Alex' }} />);
    expect(resolvedStyle(screen.getByTestId('sidebar-header').props.style).height).toBe(
      collapsed ? 64 : 32,
    );
    expect(resolvedStyle(screen.getByTestId('sidebar-header-control').props.style)).toMatchObject({
      top: 0,
      width: collapsed ? 40 : 32,
    });
    expect(resolvedStyle(screen.getByTestId('sidebar-theme-morph').props.style).height).toBe(
      collapsed ? 36 : 40,
    );
  });

  it.each([false, true])(
    'keeps the badge when collapsed, over the icon and capped at 99+ (collapsed=%s)',
    (collapsed) => {
      const screen = renderIn(<Sidebar collapsed={collapsed} items={ITEMS} selected="home" />);
      // Hidden from assistive tech, so the default queries can't see it.
      const hidden = { includeHiddenElements: true };
      expect(screen.queryByTestId('sidebar-item-home-collapsed-badge')).toBeNull();
      const overlay = screen.getByTestId('sidebar-item-home-collapsed-badge', hidden);
      // The overlay fades in with the collapse and never reaches assistive tech —
      // the expanded slot already carries the count.
      expect(resolvedStyle(overlay.props.style)).toMatchObject({
        position: 'absolute',
        opacity: collapsed ? 1 : 0,
      });
      expect(overlay.props['aria-hidden']).toBe(true);
      expect(overlay.props.accessibilityElementsHidden).toBe(true);
      expect(screen.getByText('99+', hidden)).toBeTruthy();
      expect(screen.getByText('152', hidden)).toBeTruthy();
      expect(screen.queryByTestId('sidebar-item-board-collapsed-badge', hidden)).toBeNull();
    },
  );

  it('honours showSearch=false in the plain mobile drawer and keeps dismissal reachable', () => {
    const onClose = jest.fn();
    const screen = renderIn(
      <Sidebar surface="plain" mobile showSearch={false} items={ITEMS} onClose={onClose} />,
    );
    expect(screen.queryByLabelText('Search')).toBeNull();
    expect(screen.queryByLabelText('Filter navigation')).toBeNull();
    pressHost(screen.getByLabelText('Close sidebar'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('mobile shows a close button and never collapses', () => {
    const onClose = jest.fn();
    const screen = renderIn(<Sidebar mobile defaultCollapsed items={ITEMS} onClose={onClose} />);
    expect(screen.queryByTestId('sidebar-collapse')).toBeNull();
    pressHost(screen.getByTestId('sidebar-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('quick search filters the rows and shows "No results" when nothing matches', () => {
    const screen = renderIn(<Sidebar items={ITEMS} />);
    pressHost(screen.getByTestId('sidebar-search'));
    const input = screen.getByTestId('sidebar-search-input');
    fireEvent.changeText(input, 'proj');
    expect(screen.queryByTestId('sidebar-item-home')).toBeNull();
    expect(screen.getByTestId('sidebar-item-board')).toBeTruthy();
    fireEvent.changeText(input, 'zzz');
    expect(screen.getByText('No results')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Clear navigation search'));
    expect(screen.getByTestId('sidebar-search')).toBeTruthy();
    expect(screen.getByTestId('sidebar-item-home')).toBeTruthy();
  });
});

const MODES: SidebarMode[] = [
  { key: 'search', label: 'Search', icon: RiSearchLine, shortcut: '⌥⌃1' },
  { key: 'computer', label: 'Computer', icon: RiComputerLine, shortcut: '⌥⌃2' },
];

describe('SidebarModeSwitcher', () => {
  it('composes a 28px FrostedIconButton toggle with stable name and second-mode icon', () => {
    const onValueChange = jest.fn();
    const props = {
      modes: MODES,
      onValueChange,
      presentation: 'toggle' as const,
      accessibilityLabel: 'Computer mode',
      testID: 'compact',
    };
    const screen = renderIn(<SidebarModeSwitcher {...props} value="search" />);
    const button = screen.getByTestId('compact');
    expect(button.props['aria-pressed']).toBe(false);
    expect(button.props.accessibilityLabel).toBe('Computer mode');
    expect(resolvedStyle(button.props.style)).toMatchObject({ width: 28, height: 28 });
    pressHost(button);
    expect(onValueChange).toHaveBeenLastCalledWith('computer');
    screen.rerender(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <SidebarModeSwitcher {...props} value="computer" />
      </BloomThemeProvider>,
    );
    expect(screen.getByTestId('compact').props['aria-pressed']).toBe(true);
    expect(screen.getByTestId('compact').props.accessibilityLabel).toBe('Computer mode');
    pressHost(screen.getByTestId('compact'));
    expect(onValueChange).toHaveBeenLastCalledWith('search');
  });
  it('keeps the segmented control when toggle presentation has more than two modes', () => {
    const screen = renderIn(
      <SidebarModeSwitcher
        modes={[...MODES, { key: 'home', label: 'Home', icon: RiHomeLine }]}
        presentation="toggle"
        value="search"
        onValueChange={() => {}}
        testID="modes"
      />,
    );
    expect(screen.getByTestId('modes').props.role).toBe('radiogroup');
  });

  it('is a named radio group: one checked radio per mode, pressing reports its key', () => {
    const onValueChange = jest.fn();
    const screen = renderIn(
      <SidebarModeSwitcher
        testID="modes"
        modes={MODES}
        value="search"
        onValueChange={onValueChange}
        accessibilityLabel="Sidebar mode"
      />,
    );
    const group = screen.getByTestId('modes');
    expect(group.props.role).toBe('radiogroup');
    expect(group.props.accessibilityLabel).toBe('Sidebar mode');
    const search = screen.getByTestId('modes-search');
    const computer = screen.getByTestId('modes-computer');
    expect(search.props.role).toBe('radio');
    expect(search.props['aria-checked']).toBe(true);
    expect(computer.props['aria-checked']).toBe(false);
    expect(computer.props.accessibilityLabel).toBe('Computer');
    pressHost(computer);
    expect(onValueChange).toHaveBeenCalledWith('computer');
  });

  it('keeps the track geometry: p4, 32px rows 4 apart, a 32px thumb on the tertiary track', () => {
    const screen = renderIn(
      <SidebarModeSwitcher
        testID="modes"
        modes={MODES}
        value="computer"
        onValueChange={() => {}}
      />,
      'dark',
    );
    const { colors } = buildTheme('teal', 'dark');
    expect(resolvedStyle(screen.getByTestId('modes').props.style)).toMatchObject({
      padding: 4,
      gap: 4,
      borderRadius: 20,
      backgroundColor: colors.backgroundTertiary,
    });
    expect(resolvedStyle(screen.getByTestId('modes-computer').props.style)).toMatchObject({
      height: 32,
    });
    expect(
      resolvedStyle(screen.getByTestId('modes-thumb', { includeHiddenElements: true }).props.style),
    ).toMatchObject({
      height: 32,
      backgroundColor: colors.card,
    });
  });

  it.each([
    ['sm', 30],
    ['md', 40],
    ['lg', 44],
  ] as const)('keeps collapsed %s modes square and inside the panel', (size, square) => {
    const onModeChange = jest.fn();
    const screen = renderIn(
      <Sidebar
        testID="sb"
        size={size}
        collapsed
        modes={MODES}
        mode="computer"
        onModeChange={onModeChange}
      />,
    );
    const track = resolvedStyle(screen.getByTestId('sb-modes').props.style);
    const row = resolvedStyle(screen.getByTestId('sb-modes-computer').props.style);
    const thumb = resolvedStyle(
      screen.getByTestId('sb-modes-thumb', { includeHiddenElements: true }).props.style,
    );
    expect(track).toMatchObject({
      padding: 4,
      alignSelf: 'stretch',
      marginLeft: -4,
      marginRight: -4,
    });
    expect(row).toMatchObject({ height: square, gap: 0 });
    expect(thumb.height).toBe(square);
    const column =
      SIDEBAR_METRICS[size].collapsed - 2 - 2 * SIDEBAR_METRICS[size].collapsedPaddingX;
    const trackWidth = column - (track.marginLeft as number) - (track.marginRight as number);
    expect(trackWidth - 2 * (track.padding as number)).toBe(thumb.height);
    expect(trackWidth).toBeLessThan(SIDEBAR_METRICS[size].collapsed - 2);
    pressHost(screen.getByTestId('sb-modes-search'));
    expect(onModeChange).toHaveBeenCalledWith('search');
  });

  it('renders under the Sidebar header from `modes`, defaulting to the first mode', () => {
    const onModeChange = jest.fn();
    const screen = renderIn(
      <Sidebar testID="sb" items={ITEMS} modes={MODES} onModeChange={onModeChange} />,
    );
    expect(screen.getByTestId('sb-modes-search').props['aria-checked']).toBe(true);
    pressHost(screen.getByTestId('sb-modes-computer'));
    expect(onModeChange).toHaveBeenCalledWith('computer');
  });
});

describe('SidebarItem', () => {
  it('standalone collapsed is the 40px square', () => {
    const screen = renderIn(<SidebarItem testID="row" icon={RiHomeLine} label="Home" collapsed />);
    expect(resolvedStyle(screen.getByTestId('row').props.style)).toMatchObject({ width: 40 });
  });
});

describe('Sidebar tree and plan', () => {
  const TREE: SidebarTree = {
    label: 'Repositories',
    folders: [
      {
        key: 'web',
        label: 'web',
        items: [{ key: 'badge', label: 'pro badge restyle', meta: '2h' }],
      },
      {
        key: 'vibl',
        label: 'vibl coding project',
        defaultOpen: true,
        items: [
          { key: 'landing', label: 'landing page design', meta: '34m' },
          { key: 'coding', label: 'coding scenario', meta: 'now' },
        ],
      },
    ],
  };

  it('lists the tree under its label, opens folders and reports row presses', () => {
    const onTreeItemPress = jest.fn();
    const { getByText, getByLabelText } = renderIn(
      <Sidebar
        tree={TREE}
        selectedTreeItem="coding"
        onTreeItemPress={onTreeItemPress}
        showThemeToggle={false}
      />,
    );
    expect(getByText('Repositories')).toBeTruthy();
    const web = getByLabelText('web');
    expect(web.props['aria-expanded']).toBe(false);
    fireEvent.press(web);
    expect(getByLabelText('web').props['aria-expanded']).toBe(true);
    const coding = getByLabelText('coding scenario, now');
    expect(coding.props.accessibilityState).toMatchObject({ selected: true });
    pressHost(getByLabelText('landing page design, 34m'));
    expect(onTreeItemPress).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'landing' }),
      expect.objectContaining({ key: 'vibl' }),
    );
  });

  it('shows the plan card in place of the team card', () => {
    const onAction = jest.fn();
    const { getByText } = renderIn(
      <Sidebar
        showThemeToggle={false}
        plan={{ name: 'Design team', plan: 'Pro Plan', actionLabel: 'Upgrade', onAction }}
      />,
    );
    expect(getByText('Design team')).toBeTruthy();
    expect(getByText('Pro Plan')).toBeTruthy();
    fireEvent.press(getByText('Upgrade'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('holds a folder open and on its matching rows while a SidebarFolder is forced open', () => {
    const { getByLabelText } = renderIn(<SidebarFolder folder={TREE.folders![0]!} forceOpen />);
    expect(getByLabelText('web').props['aria-expanded']).toBe(true);
  });
});

describe('Sidebar tree sections', () => {
  const SECTIONS: SidebarTree[] = [
    {
      key: 'recent',
      label: 'Recently viewed',
      actions: <Pressable accessibilityLabel="Clear recently viewed" />,
      items: [
        { key: 'loft', label: 'Loft in Gràcia', meta: '2h', href: '/homes/loft' },
        { key: 'flat', label: 'Two-bed flat' },
      ],
    },
    {
      key: 'saved',
      label: 'Saved',
      actions: <Pressable accessibilityLabel="New folder" />,
      folders: [
        { key: 'shortlist', label: 'Shortlist', items: [{ key: 'studio', label: 'Beach studio' }] },
      ],
    },
  ];
  const sidebar = (props: Partial<React.ComponentProps<typeof Sidebar>> = {}) => (
    <Sidebar tree={SECTIONS} showThemeToggle={false} {...props} />
  );

  it("lists the section's own rows directly under its label, before any folder", () => {
    const onPrefetch = jest.fn();
    const onTreeItemPress = jest.fn();
    const tree: SidebarTree = {
      label: 'Recently viewed',
      items: [
        { key: 'loft', label: 'Loft in Gràcia', meta: '2h', href: '/homes/loft', onPrefetch },
      ],
      folders: [{ key: 'old', label: 'Older', items: [{ key: 'x', label: 'Barn' }] }],
    };
    const screen = renderIn(sidebar({ tree, selectedTreeItem: 'loft', onTreeItemPress }));
    const row = screen.getByLabelText('Loft in Gràcia, 2h');
    expect(row.props.accessibilityState).toMatchObject({ selected: true });
    expect(row.props.role).toBe('link');
    // Shared ListItem owns row geometry; its navigation target covers that row.
    expect(
      resolvedStyle(
        typeof row.props.style === 'function'
          ? row.props.style({ pressed: false })
          : row.props.style,
      ),
    ).toMatchObject({
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });
    expect(screen.getByTestId('sidebar-tree-item-loft')).toBeTruthy();
    fireEvent(row, 'focus');
    expect(onPrefetch).toHaveBeenCalledTimes(1);
    const nav = screen.getByLabelText('Recently viewed');
    const order = nav.findAll(
      (node) =>
        node !== nav && typeof node.type === 'string' && node.props.accessibilityLabel != null,
    );
    expect(order.map((node) => node.props.accessibilityLabel)).toEqual([
      'Loft in Gràcia, 2h',
      'Older',
      'Barn',
    ]);
    expect(typeof row.props.onPress).toBe('function');
    fireEvent.press(row, { preventDefault: jest.fn() });
    expect(onPrefetch).toHaveBeenCalled();
    expect(onTreeItemPress).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'loft' }),
      undefined,
    );
  });

  it('draws every section in order, each with its own label and actions', () => {
    const onTreeItemPress = jest.fn();
    const screen = renderIn(sidebar({ onTreeItemPress }));
    expect(screen.getByText('Recently viewed')).toBeTruthy();
    expect(screen.getByText('Saved')).toBeTruthy();
    expect(screen.getByLabelText('Clear recently viewed')).toBeTruthy();
    expect(screen.getByLabelText('New folder')).toBeTruthy();
    const ids = screen.UNSAFE_root.findAll(
      (node) => typeof node.type === 'string' && /^sidebar-section-/.test(node.props.testID ?? ''),
    ).map((node) => node.props.testID);
    expect(ids).toEqual(['sidebar-section-recent', 'sidebar-section-saved']);
    fireEvent.press(screen.getByLabelText('Shortlist'));
    pressHost(screen.getByLabelText('Beach studio'));
    expect(onTreeItemPress).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'studio' }),
      expect.objectContaining({ key: 'shortlist' }),
    );
  });

  it('quick search filters direct rows and folders alike and drops an emptied section', () => {
    const screen = renderIn(sidebar({ searchQuery: 'studio' }));
    expect(screen.queryByText('Recently viewed')).toBeNull();
    expect(screen.queryByLabelText('Loft in Gràcia, 2h')).toBeNull();
    expect(screen.getByLabelText('Shortlist').props['aria-expanded']).toBe(true);
    expect(screen.getByLabelText('Beach studio')).toBeTruthy();
    screen.rerender(
      <BloomThemeProvider mode="light" colorPreset="teal">
        {sidebar({ searchQuery: 'loft' })}
      </BloomThemeProvider>,
    );
    expect(screen.getByLabelText('Loft in Gràcia, 2h')).toBeTruthy();
    expect(screen.queryByLabelText('Two-bed flat')).toBeNull();
    expect(screen.queryByText('Saved')).toBeNull();
    screen.rerender(
      <BloomThemeProvider mode="light" colorPreset="teal">
        {sidebar({ searchQuery: 'nothing like this' })}
      </BloomThemeProvider>,
    );
    expect(screen.getByText('No results')).toBeTruthy();
  });

  it('hides every section while collapsed', () => {
    const screen = renderIn(sidebar({ collapsed: true }));
    expect(screen.queryByText('Recently viewed')).toBeNull();
    expect(screen.queryByText('Saved')).toBeNull();
  });
});

describe('Sidebar variant="rail"', () => {
  it('supports a named icon-only rail without a selected pill', () => {
    const onNavigate = jest.fn();
    const screen = renderIn(
      <Sidebar
        testID="compact"
        variant="rail"
        railWidth={68}
        railLabels="hidden"
        railSelection="icon"
        items={ITEMS}
        selected="home"
        onNavigate={onNavigate}
      />,
    );
    expect(resolvedStyle(screen.getByTestId('compact').props.style).width).toBe(68);
    expect(screen.queryByText('Home')).toBeNull();
    expect(screen.getByLabelText('Home')).toBeTruthy();
    expect(resolvedStyle(screen.getByTestId('sidebar-item-home').props.style).minHeight).toBe(48);
    expect(
      resolvedStyle(screen.getByTestId('sidebar-item-home-indicator').props.style).backgroundColor,
    ).toBe('transparent');
    fireEvent.press(screen.getByLabelText('Home'));
    expect(onNavigate).toHaveBeenCalledWith(ITEMS[0]);
  });

  it.each([0, -20, 40])('bounds a requested rail width of %s to its hit area', (railWidth) => {
    const screen = renderIn(<Sidebar testID="compact" variant="rail" railWidth={railWidth} />);
    expect(resolvedStyle(screen.getByTestId('compact').props.style).width).toBe(64);
  });

  const RAIL: SidebarNavItem[] = [
    {
      key: 'home',
      label: 'Home',
      icon: RiHomeLine,
      activeIcon: RiHomeFill,
      href: '/home',
      badge: 3,
    },
    { key: 'board', label: 'Project board', icon: RiKanbanView2, href: '/board' },
  ];

  it('is the 80px chrome-free rail with navigation only', () => {
    const screen = renderIn(
      <Sidebar
        testID="sb"
        variant="rail"
        items={RAIL}
        secondaryItems={[
          { key: 'settings', label: 'Settings', icon: RiSettings4Line, onPress: () => {} },
        ]}
      />,
    );
    const panel = resolvedStyle(screen.getByTestId('sb').props.style);
    expect(panel).toMatchObject({ width: 80, height: '100%' });
    expect(panel.borderWidth).toBeUndefined();
    expect(screen.queryByTestId('sidebar-search')).toBeNull();
    expect(screen.queryByTestId('sidebar-collapse')).toBeNull();
    expect(screen.getByTestId('sidebar-item-settings')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('selected item: named link, selected state, accent pill and the active glyph', () => {
    const { colors } = buildTheme('teal', 'light');
    const screen = renderIn(<Sidebar variant="rail" items={RAIL} selected="home" />);
    const home = screen.getByTestId('sidebar-item-home');
    expect(home.props.role).toBe('link');
    expect(home.props.accessibilityLabel).toBe('Home');
    expect(home.props.accessibilityState).toEqual({ selected: true });
    expect(resolvedStyle(home.props.style)).toMatchObject({ minHeight: 64, borderRadius: 20 });
    const indicator = screen.getByTestId('sidebar-item-home-indicator');
    expect(resolvedStyle(indicator.props.style)).toMatchObject({
      width: 48,
      height: 32,
      backgroundColor: colors.primary,
    });
    expect(screen.UNSAFE_getByType(RiHomeFill)).toBeTruthy();
    expect(
      resolvedStyle(
        screen.getByTestId('sidebar-item-home-inactive-glyph', { includeHiddenElements: true })
          .props.style,
      ).opacity,
    ).toBe(0);
    expect(
      resolvedStyle(
        screen.getByTestId('sidebar-item-home-active-glyph', { includeHiddenElements: true }).props
          .style,
      ).opacity,
    ).toBe(1);
    expect(
      resolvedStyle(screen.getByTestId('sidebar-item-board-indicator').props.style).backgroundColor,
    ).toBe('transparent');
  });

  it('routes href items through onNavigate', () => {
    const onNavigate = jest.fn();
    const screen = renderIn(<Sidebar variant="rail" items={RAIL} onNavigate={onNavigate} />);
    fireEvent.press(screen.getByTestId('sidebar-item-board'));
    expect(onNavigate).toHaveBeenCalledWith(RAIL[1]);
  });
});

describe('Sidebar logo', () => {
  const Mark = () => <React.Fragment />;

  it('leads the header with the mark and a string wordmark, and moves the account under it', () => {
    const onPress = jest.fn();
    const screen = renderIn(
      <Sidebar
        items={ITEMS}
        logo={{ icon: <Mark />, wordmark: 'Oxy', href: '/', onPress }}
        account={{ name: 'Maya Collins' }}
      />,
    );
    const logo = screen.getByTestId('sidebar-logo');
    expect(logo.props.accessibilityRole).toBe('link');
    expect(logo.props.accessibilityLabel).toBe('Oxy');
    expect(resolvedStyle(screen.getByTestId('sidebar-logo-icon').props.style)).toMatchObject({
      width: 44,
      height: 36,
    });
    expect(screen.getByText('Oxy')).toBeTruthy();
    expect(screen.getByTestId('sidebar-account')).toBeTruthy();
    pressHost(logo);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is decoration without href or onPress', () => {
    const screen = renderIn(<Sidebar items={ITEMS} logo={{ wordmark: 'Oxy' }} />);
    const logo = screen.getByTestId('sidebar-logo');
    expect(logo.props.role).toBe('img');
    expect(logo.props.accessibilityLabel).toBe('Oxy');
    expect(logo.props.focusable).toBe(false);
  });

  it('opens the href through native navigation when there is no router callback', () => {
    const openURL = jest.mocked(Linking.openURL);
    openURL.mockClear();
    const screen = renderIn(
      <Sidebar items={ITEMS} logo={{ wordmark: 'Oxy', href: 'https://oxy.so' }} />,
    );
    pressHost(screen.getByTestId('sidebar-logo'));
    expect(openURL).toHaveBeenCalledWith('https://oxy.so');
  });

  it('the rail shows the mark only', () => {
    const screen = renderIn(
      <Sidebar
        variant="rail"
        items={ITEMS}
        logo={{ icon: <Mark />, wordmark: 'Oxy', accessibilityLabel: 'Oxy home' }}
      />,
    );
    expect(screen.getByTestId('sidebar-logo-icon')).toBeTruthy();
    expect(screen.queryByText('Oxy')).toBeNull();
    expect(screen.getByTestId('sidebar-logo').props.accessibilityLabel).toBe('Oxy home');
  });
});

describe('Sidebar application tree', () => {
  it('uses controlled search to filter real tree data and reports edits', () => {
    const changed = jest.fn();
    const screen = renderIn(
      <Sidebar
        searchQuery="older"
        onSearchQueryChange={changed}
        tree={{
          label: 'History',
          folders: [
            {
              key: 'all',
              label: 'Chats',
              items: [
                { key: 'old', label: 'Older chat' },
                { key: 'new', label: 'Newest chat' },
              ],
            },
          ],
        }}
      />,
    );
    expect(screen.getByLabelText('Older chat')).toBeTruthy();
    expect(screen.queryByLabelText('Newest chat')).toBeNull();
    pressHost(screen.getByTestId('sidebar-search'));
    fireEvent.changeText(screen.getByTestId('sidebar-search-input'), 'newest');
    expect(changed).toHaveBeenCalledWith('newest');
  });
  it('keeps actions separate from selection and forwards prefetch/long press and controlled disclosure', () => {
    const select = jest.fn(),
      prefetch = jest.fn(),
      action = jest.fn(),
      expand = jest.fn(),
      longPress = jest.fn();
    const folder = {
      key: 'project',
      label: 'Project',
      open: true,
      onOpenChange: expand,
      actions: (
        <Pressable accessibilityLabel="Edit project" onPress={action}>
          <Text>Edit</Text>
        </Pressable>
      ),
      items: [
        {
          key: 'chat',
          label: 'Chat',
          onPrefetch: prefetch,
          onLongPress: longPress,
          actions: (
            <Pressable accessibilityLabel="Chat actions" onPress={action}>
              <Text>More</Text>
            </Pressable>
          ),
        },
      ],
    };
    const screen = renderIn(<SidebarFolder folder={folder} onItemPress={select} />);
    expect(prefetch).not.toHaveBeenCalled();
    fireEvent(screen.getByLabelText('Chat'), 'longPress');
    expect(longPress).toHaveBeenCalledTimes(1);
    pressHost(screen.getByLabelText('Chat actions'));
    expect(action).toHaveBeenCalledTimes(1);
    expect(select).not.toHaveBeenCalled();
    pressHost(screen.getByLabelText('Chat'));
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledTimes(1);
    pressHost(screen.getByLabelText('Project'));
    expect(expand).toHaveBeenCalledWith(false);
  });
});

const isInside = (node: { parent: unknown } | null, ancestor: unknown) => {
  for (
    let parent = node?.parent as { parent: unknown } | null;
    parent;
    parent = parent.parent as never
  )
    if (parent === ancestor) return true;
  return false;
};

it('centers only the rail main group, keeping its footer outside the flexible region', () => {
  const tree = renderIn(
    <Sidebar
      variant="rail"
      testID="aligned"
      contentAlignment="center"
      items={ITEMS}
      footer={<Text>Account</Text>}
    />,
  );
  const region = tree.getByTestId('aligned-main-region');
  const footer = tree.getByTestId('aligned-footer');
  expect(resolvedStyle(region.props.style)).toMatchObject({
    flexGrow: 1,
    justifyContent: 'center',
  });
  expect(resolvedStyle(footer.props.style).flexShrink).toBe(0);
  expect(isInside(footer, region)).toBe(false);
});

describe('panel arrangement', () => {
  const logo = { icon: <Text>Mark</Text>, accessibilityLabel: 'Brand' };
  const primaryAction = { label: 'New', icon: RiHomeLine, onPress: () => {} };
  const mount = (props: Partial<React.ComponentProps<typeof Sidebar>>) =>
    renderIn(
      <Sidebar
        testID="aligned"
        items={ITEMS}
        logo={logo}
        primaryAction={primaryAction}
        footer={<Text>Account</Text>}
        {...props}
      />,
    );
  /** The block centred in the room above the footer: the destinations' parent. */
  const group = (tree: ReturnType<typeof mount>) =>
    tree.getByTestId('aligned-main-region').parent as ReactTestInstance;

  it('pins the logo and the primary action by default and centres nothing', () => {
    const tree = mount({});
    const region = tree.getByTestId('aligned-main-region');
    expect(resolvedStyle(region.props.style).justifyContent).toBeUndefined();
    expect(isInside(tree.getByTestId('sidebar-logo'), group(tree))).toBe(false);
    expect(isInside(tree.getByTestId('aligned-primary-action'), group(tree))).toBe(false);
  });

  it('centres the logo, the destinations and the primary action as one group under "center"', () => {
    const tree = mount({ contentAlignment: 'center' });
    const block = group(tree);
    expect(resolvedStyle(block.props.style)).toMatchObject({
      flexGrow: 1,
      justifyContent: 'center',
    });
    expect(isInside(tree.getByTestId('sidebar-logo'), block)).toBe(true);
    expect(isInside(tree.getByTestId('aligned-primary-action'), block)).toBe(true);
    // The controls and the footer stay pinned, outside the group.
    expect(isInside(tree.getByTestId('aligned-footer'), block)).toBe(false);
    expect(isInside(tree.getByTestId('sidebar-header-control'), block)).toBe(false);
  });

  it('places each part on its own: the logo grouped, the primary action pinned', () => {
    const tree = mount({ arrangement: { logo: 'group' } });
    const block = group(tree);
    expect(isInside(tree.getByTestId('sidebar-logo'), block)).toBe(true);
    expect(isInside(tree.getByTestId('aligned-primary-action'), block)).toBe(false);
    expect(isInside(tree.getByTestId('sidebar-header-control'), block)).toBe(false);
  });

  it('lets a part that is given win over the "center" preset', () => {
    const tree = mount({ contentAlignment: 'center', arrangement: { logo: 'top' } });
    const block = group(tree);
    expect(isInside(tree.getByTestId('sidebar-logo'), block)).toBe(false);
    expect(isInside(tree.getByTestId('aligned-primary-action'), block)).toBe(true);
  });

  it('preserves the existing explicit top action unless arrangement overrides it', () => {
    const tree = mount({ contentAlignment: 'center', primaryActionPlacement: 'top' });
    expect(
      isInside(
        tree.getByTestId('aligned-primary-action'),
        tree.getByTestId('aligned-fixed-header'),
      ),
    ).toBe(true);
    const grouped = mount({
      primaryActionPlacement: 'top',
      arrangement: { primaryAction: 'group' },
    });
    expect(isInside(grouped.getByTestId('aligned-primary-action'), group(grouped))).toBe(true);
  });

  it('keeps the destination region mounted when its arrangement changes', () => {
    const ui = (center: boolean) => (
      <BloomThemeProvider mode="light" colorPreset="teal">
        <Sidebar
          testID="aligned"
          items={ITEMS}
          logo={logo}
          primaryAction={primaryAction}
          contentAlignment={center ? 'center' : 'start'}
        />
      </BloomThemeProvider>
    );
    const tree = render(ui(false));
    const region = tree.getByTestId('aligned-main-region');
    tree.rerender(ui(true));
    expect(tree.getByTestId('aligned-main-region')).toBe(region);
    tree.rerender(ui(false));
    expect(tree.getByTestId('aligned-main-region')).toBe(region);
  });
});

function SidebarSurfaceProbe() {
  return (
    <Text testID="sidebar-surface-probe">{`${useSurfaceLevelValue()}:${useSurfaceFill()}`}</Text>
  );
}
it('publishes custom sidebar paint while plain sidebars inherit the enclosing surface', () => {
  for (const surface of ['card', 'plain'] as const) {
    const screen = renderIn(
      <SurfaceLevelProvider level={2} fill="#abcdef">
        <Sidebar
          surface={surface}
          style={surface === 'card' ? { backgroundColor: '#123456' } : undefined}
          footer={<SidebarSurfaceProbe />}
        />
      </SurfaceLevelProvider>,
    );
    expect(screen.getByTestId('sidebar-surface-probe').props.children).toBe(
      // Native paints the custom fill opaque, so it publishes that fill as-is.
      surface === 'card' ? '1:#123456' : '2:#abcdef',
    );
    screen.unmount();
  }
});
