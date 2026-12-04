import { GroupedSection, GroupedSectionItem } from '../grouped-section';
import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import type React from 'react';
import { useState } from 'react';
import { Text as RNText } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { Backdrop } from '../overlay';
import { buildTheme } from '../theme/build-theme';
import { RiSchoolLine, RiSettings6Line, RiToolsFill } from '../icons/remix';
import {
  SettingsModal,
  SettingsServerList,
  SettingsTextField,
  SettingsValueField,
  useSettingsSavedToast,
} from '../settings-modal';
import type { SettingsNavGroup } from '../settings-modal';
import { resolveSettingsPalette } from '../settings-modal/palette';
import { pressHost } from './support/press-host';
import { useSurfaceFill } from '../styles/surface-levels';
import { resolvedStyle } from './support/rendered-style';
import { useDialogControl } from '../dialog/context';
import type { DialogControlProps } from '../dialog/types';
import { mockWindowSize } from './support/window-size';

// The web portal is a react-dom portal (no DOM here); render in place.
jest.mock('../settings-modal/modal-portal', () => ({
  ModalPortal: ({ children }: { children: React.ReactNode }) => children,
}));

const GROUPS: SettingsNavGroup[] = [
  {
    label: 'Settings',
    items: [
      { key: 'general', label: 'General', icon: RiSettings6Line, page: 'general' },
      { key: 'profile', label: 'Profile', icon: RiSchoolLine, page: 'profile' },
      { key: 'billing', label: 'Billing', icon: RiToolsFill },
    ],
  },
];

function SaveButton() {
  const showSaved = useSettingsSavedToast();
  return (
    <RNText testID="save" onPress={showSaved}>
      save
    </RNText>
  );
}

const PAGES = {
  general: { title: 'General', content: <RNText>general body</RNText> },
  profile: { title: 'Profile', content: <SaveButton /> },
};

function renderWithTheme(ui: React.ReactElement, mode: 'light' | 'dark' = 'light') {
  return render(
    <BloomThemeProvider mode={mode} colorPreset="teal">
      {ui}
    </BloomThemeProvider>,
  );
}

