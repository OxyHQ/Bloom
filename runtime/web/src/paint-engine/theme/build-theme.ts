import { chartColorsFromTokens, themeColorsFromTokens } from './token-colors';
import { APP_COLOR_PRESETS, type AppColorName } from './color-presets';
import { generateRoleColors, type RoleColors } from './color-engine';
import type { ExplicitAccents } from './preset-vars';
import { getResolvedTokens } from './token-registry';
import { THEME_GRADIENTS } from './gradients';
import type { Theme } from './types';

/**
 * Build the JS `theme.colors` object from the SAME engine-derived colours the
 * web/native CSS-var writes use. Token-backed fields read from the resolved rgb
 * token map (`getResolvedTokens`, which sources from the engine via
 * `getPresetVars`); the brand-tint family (primarySubtle/negative/…) reads the
 * engine's container/error roles directly. JS styles and the `var(--x)` document
 * tokens therefore share one engine-backed pipeline — no second HSL conversion.
 *
 * The two intentional fixes land here too: `card` is now the lightest surface
 * (`--card` → engine `surfaceContainerLowest`) and `secondary` is a real
 * contrast colour (engine `secondary` role), not a mirror of `primary`.
 */
function buildColorsFromPreset(
  preset: AppColorName,
  resolved: 'light' | 'dark',
  accents?: ExplicitAccents,
): Pick<Theme, 'colors' | 'chartColors'> {
  const t = getResolvedTokens(preset, resolved, accents);
  const isDark = resolved === 'dark';

  // The full engine role set — for fields that map to roles Bloom's canonical
  // token set does not surface (containers, error family). An app-wide accent
  // override wins over the preset's own declared accent (else derived).
  const config = APP_COLOR_PRESETS[preset];
  const r: RoleColors = generateRoleColors({
    seed: config.hex,
    variant: config.variant,
    isDark,
    secondarySeed: accents?.secondaryHex ?? config.secondaryHex,
    tertiarySeed: accents?.tertiaryHex ?? config.tertiaryHex,
  });

  return {
    chartColors: chartColorsFromTokens(t),
    colors: themeColorsFromTokens(t, r.error, r.onError, isDark),
  };
}

function themeOf(
  preset: AppColorName,
  resolved: 'light' | 'dark',
  accents?: ExplicitAccents,
): Theme {
  const { colors, chartColors } = buildColorsFromPreset(preset, resolved, accents);
  return {
    mode: resolved,
    colors,
    chartColors,
    gradients: THEME_GRADIENTS,
    isDark: resolved === 'dark',
    isLight: resolved === 'light',
  };
}

/**
 * Build a `Theme` from a color preset and a resolved light/dark mode.
 *
 * `isAdaptive` asks for the platform's own palette (Material You, iOS dynamic colours), which the web does not have: a
 * page is always drawn in the preset's.
 */
export function buildTheme(
  preset: AppColorName,
  resolved: 'light' | 'dark',
  _isAdaptive = false,
  accents?: ExplicitAccents,
): Theme {
  return themeOf(preset, resolved, accents);
}
