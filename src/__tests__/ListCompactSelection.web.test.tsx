/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import { ListItem } from '../list/index.web';
import { LIST_ROW_COMPACT_MIN_HEIGHT } from '../list/list-style';
import type { ListItemProps } from '../list/types';
import { POINTER_TARGET_FLOOR } from '../styles/hit-target';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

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