function Controlled({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(true);
  return (
    <SettingsModal
      open={open}
      onClose={() => {
        onClose?.();
        setOpen(false);
      }}
      groups={GROUPS}
      pages={PAGES}
      testID="settings"
    />
  );
}

/** The modal's layout comes from the window width; jest's mock window is a 375px phone. */
function setWindow(width: number, height: number) {
  mockWindowSize({ width, height, scale: 1, fontScale: 1 });
}

beforeEach(() => {
  jest.useFakeTimers();
  // Desktop by default — the shell tests pin the regular geometry.
  setWindow(1280, 800);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function flush() {
  act(() => {
    jest.advanceTimersByTime(400);
  });
}

describe('SettingsModal shell', () => {
  it('keeps the regular geometry: 871×614 panel, radius 24, 274 rail with p 10 and a right hairline', () => {
    const { getByTestId } = renderWithTheme(<Controlled />);
    flush();
    const panel = resolvedStyle(getByTestId('settings').props.style);
    expect(panel).toMatchObject({ borderRadius: 24, overflow: 'hidden', flexDirection: 'row' });
    expect(panel.width).toBeLessThanOrEqual(871);
    expect(panel.height).toBeLessThanOrEqual(614);
    const rail = resolvedStyle(getByTestId('settings-rail').props.style);
    expect(rail).toMatchObject({ width: 274, borderRightWidth: 1 });
    const railContent = resolvedStyle(getByTestId('settings-rail').props.contentContainerStyle);
    expect(railContent).toMatchObject({ padding: 10, gap: 20 });
    expect(getByTestId('settings-top-toolbar')).toBeTruthy();
  });

  it('composes one shared top toolbar alongside its Screen-owned scroll content', () => {
    const { getByTestId, queryByTestId } = renderWithTheme(<Controlled />);
    flush();
    expect(resolvedStyle(getByTestId('settings-top-toolbar').props.style).paddingTop).toBe(0);
    expect(getByTestId('settings-top-toolbar-title').props['aria-level']).toBe(2);
    expect(getByTestId('settings-top-toolbar-actions')).toBeTruthy();
    expect(getByTestId('settings-top-toolbar-edge-blur')).toBeTruthy();
    expect(queryByTestId('settings-top-toolbar-scrim-gradient')).toBeNull();
    expect(queryByTestId('settings-title-row')).toBeNull();
    expect(queryByTestId('settings-fade')).toBeNull();
    const page = getByTestId('settings-page');
    expect(page.findAllByProps({ testID: 'settings-top-toolbar' })).toHaveLength(0);
    expect(page.props.onScroll).toBeDefined();
    expect(page.props.automaticallyAdjustContentInsets).toBe(false);
  });

  it('names the dialog and its controls, and marks the selected rail row', () => {
    const { getByTestId, getAllByRole } = renderWithTheme(<Controlled />);
    flush();
    expect(getByTestId('settings').props['aria-label']).toBe('Settings');
    expect(getByTestId('settings').props.role).toBe('dialog');
    const general = getByTestId('settings-nav-general');
    expect(general.props.accessibilityLabel).toBe('General');
    expect(general.props.accessibilityState).toMatchObject({ selected: true });
    expect(getByTestId('settings-nav-profile').props.accessibilityState).toMatchObject({
      selected: false,
    });
    expect(getByTestId('settings-close').props.accessibilityLabel).toBe('Close settings');
    // The page's title, and the rail's group labels: headings of their own.
    const headings = getAllByRole('heading');
    expect(headings.find((node) => node.props['aria-level'] === 2)?.props.children).toBe('General');
    expect(headings.filter((node) => node.props['aria-level'] === 3).length).toBeGreaterThan(0);
  });

  /**
   * OxyHQ/Mention#1126: TalkBack and UI Automator saw only the backdrop's
   * "Close" — none of the modal. The centring box spread the removed
   * `StyleSheet.absoluteFillObject`, so on RN 0.85+ it sat in flow at ZERO
   * height; the panel painted outside it, and Android drops every view under a
   * zero-area ancestor from the accessibility tree.
   */
  it('lays the panel out in a box that fills the screen, under a modal root', () => {
    const { getByTestId } = renderWithTheme(<Controlled />);
    flush();
    let node = getByTestId('settings').parent;
    while (node && resolvedStyle(node.props.style).justifyContent !== 'center') node = node.parent;
    expect(resolvedStyle(node?.props.style)).toMatchObject({
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    });
    while (node && node.props.accessibilityViewIsModal === undefined) node = node.parent;
    expect(node?.props.accessibilityViewIsModal).toBe(true);
  });

  it('switches pages from the rail; rows without a page do not navigate', () => {
    const { getByTestId, getByText, queryByText } = renderWithTheme(<Controlled />);
    flush();
    expect(getByText('general body')).toBeTruthy();
    pressHost(getByTestId('settings-nav-profile'));
    expect(queryByText('general body')).toBeNull();
    expect(getByTestId('settings-nav-profile').props.accessibilityState).toMatchObject({
      selected: true,
    });
    // Billing has no page: pressing it leaves Profile selected.
    fireEvent.press(getByTestId('settings-nav-billing'));
    expect(getByTestId('settings-nav-profile').props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it('paints the selected row background/secondary/hover (neutral-200 light)', () => {
    const { getByTestId } = renderWithTheme(<Controlled />);
    flush();
    const theme = buildTheme('teal', 'light');
    const { colors } = theme;
    const row = resolvedStyle(getByTestId('settings-nav-general').props.style);
    expect(row).toMatchObject({
      padding: 8,
      borderRadius: 10,
      gap: 8,
      backgroundColor: colors.backgroundTertiary,
    });
    expect(resolvedStyle(getByTestId('settings-nav-profile').props.style).backgroundColor).toBe(
      'transparent',
    );
  });

  it('starts the native settings transition in the opening commit', () => {
    let control!: DialogControlProps;
    function Imperative() {
      control = useDialogControl();
      return <SettingsModal control={control} groups={GROUPS} pages={PAGES} testID="settings" />;
    }
    const { UNSAFE_getByType } = renderWithTheme(<Imperative />);
    act(() => control.open());
    const backdrop = UNSAFE_getByType((Backdrop as unknown as { type: typeof Backdrop }).type);
    // The Reanimated mock reaches the supplied target synchronously. Do not
    // advance JS frame timers: the native animation owns its first visible frame.
    expect(backdrop.props.progress.value).toBe(1);
    act(() => control.close());
    expect(backdrop.props.progress.value).toBe(0);
  });

  it('requests close from the close button and unmounts once closed', () => {
    const onClose = jest.fn();
    const { getByTestId, queryByTestId } = renderWithTheme(<Controlled onClose={onClose} />);
    flush();
    pressHost(getByTestId('settings-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    flush();
    expect(queryByTestId('settings')).toBeNull();
  });

  it('honours a close requested before the enter frame, and still reopens afterwards', () => {
    const onClose = jest.fn();
    let control!: DialogControlProps;
    function Imperative() {
      control = useDialogControl();
      return (
        <SettingsModal
          control={control}
          onClose={onClose}
          groups={GROUPS}
          pages={PAGES}
          testID="settings"
        />
      );
    }
    const { queryByTestId } = renderWithTheme(<Imperative />);
    // Open and close within the same frame: the enter must not win.
    act(() => control.open());
    expect(queryByTestId('settings')).not.toBeNull();
    act(() => control.close());
    flush();
    expect(queryByTestId('settings')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => control.open());
    flush();
    expect(queryByTestId('settings')).not.toBeNull();
    act(() => control.close());
    flush();
    expect(queryByTestId('settings')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('shows the saved toast when a page reports a save, then hides it', () => {
    const { getByTestId, queryByTestId } = renderWithTheme(<Controlled />);
    flush();
    pressHost(getByTestId('settings-nav-profile'));
    const toast = () =>
      resolvedStyle(getByTestId('settings-saved', { includeHiddenElements: true }).props.style);
    // Hidden, it is not there at all: an invisible "Saved" was in the screen reader's tree.
    expect(queryByTestId('settings-saved', { includeHiddenElements: true })).toBeNull();
    act(() => {
      getByTestId('save').props.onPress();
    });
    expect(toast().opacity).toBe(1);
    // It comes with its row, a polite status the screen reader says as it appears.
    const row = getByTestId('settings-saved', { includeHiddenElements: true }).parent?.parent;
    expect(row?.props).toMatchObject({ role: 'status', accessibilityLiveRegion: 'polite' });
    expect(toast()).toMatchObject({
      borderWidth: 1,
      paddingLeft: 6,
      paddingRight: 10,
      paddingTop: 4,
      gap: 4,
    });
    act(() => {
      jest.advanceTimersByTime(2100);
    });
    expect(queryByTestId('settings-saved', { includeHiddenElements: true })).toBeNull();
  });
});

describe('SettingsModal responsive layout', () => {
  it('lets a full-bleed page own its compact top toolbar and return to section navigation', () => {
    setWindow(375, 812);
    const pages = {
      general: {
        title: 'Catalog',
        fullBleed: true,
        content: ({ onBack, backLabel }: { onBack?: () => void; backLabel: string }) => (
          <>
            <RNText>Catalog top toolbar</RNText>
            <RNText testID="catalog-back" accessibilityLabel={backLabel} onPress={onBack}>
              back
            </RNText>
          </>
        ),
      },
    };
    const { getByTestId, getAllByText, queryByTestId, queryByText } = renderWithTheme(
      <SettingsModal open initialView="page" groups={GROUPS} pages={pages} testID="settings" />,
    );
    flush();
    expect(getAllByText('Catalog top toolbar')).toHaveLength(1);
    expect(queryByTestId('settings-top-toolbar')).toBeNull();
    pressHost(getByTestId('catalog-back'));
    expect(queryByText('Catalog top toolbar')).toBeNull();
    expect(getByTestId('settings-rail')).toBeTruthy();
  });

  it('supplies no section-back action beside the desktop rail and preserves static compact top toolbars', () => {
    const content = jest.fn(
      (_navigation: import('../settings-modal').SettingsModalPageNavigation) => (
        <RNText>catalog body</RNText>
      ),
    );
    const desktop = renderWithTheme(
      <SettingsModal
        open
        groups={GROUPS}
        pages={{ general: { title: 'Catalog', fullBleed: true, content } }}
        testID="settings"
      />,
    );
    flush();
    expect(content.mock.calls[content.mock.calls.length - 1]?.[0]).toMatchObject({
      onBack: undefined,
      backLabel: 'Back',
      closeLabel: 'Close settings',
    });
    expect(desktop.getByTestId('settings-rail')).toBeTruthy();
    desktop.unmount();
    setWindow(375, 812);
    const compact = renderWithTheme(
      <SettingsModal
        open
        initialView="page"
        groups={GROUPS}
        pages={{
          general: { title: 'Catalog', fullBleed: true, content: <RNText>catalog body</RNText> },
        }}
        testID="settings"
      />,
    );
    flush();
    expect(compact.getByLabelText('Back')).toBeTruthy();
  });

  it('narrows the rail and the insets on a medium window', () => {
    setWindow(768, 900);
    const { getByTestId } = renderWithTheme(<Controlled />);
    flush();
    expect(resolvedStyle(getByTestId('settings-rail').props.style)).toMatchObject({ width: 220 });
    expect(getByTestId('settings-top-toolbar')).toBeTruthy();
    // Still a floating panel with the viewport gutter.
    expect(resolvedStyle(getByTestId('settings').props.style)).toMatchObject({
      width: 736,
      borderRadius: 24,
    });
  });

  it('goes full screen on a phone: section list first, then a page with a back button', () => {
    setWindow(375, 812);
    const { getByTestId, getByText, queryByText, queryByTestId } = renderWithTheme(<Controlled />);
    flush();
    const panel = resolvedStyle(getByTestId('settings').props.style);
    expect(panel).toMatchObject({ width: 375, height: 812, borderRadius: 0 });
    // The list: every section, nothing selected, no page body yet, no back button.
    expect(getByTestId('settings-nav-general').props.accessibilityState).toMatchObject({
      selected: false,
    });
    expect(queryByText('general body')).toBeNull();
    expect(queryByTestId('settings-top-toolbar-back')).toBeNull();
    expect(
      getByTestId('settings-rail').findByProps({ testID: 'settings-top-toolbar' }),
    ).toBeTruthy();
    expect(getByTestId('settings-rail').props.contentContainerStyle).toBeUndefined();

    pressHost(getByTestId('settings-nav-general'));
    expect(getByText('general body')).toBeTruthy();
    expect(queryByTestId('settings-rail')).toBeNull();

    pressHost(getByTestId('settings-top-toolbar-back'));
    expect(queryByText('general body')).toBeNull();
    expect(getByTestId('settings-rail')).toBeTruthy();
  });

  it('opens a deep-linked page on compact screens, backs to navigation, and resets on reopen', () => {
    setWindow(375, 812);
    const props = { groups: GROUPS, pages: PAGES, page: 'general', testID: 'settings' };
    const { getByTestId, queryByText, rerender } = renderWithTheme(
      <SettingsModal {...props} open initialView="page" />,
    );
    flush();
    expect(queryByText('general body')).toBeTruthy();
    pressHost(getByTestId('settings-top-toolbar-back'));
    expect(queryByText('general body')).toBeNull();
    const renderModal = (open: boolean, initialView: 'navigation' | 'page') => (
      <BloomThemeProvider mode="light" colorPreset="teal">
        <SettingsModal {...props} open={open} initialView={initialView} />
      </BloomThemeProvider>
    );
    rerender(renderModal(false, 'page'));
    flush();
    rerender(renderModal(true, 'page'));
    flush();
    expect(queryByText('general body')).toBeTruthy();
    rerender(renderModal(false, 'navigation'));
    flush();
    rerender(renderModal(true, 'navigation'));
    flush();
    expect(queryByText('general body')).toBeNull();
    expect(getByTestId('settings-rail')).toBeTruthy();
  });

  it('retains the desktop rail when initialView requests a page', () => {
    const { getByTestId, getByText } = renderWithTheme(
      <SettingsModal open initialView="page" groups={GROUPS} pages={PAGES} testID="settings" />,
    );
    flush();
    expect(getByTestId('settings-rail')).toBeTruthy();
    expect(getByText('general body')).toBeTruthy();
  });

  it('stacks a row control under its label when it cannot fit beside it (compact)', () => {
    setWindow(375, 812);
    const pages = {
      general: {
        title: 'General',
        content: (
          <GroupedSection separator="line">
            <GroupedSectionItem
              title="Device ID"
              testID="row"
              wrapControl
              rightElement={<SettingsValueField>593e2611</SettingsValueField>}
            />
          </GroupedSection>
        ),
      },
    };
    const { getByTestId } = renderWithTheme(
      <SettingsModal open onClose={() => {}} groups={GROUPS} pages={pages} testID="settings" />,
    );
    flush();
    pressHost(getByTestId('settings-nav-general'));
    expect(resolvedStyle(getByTestId('settings-list-item-content').props.style)).toMatchObject({
      flexWrap: 'wrap',
    });
  });

  // Allo's Appearance "Colour" row on a Pixel 8a: a 300px chooser stayed beside
  // the label and squeezed it to ~48dp, one word per line. Yoga zeroes the
  // computed basis of a row's ONLY grow+shrink child and breaks lines on that
  // basis bounded by min/max, so a positive `flexBasis` on the label column
  // never reached the wrap decision; `minWidth` does. Pinned in every layout,
  // because the regular row (no wrap at all) crushed the label the same way.
  it.each([
    ['compact', 375],
    ['medium', 760],
    ['regular', 1280],
  ] as const)('never lets a wide control crush the label column (%s)', (_layout, width) => {
    setWindow(width, 812);
    const pages = {
      general: {
        title: 'General',
        content: (
          <GroupedSection separator="line">
            <GroupedSectionItem
              title="Colour"
              description="A long description"
              testID="row"
              wrapControl
              rightElement={<RNText testID="control">Raspberry + Antique Gold + Cobalt</RNText>}
            />
          </GroupedSection>
        ),
      },
    };
    const { getByTestId } = renderWithTheme(
      <SettingsModal
        open
        onClose={() => {}}
        groups={GROUPS}
        pages={pages}
        initialView="page"
        testID="settings"
      />,
    );
    flush();
    const row = getByTestId('settings-list-item-content');
    expect(resolvedStyle(row.props.style)).toMatchObject({ flexWrap: 'wrap' });
    const column = row.children[0] as ReactTestInstance;
    const columnStyle = resolvedStyle(column.props.style);
    expect(columnStyle).toMatchObject({
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minWidth: 140,
    });
  });
});

describe('Grouped settings rows', () => {
  it('lets the group draw exactly one separator between adjacent rows, including fragments', () => {
    const { getByTestId } = renderWithTheme(
      <GroupedSection separator="line" testID="card">
        <GroupedSectionItem testID="a" title="A" />
        <>
          <GroupedSectionItem testID="b" title="B" description="desc" />
        </>
        <GroupedSectionItem
          testID="c"
          title="C"
          wrapControl
          rightElement={<SettingsValueField testID="value">x</SettingsValueField>}
        />
      </GroupedSection>,
    );
    expect(
      getByTestId('card')
        .findAllByProps({ testID: 'grouped-section-divider' })
        .filter((node) => typeof node.type === 'string'),
    ).toHaveLength(2);
    expect(resolvedStyle(getByTestId('value').props.style)).toMatchObject({
      height: 32,
      width: 202,
      borderRadius: 10,
    });
  });

  it('commits a text field only when the value changed', () => {
    const onCommit = jest.fn();
    const { getByLabelText } = renderWithTheme(
      <SettingsTextField label="First name" value="Maya" onCommit={onCommit} />,
    );
    const input = getByLabelText('First name');
    fireEvent(input, 'blur');
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.changeText(input, 'Nate');
    fireEvent(input, 'submitEditing');
    expect(onCommit).toHaveBeenCalledWith('Nate');
  });
});

describe('SettingsServerList', () => {
  it('names the expander and reports its expanded state on both platforms', () => {
    const { getByTestId, getByLabelText } = renderWithTheme(
      <SettingsServerList
        testID="list"
        servers={[
          {
            id: 'figma',
            name: 'Figma',
            status: 'connected',
            summary: '26 tools',
            tools: ['get_metadata'],
          },
          { id: 'astro', name: 'astro', status: 'error' },
        ]}
      />,
    );
    const expand = getByTestId('list-figma-expand');
    expect(expand.props.accessibilityLabel).toBe('Show Figma tools');
    expect(expand.props['aria-expanded']).toBe(false);
    pressHost(expand);
    expect(getByTestId('list-figma-expand').props['aria-expanded']).toBe(true);
    expect(getByTestId('list-figma-expand').props.accessibilityState).toMatchObject({
      expanded: true,
    });
    expect(getByLabelText('Show astro output')).toBeTruthy();
    // The group owns the single separator; custom rows have no border.
    expect(resolvedStyle(getByTestId('list-astro').props.style).borderBottomWidth).toBeUndefined();
    expect(resolvedStyle(getByTestId('list-figma').props.style).borderBottomWidth).toBeUndefined();
    expect(
      getByTestId('list')
        .findAllByProps({ testID: 'grouped-section-divider' })
        .filter((node) => typeof node.type === 'string'),
    ).toHaveLength(1);
  });
});

describe('palette and helpers', () => {
  it('resolves the surfaces from the canonical roles, light and dark', () => {
    const light = buildTheme('teal', 'light');
    const dark = buildTheme('teal', 'dark');
    const nl = light.colors;
    const nd = dark.colors;
    expect(resolveSettingsPalette(light)).toMatchObject({
      full: light.colors.background,
      secondary: nl.backgroundSecondary,
      secondaryHover: nl.backgroundTertiary,
      tertiary: nl.backgroundTertiary,
      separator: nl.borderLight,
    });
    expect(resolveSettingsPalette(dark)).toMatchObject({
      primary: nd.card,
      secondary: nd.backgroundSecondary,
      secondaryHover: nd.backgroundTertiary,
      separator: nd.borderLight,
      borderButton: nd.border,
    });
  });
});

it.each(['light', 'dark'] as const)(
  'publishes the actual settings page backing in %s mode',
  (mode) => {
    function Probe() {
      return <RNText testID="surface-probe">{useSurfaceFill()}</RNText>;
    }
    const { getByTestId } = renderWithTheme(
      <SettingsModal
        open
        onClose={() => {}}
        groups={GROUPS}
        pages={{ general: { title: 'General', content: <Probe /> } }}
        testID="settings"
      />,
      mode,
    );
    flush();
    const theme = buildTheme('teal', mode);
    const expected = resolveSurfaceMaterial({
      fill: resolveSettingsPalette(theme).full,
      parentFill: theme.colors.background,
    }).publishedFill;
    expect(getByTestId('surface-probe').props.children).toBe(expected);
  },
);
