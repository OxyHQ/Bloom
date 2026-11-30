/**
 * @jest-environment jsdom
 *
 * `TrustBadge` through the REAL react-native-web: level 0 draws nothing, the
 * level clamps, the name is localised, and the mark is inert unless `onPress`.
 */
import type React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

import { BloomScope } from '../appearance';
import { LocaleProvider } from '../locale';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import type { Theme } from '../theme/types';
import { useTheme } from '../theme/use-theme';
import { TrustBadge } from '../trust-badge';
import { clampTrustLevel, TRUST_BLUE, trustBadgeColor } from '../trust-badge/shared';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let theme: Theme;

function ReadTheme() {
  theme = useTheme();
  return null;
}

function mount(ui: React.ReactElement, mode: 'light' | 'dark' = 'light') {
  act(() => {
    root.render(
      <BloomThemeProvider mode={mode} colorPreset="teal">
        <ReadTheme />
        {ui}
      </BloomThemeProvider>,
    );
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const mark = () => container.querySelector('[data-testid="trust"]') as HTMLElement | null;

describe('TrustBadge', () => {
  it('renders nothing at level 0, below 0 and for a non-number', () => {
    for (const level of [0, -3, Number.NaN]) {
      mount(<TrustBadge level={level} testID="trust" />);
      expect(mark()).toBeNull();
    }
  });

  it('clamps the level to 1..4 and names it', () => {
    expect(clampTrustLevel(9)).toBe(4);
    expect(clampTrustLevel(2.4)).toBe(2);
    mount(<TrustBadge level={9} testID="trust" />);
    expect(mark()?.getAttribute('aria-label')).toBe('Trust level 4 of 4');
    mount(<TrustBadge level={2} testID="trust" />);
    expect(mark()?.getAttribute('aria-label')).toBe('Trust level 2 of 4');
  });

  it('lets accessibilityLabel replace the name', () => {
    mount(<TrustBadge level={3} accessibilityLabel="Reliable" testID="trust" />);
    expect(mark()?.getAttribute('aria-label')).toBe('Reliable');
  });

  it('speaks the resolved locale', async () => {
    mount(
      <LocaleProvider locale="es">
        <TrustBadge level={2} testID="trust" />
      </LocaleProvider>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(mark()?.getAttribute('aria-label')).toBe('Nivel de confianza 2 de 4');
  });

  it('is an inert image without onPress', () => {
    mount(<TrustBadge level={2} testID="trust" />);
    expect(mark()?.getAttribute('role')).toBe('img');
    expect(mark()?.getAttribute('tabindex')).toBeNull();
  });

  it('is a button that keeps its tap to itself with onPress', () => {
    const onPress = jest.fn();
    const onRow = jest.fn();
    mount(
      // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a stand-in for the pressable row around the mark
      <div onClick={onRow}>
        <TrustBadge level={2} onPress={onPress} testID="trust" />
      </div>,
    );
    expect(mark()?.getAttribute('role')).toBe('button');
    act(() => {
      mark()?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onRow).not.toHaveBeenCalled();
  });

  it('is 18 wide by default, follows the scope and lets an explicit size win', () => {
    mount(<TrustBadge level={2} testID="trust" />);
    expect(mark()?.style.width).toBe('18px');
    mount(
      <BloomScope size="lg">
        <TrustBadge level={2} testID="trust" />
      </BloomScope>,
    );
    expect(mark()?.style.width).toBe('22px');
    mount(
      <BloomScope size="lg">
        <TrustBadge level={2} size="xs" testID="trust" />
      </BloomScope>,
    );
    expect(mark()?.style.width).toBe('14px');
  });

  it('steps the colour from the theme grey to exactly the verified blue, in both modes', () => {
    for (const mode of ['light', 'dark'] as const) {
      mount(<TrustBadge level={1} testID="trust" />, mode);
      const colors = [1, 2, 3, 4].map((level) => trustBadgeColor(level, theme));
      expect(new Set(colors).size).toBe(4);
      expect(colors[3]).toBe(TRUST_BLUE);
      expect(TRUST_BLUE).toBe('#0095F6');
    }
  });
});
