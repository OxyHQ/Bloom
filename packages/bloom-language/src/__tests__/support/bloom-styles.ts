import { useContext } from 'react';

import { mixColors } from '../../../../../src/styles/color-contrast';
import { PaintContext } from './bloom-theme';
export * as tokens from '../../../../../src/styles/tokens';
export { adoptStyleSheet, dropStyleSheet } from '../../../../../src/styles/adopt-style-sheet';
export { ServerStyleSheet } from '../../../../../src/styles/ServerStyleSheet';
export { PRESS_HOST_CLASS, PRESS_HOST_STYLE } from '../../../../../src/styles/press-host';
/** Bloom's first surface level, as the stand-in theme paints it. */
export function resolveSurfaceLevel(theme: { colors: Record<string, string> }, _level: number) {
  return {
    background: theme.colors.backgroundSecondary,
    border: theme.colors.border,
    text: theme.colors.text,
    textSecondary: theme.colors.textSecondary,
  };
}
/** The fill of the surface around: the stand-in theme's page. */
export function useSurfaceFill(): string {
  return useContext(PaintContext).background ?? '';
}
/** The level of the surface around: the page's. */
export function useSurfaceLevelValue(): number {
  return 0;
}
/** Bloom's next surface up from `parent`: its text over it at 7% (light) or 10% (dark). */
export function surfaceFillOn(
  theme: { colors: Record<string, string>; isDark: boolean },
  parent: string,
): string {
  return mixColors(parent, theme.colors.text ?? '', theme.isDark ? 0.1 : 0.07);
}

export { SurfaceLevelProvider } from '../../../../../src/styles/surface-levels';
