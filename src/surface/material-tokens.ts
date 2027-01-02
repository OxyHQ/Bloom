import { mixColors } from '../styles/color-contrast';
import { parseRgba, withAlpha } from '../theme/color-utils';
import type { Theme } from '../theme/types';

/** Same physical recipe for the native lens, a web backdrop and a baked control. */
export const MATERIAL_BLUR_DP = { control: 5, panel: 10 } as const;
export const SURFACE_TINT_OPACITY = 0.72;

export function controlTint(theme: Theme, tint?: string, opaque = false) {
  // A plain control supplies no tint. The native lens reads RGB and opacity
  // separately, so passing 'transparent' at the default opacity paints black.
  if (tint && tint !== 'transparent') {
    const alpha = parseRgba(tint)?.a ?? 1;
    return {
      tintColor: tint,
      tintOpacity: alpha < 1 ? alpha : opaque ? 1 : SURFACE_TINT_OPACITY,
    };
  }
  const { background, text } = theme.colors;
  return theme.isDark
    ? { tintColor: background, tintOpacity: 0.12 }
    : { tintColor: mixColors(background, text, 0.07), tintOpacity: 0.72 };
}

export function neutralControlTint(theme: Theme): string {
  const { tintColor, tintOpacity } = controlTint(theme);
  return withAlpha(tintColor, tintOpacity);
}

export function overlayOpacity(dark: boolean): number {
  return dark ? 0.78 : 0.85;
}
