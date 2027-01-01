/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { View } from 'react-native';
import { SidebarLogoView } from '../sidebar/SidebarLogoView';
import type { SidebarLogoViewProps } from '../sidebar/types';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
jest.mock('../button', () => jest.requireActual('../button/index.web'));
jest.mock('react-native-reanimated', () => {
  const base = jest.requireActual('../../__mocks__/react-native-reanimated');
  const { View } = jest.requireActual('react-native-web');
  return { __esModule: true, ...base, default: { ...base.default, View } };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(logo: SidebarLogoViewProps['logo'], showWordmark = true) {
  act(() =>
    root.render(
      <BloomThemeProvider fonts={false}>
        <SidebarLogoView testID="logo" logo={logo} showWordmark={showWordmark} />
      </BloomThemeProvider>,
    ),
  );
  const element = host.querySelector<HTMLElement>('[data-testid="logo"]');
  if (!element) throw new Error('Sidebar logo did not render');
  return element;
}

it('uses a plain Bloom anchor and routes only a primary, unmodified click', () => {
  const onPress = jest.fn();
  const logo = render({ icon: <View />, wordmark: 'Oxy', href: '#home', onPress });
  expect(logo).toBeInstanceOf(HTMLAnchorElement);
  expect(logo.getAttribute('href')).toBe('#home');
  expect(logo.getAttribute('aria-label')).toBe('Oxy');
  expect(logo.classList.contains('bloom-btn')).toBe(true);
  expect(logo.classList.contains('bloom-btn--surface')).toBe(false);
  expect(logo.style.getPropertyValue('--bloom-btn-bg')).toBe('transparent');
  expect(logo.style.getPropertyValue('--bloom-btn-bg-hover')).toBe('transparent');
  expect(logo.style.paddingLeft).toBe('0px');
  expect(logo.style.justifyContent).toBe('flex-start');
  const mark = logo.querySelector<HTMLElement>('[data-testid="logo-icon"]');
  expect(mark?.style.height).toBe('36px');
  expect(logo.querySelector('[data-testid="logo-wordmark"]')?.textContent).toBe('Oxy');

  const click = (options: MouseEventInit) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...options });
    act(() => logo.dispatchEvent(event));
    return event.defaultPrevented;
  };
  expect(click({})).toBe(true);
  for (const options of [
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
  ]) {
    expect(click(options)).toBe(false);
  }
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('supports native browser navigation for an href-only mark on the rail', () => {
  const logo = render({ icon: <View />, wordmark: 'Oxy', href: '#home' }, false);
  expect(logo).toBeInstanceOf(HTMLAnchorElement);
  expect(logo.getAttribute('aria-label')).toBe('Oxy');
  expect(logo.querySelector('[data-testid="logo-icon"]')).not.toBeNull();
  expect(logo.querySelector('[data-testid="logo-wordmark"]')).toBeNull();
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  act(() => logo.dispatchEvent(event));
  expect(event.defaultPrevented).toBe(false);
});

it('uses a button for an action and keeps an inactive mark out of the tab order', () => {
  const onPress = jest.fn();
  const button = render({ wordmark: 'Oxy', onPress });
  expect(button).toBeInstanceOf(HTMLButtonElement);
  expect(button.tabIndex).toBe(0);
  act(() => button.click());
  expect(onPress).toHaveBeenCalledTimes(1);

  const brand = render({ wordmark: 'Oxy' });
  expect(brand.getAttribute('role')).toBe('img');
  expect(brand.getAttribute('aria-label')).toBe('Oxy');
  expect(brand.tabIndex).toBe(-1);
});
