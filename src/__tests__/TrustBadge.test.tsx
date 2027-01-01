/**
 * @jest-environment jsdom
 *
 * `TrustBadge` through the REAL react-native-web: score 0 draws nothing, the
 * score clamps, the name is localised, and the mark is inert unless `onPress`.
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
import { clampTrustScore, TRUST_BLUE, trustBadgeColor } from '../trust-badge/shared';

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
  it('renders nothing at score 0, below 0 and for a non-finite number', () => {
    for (const score of [0, -3, Number.NaN, Number.NEGATIVE_INFINITY]) {
      mount(<TrustBadge score={score} testID="trust" />);
      expect(mark()).toBeNull();
    }
  });

  it('clamps the score to 0..100 and names it', () => {
    expect(clampTrustScore(900)).toBe(100);
    expect(clampTrustScore(-1)).toBe(0);
    expect(clampTrustScore(Number.NaN)).toBe(0);
    mount(<TrustBadge score={900} testID="trust" />);
    expect(mark()?.getAttribute('aria-label')).toBe('Trust level 100 of 100');
    mount(<TrustBadge score={72.4} testID="trust" />);
    expect(mark()?.getAttribute('aria-label')).toBe('Trust level 72 of 100');
  });

  it.each([
    ['light', '#9b6b00'],
    ['dark', '#e5b544'],
  ] as const)('shows the eligible full-score seal in %s mode', (mode, gold) => {
    const fill = () => mark()?.querySelector('path')?.getAttribute('fill');
    mount(<TrustBadge score={100} variant="gold" testID="trust" onPress={() => {}} />, mode);
    expect(fill()).toBe(gold);
    expect(mark()?.getAttribute('role')).toBe('button');
    for (const score of [99, 101]) {
      mount(<TrustBadge score={score} variant="gold" testID="trust" />, mode);
      expect(fill()).toBe(trustBadgeColor(score, theme));
    }
  });

  it('lets accessibilityLabel replace the name', () => {
    mount(<TrustBadge score={60} accessibilityLabel="Reliable" testID="trust" />);
    expect(mark()?.getAttribute('aria-label')).toBe('Reliable');
  });

  it('speaks the resolved locale', async () => {
    mount(
      <LocaleProvider locale="es">
        <TrustBadge score={50} testID="trust" />
      </LocaleProvider>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(mark()?.getAttribute('aria-label')).toBe('Nivel de confianza 50 de 100');
  });

  it('is an inert image without onPress', () => {
    mount(<TrustBadge score={50} testID="trust" />);
    expect(mark()?.getAttribute('role')).toBe('img');
    expect(mark()?.getAttribute('tabindex')).toBeNull();
  });

  it('is a button that keeps its tap to itself with onPress', () => {
    const onPress = jest.fn();
    const onRow = jest.fn();
    mount(
      // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a stand-in for the pressable row around the mark
      <div onClick={onRow}>
        <TrustBadge score={50} onPress={onPress} testID="trust" />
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
    mount(<TrustBadge score={50} testID="trust" />);
    expect(mark()?.style.width).toBe('18px');
    mount(
      <BloomScope size="lg">
        <TrustBadge score={50} testID="trust" />
      </BloomScope>,
    );
    expect(mark()?.style.width).toBe('22px');
    mount(
      <BloomScope size="lg">
        <TrustBadge score={50} size="xs" testID="trust" />
      </BloomScope>,
    );
    expect(mark()?.style.width).toBe('14px');
  });

  it('blends the colour from the theme grey at 1 to exactly the verified blue at 100, in both modes', () => {
    for (const mode of ['light', 'dark'] as const) {
      mount(<TrustBadge score={1} testID="trust" />, mode);
      const low = trustBadgeColor(1, theme);
      const mid = trustBadgeColor(50, theme);
      const high = trustBadgeColor(100, theme);
      expect(new Set([low, mid, high]).size).toBe(3);
      expect(high).toBe(TRUST_BLUE);
      expect(TRUST_BLUE).toBe('#0095F6');
      expect(trustBadgeColor(1, theme)).toBe(trustBadgeColor(0, theme));
      expect(trustBadgeColor(1000, theme)).toBe(TRUST_BLUE);
      // monotone toward the blue: the red channel only falls, the blue one only rises
      const rgb = (c: string) => (c.match(/\d+/g) ?? []).map(Number);
      const [r1 = 0, , b1 = 0] = rgb(low);
      const [r2 = 0, , b2 = 0] = rgb(mid);
      expect(r2).toBeLessThanOrEqual(r1);
      expect(b2).toBeGreaterThanOrEqual(b1);
    }
  });
});
