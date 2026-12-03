/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import { AvatarSelection } from '../avatar/AvatarSelection';
import { RiInformationLine } from '../icons/remix/RiInformationLine';
import { ListItem } from '../list/index.web';
import { LIST_CSS, LIST_ROW_COMPACT_MIN_HEIGHT } from '../list/list-style';
import type { ListItemProps } from '../list/types';
import { POINTER_TARGET_FLOOR } from '../styles/hit-target';
import { DISABLED_OPACITY } from '../styles/tokens';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { parseRgba } from '../theme/color-utils';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
jest.mock('react-native-reanimated', () => {
  const base = jest.requireActual('../../__mocks__/react-native-reanimated');
  const rn = jest.requireActual('react-native-web');
  return {
    __esModule: true,
    ...base,
    default: { ...base.default, View: rn.View, Text: rn.Text, ScrollView: rn.ScrollView },
    ScrollView: rn.ScrollView,
  };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function renderRow(props: ListItemProps) {
  act(() => {
    root.render(
      <BloomThemeProvider>
        <ListItem title="Review notes" density="compact" {...props} testID="row" />
      </BloomThemeProvider>,
    );
  });
}

function element(id: string): HTMLElement {
  const element = host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  if (!element) throw new Error(`Missing element ${id}`);
  return element;
}

it.each([true, false])('lays out compact bulk rows by their content when checked=%s', (checked) => {
  const onCheckedChange = jest.fn();
  const onPress = jest.fn();
  renderRow({ checked, selecting: true, onCheckedChange, onPress });

  const identity = element('row-avatar');
  const checkbox = element('row-check');
  expect(element('row').style.minHeight).toBe(`${LIST_ROW_COMPACT_MIN_HEIGHT}px`);
  expect(getComputedStyle(identity).position).toBe('absolute');
  expect(getComputedStyle(identity).overflowY).toBe('hidden');
  expect(getComputedStyle(identity.parentElement as HTMLElement).minHeight).not.toBe('36px');
  expect(checkbox.style.height).toBe(`${POINTER_TARGET_FLOOR}px`);
  expect(checkbox.getAttribute('aria-checked')).toBe(String(checked));

  act(() => element('row-link').click());
  expect(onCheckedChange).toHaveBeenCalledWith(!checked);
  expect(onPress).not.toHaveBeenCalled();
});

it.each([
  { density: 'compact', leading: <View testID="portrait" /> },
  { density: 'comfortable' },
] satisfies ListItemProps[])('retains the existing selection lane for %j', (props) => {
  const onCheckedChange = jest.fn();
  renderRow({ ...props, onCheckedChange });

  const identity = element('row-avatar');
  expect(getComputedStyle(identity).height).toBe('36px');
  expect(element('row-check').style.height).toBe('44px');
  if (props.leading) expect(element('portrait')).toBeDefined();
});

it('reserves a desktop menu column without giving a compact row the menu height', () => {
  const props = {
    actions: [{ key: 'details', label: 'Details', icon: RiInformationLine }],
    trailing: <View testID="trailing-meta" />,
    onPress: jest.fn(),
  };
  for (const selecting of [false, true]) {
    renderRow({ ...props, selecting, onCheckedChange: selecting ? jest.fn() : undefined });
    const menu = element('row-menu');
    const lane = menu.closest<HTMLElement>('[data-bloom-list-actions="persistent"]');
    expect(lane).not.toBeNull();
    expect(lane && getComputedStyle(lane).width).toBe(`${POINTER_TARGET_FLOOR}px`);
    expect(lane?.firstElementChild && getComputedStyle(lane.firstElementChild).position).toBe(
      'absolute',
    );
    expect(menu.style.getPropertyValue('--bloom-btn-height')).toBe(`${POINTER_TARGET_FLOOR}px`);
    expect(element('trailing-meta').closest('[data-bloom-list-meta]')).toBeNull();
  }
});

it('shows the compact checkbox in place of a decorative icon during selection', () => {
  const props = {
    leading: <View testID="pin" />,
    leadingDecorative: true,
    onCheckedChange: jest.fn(),
  };
  renderRow(props);
  expect(element('pin')).toBeDefined();
  const checkboxLayer = element('row-check').parentElement as HTMLElement;
  expect(getComputedStyle(checkboxLayer).position).toBe('absolute');
  expect(getComputedStyle(checkboxLayer).opacity).toBe('0');

  renderRow({ ...props, selecting: true });
  expect(host.querySelector('[data-testid="pin"]')).toBeNull();
  expect(element('row-check').style.height).toBe(`${POINTER_TARGET_FLOOR}px`);
  expect(element('row-check').getAttribute('aria-checked')).toBe('false');
});

it('keeps an unselected portrait at rest in selection mode and offers its checkbox on hover or focus', () => {
  const onCheckedChange = jest.fn();
  const props: ListItemProps = {
    leading: <View testID="custom-portrait" />,
    renderSelectionIndicator: ({ checked }) => (
      <View testID={checked ? 'checked-avatar' : 'unchecked-avatar'} />
    ),
    onCheckedChange,
    selecting: true,
    selectionLabel: 'Select Review notes',
  };
  renderRow(props);
  expect(element('custom-portrait')).toBeDefined();
  const checkbox = element('row-check');
  expect(checkbox.getAttribute('aria-label')).toBe('Select Review notes');
  expect(checkbox.getAttribute('aria-checked')).toBe('false');
  expect(checkbox.tabIndex).toBe(0);
  expect(getComputedStyle(checkbox.parentElement as HTMLElement).opacity).toBe('0');
  // The web reveals that same, accessible checkbox for both interactions.
  expect(LIST_CSS).toMatch(
    /\[data-bloom-list-identity\]:hover\s+\[data-bloom-list-selection\]\s*\{\s*opacity:\s*1\b/,
  );
  expect(LIST_CSS).toMatch(
    /\[data-bloom-list-identity\]:has\(:focus-visible\)\s+\[data-bloom-list-selection\]\s*\{\s*opacity:\s*1\b/,
  );
  act(() => checkbox.click());
  expect(onCheckedChange).toHaveBeenCalledWith(true);

  renderRow({ ...props, checked: true });
  expect(host.querySelector('[data-testid="custom-portrait"]')).toBeNull();
  expect(element('checked-avatar')).toBeDefined();
  expect(element('row-check').querySelector('[data-bloom-checkbox-box]')).toBeNull();
  expect(element('row-check').getAttribute('aria-checked')).toBe('true');
  act(() => element('row-check').click());
  expect(onCheckedChange).toHaveBeenCalledWith(false);
});

it('shows a solid borderless circle on hover and adds the check when selected', () => {
  const props: ListItemProps = {
    leading: <View testID="portrait" />,
    renderSelectionIndicator: (selection) => (
      <AvatarSelection {...selection} size={36} shape="circle" testID="circular-indicator" />
    ),
    onCheckedChange: jest.fn(),
  };
  renderRow(props);

  const indicator = element('circular-indicator');
  const fill = indicator.firstElementChild as HTMLElement;
  const paint = getComputedStyle(fill);
  expect(indicator.closest('[data-bloom-list-selection]')).not.toBeNull();
  expect(Number(getComputedStyle(indicator).opacity || 1)).toBe(1);
  expect(paint.borderTopLeftRadius).toBe('18px');
  expect(paint.borderTopWidth).toMatch(/^(?:0px)?$/);
  expect(parseRgba(paint.backgroundColor)?.a).toBe(1);
  expect(indicator.querySelector('svg')).toBeNull();

  renderRow({ ...props, checked: true, selecting: true });
  const checked = element('circular-indicator');
  expect(Number(getComputedStyle(checked).opacity || 1)).toBe(1);
  expect(checked.querySelector('svg')).not.toBeNull();
  expect(element('row-check').getAttribute('aria-checked')).toBe('true');

  for (const checked of [false, true]) {
    renderRow({ ...props, checked, selecting: true, disabled: true });
    expect(Number(getComputedStyle(element('circular-indicator')).opacity)).toBe(DISABLED_OPACITY);
  }
});
