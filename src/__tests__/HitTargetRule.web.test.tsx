/** @jest-environment jsdom */
/**
 * The web's half of the one hit-area rule: react-native-web drops `hitSlop`, so a control under a finger
 * carries an invisible box (`data-bloom-hit-target`, its `::before`) that far around it, without moving the
 * layout. Under a fine pointer a control at least 24 tall adds nothing: it is its own target.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
jest.mock('react-native', () => jest.requireActual('react-native-web'));
import { Switch } from '../switch';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
let coarse = false;
const originalMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = () =>
    ({
      matches: coarse,
      media: '(pointer: coarse)',
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }) as unknown as MediaQueryList;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.matchMedia = originalMatchMedia;
});

function mountSwitch() {
  act(() =>
    root.render(
      <BloomThemeProvider mode="light">
        <Switch accessibilityLabel="Wi-Fi" />
      </BloomThemeProvider>,
    ),
  );
  const node = host.querySelector<HTMLElement>('[aria-label="Wi-Fi"]');
  if (!node) throw new Error('switch missing');
  return node;
}

it('a finger: the 26 switch track carries a 44 target around it', () => {
  coarse = true;
  const node = mountSwitch();
  expect(node.hasAttribute('data-bloom-hit-target')).toBe(true);
  expect(node.style.getPropertyValue('--bloom-hit-top')).toBe('9px');
  expect(node.style.getPropertyValue('--bloom-hit-bottom')).toBe('9px');
});

it('a fine pointer: the switch is its own target', () => {
  coarse = false;
  const node = mountSwitch();
  expect(node.hasAttribute('data-bloom-hit-target')).toBe(false);
  expect(node.style.getPropertyValue('--bloom-hit-top')).toBe('');
});
