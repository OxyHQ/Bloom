/** @jest-environment jsdom */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Text } from 'react-native';
import { makeMutable } from 'react-native-reanimated';
import { PANEL_LAYOUT_MS } from '../app-shell/panel-motion';
import { SidebarSlot } from '../app-shell/SidebarSlot';
import * as preferences from '../hooks/use-prefers-reduced-motion';
import { SidebarItem } from '../sidebar';
import { CollapseProvider } from '../sidebar/parts';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
jest.mock('react-native-reanimated', () => {
  const base = jest.requireActual('../../__mocks__/react-native-reanimated');
  const { View } = jest.requireActual('react-native-web');
  return { ...base, __esModule: true, default: { ...base.default, View } };
});
jest.mock('../button', () => jest.requireActual('../button/index.web'));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const items = [{ key: 'videos', label: 'Videos', icon: () => null }];

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.restoreAllMocks();
});

function render(content: ReactNode) {
  act(() => root.render(<BloomThemeProvider mode="light">{content}</BloomThemeProvider>));
}

function slot(text: string) {
  const slots = host.querySelectorAll<HTMLElement>('[style*="--bloom-surface-presence-ms"]');
  const match = Array.from(slots).find((node) => node.textContent === text);
  if (!match) throw new Error(`Missing slot for ${text}`);
  return match;
}

it('lets the row fit its label while measured accessories still fold independently', () => {
  const paint = (progress: number) =>
    render(
      <CollapseProvider value={makeMutable(progress)}>
        <SidebarItem
          label="Videos"
          collapsed={progress === 1}
          badge={<Text>19</Text>}
          testID="videos"
        />
      </CollapseProvider>,
    );
  paint(0);
  const inner = (text: string) =>
    slot(text).firstElementChild as HTMLElement & {
      __reactLayoutHandler?: (event: unknown) => void;
    };
  expect(inner('Videos').__reactLayoutHandler).toBeUndefined();
  expect(inner('19').__reactLayoutHandler).toEqual(expect.any(Function));
  act(() => inner('19').__reactLayoutHandler?.({ nativeEvent: { layout: { width: 40 } } }));
  paint(0.5);
  expect(slot('Videos').style.maxWidth).toBe('100%');
  expect(slot('19').style.maxWidth).toBe('20px');
  paint(1);
  expect(slot('Videos').style.maxWidth).toBe('0px');
  expect(host.querySelector('[data-testid="videos"]')?.getAttribute('aria-label')).toBe('Videos');
  paint(0);
  expect(slot('Videos').style.maxWidth).toBe('100%');
});

const duration = () => slot('Videos').style.getPropertyValue('--bloom-surface-presence-ms');
const renderItem = () => <SidebarItem label="Videos" />;

it('matches the shell width duration while standalone sidebars keep their own clock', () => {
  render(renderItem());
  expect(duration()).toBe('300ms');
  render(<SidebarSlot items={items} width={260} render={renderItem} />);
  expect(duration()).toBe(`${PANEL_LAYOUT_MS}ms`);
  render(<SidebarSlot items={items} mobile render={renderItem} />);
  expect(duration()).toBe('300ms');
});

it('removes timing from hosted labels with reduced motion', () => {
  jest.spyOn(preferences, 'usePrefersReducedMotion').mockReturnValue(true);
  render(<SidebarSlot items={items} width={260} render={renderItem} />);
  expect(duration()).toBe('0ms');
});
