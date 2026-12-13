import { chartColorsFromTokens, themeColorsFromTokens } from './token-colors';
import { generateRoleColors, type RoleColors, type SchemeVariant } from './color-engine';
import { buildSeedScopeVars } from './color-scope/seed-scope';
import { THEME_GRADIENTS } from './gradients';
import type { Theme, ThemeChartColor, ThemeColors } from './types';

/**
 * Optional explicit accent seeds for the arbitrary-seed theme path. Pinning a
 * `secondarySeed` / `tertiarySeed` (`#rrggbb`) forces that accent family to the
 * given brand colour instead of the derived hue-rotation — mirroring
 * {@link GenerateOptions.secondarySeed}. For an artwork-derived theme, pass the
 * ranked `seedsFromImagePixels` results (`seeds[1]` / `seeds[2]`).
 */
export interface SeedAccents {
  secondarySeed?: string;
  tertiarySeed?: string;
}

/**
 * Build the JS `theme.colors` object from an ARBITRARY seed colour — the dynamic
 * counterpart of `buildTheme(preset, …)`.
 *
 * This mirrors `buildColorsFromPreset` (`build-theme.ts`) field-for-field, but
 * sources its tokens from `buildSeedScopeVars({ seed })` instead of a named
 * preset, so a preset's seed reproduces that preset's JS theme exactly. Keeping
 * the two in lockstep is enforced by `__tests__/build-theme-from-seed-parity.test.ts`.
 *
 * Token-backed fields read the resolved `rgb(...)` token map; the brand-tint
 * family (primarySubtle / negative / …) reads the engine's container/error roles
 * directly — identical to the preset path.
 */
function buildSeedThemeValues(
  seed: string,
  resolved: 'light' | 'dark',
  variant?: SchemeVariant,
  contrastLevel?: number,
  accents?: SeedAccents,
): { colors: ThemeColors; chartColors: readonly ThemeChartColor[] } {
  const t = buildSeedScopeVars({
    seed,
    mode: resolved,
    variant,
    contrastLevel,
    secondarySeed: accents?.secondarySeed,
    tertiarySeed: accents?.tertiarySeed,
  });
  const isDark = resolved === 'dark';

  const r: RoleColors = generateRoleColors({
    seed,
    variant,
    isDark,
    contrastLevel,
    secondarySeed: accents?.secondarySeed,
    tertiarySeed: accents?.tertiarySeed,
  });

  return {
    chartColors: chartColorsFromTokens(t),
    colors: themeColorsFromTokens(t, r.error, r.onError, isDark),
  };
}

/**
 * Build a full `Theme` from a seed colour and a resolved light/dark mode. Unlike
 * `buildTheme`, there is no adaptive (Material You / iOS dynamic) override — a
 * seed IS the dynamic source here.
 *
 * The result is a pure function of the arguments, so it is solved once per
 * process and shared, frozen, like `generateRoleColors`' roles: every
 * `BloomColorScope` with that seed, and every re-render of one whose parent
 * theme changed, reads the same object.
 */
export function buildThemeFromSeed(
  seed: string,
  resolved: 'light' | 'dark',
  variant?: SchemeVariant,
  contrastLevel?: number,
  accents?: SeedAccents,
): Theme {
  const key = cacheKey(seed, resolved, variant, contrastLevel, accents);
  let theme = CACHE.get(key);
  if (theme !== undefined) {
    // Refresh recency: Map iterates in insertion order, so re-insert on hit.
    CACHE.delete(key);
  } else {
    theme = solveThemeFromSeed(seed, resolved, variant, contrastLevel, accents);
  }
  CACHE.set(key, theme);
  if (CACHE.size > CACHE_LIMIT) CACHE.delete(CACHE.keys().next().value as string);
  return theme;
}

/** Bounded as the engine's role cache is: an artwork seed per track churns the tail. */
const CACHE_LIMIT = 128;
const CACHE = new Map<string, Theme>();

function cacheKey(
  seed: string,
  resolved: 'light' | 'dark',
  variant: SchemeVariant | undefined,
  contrastLevel: number | undefined,
  accents: SeedAccents | undefined,
): string {
  return JSON.stringify([
    seed,
    resolved,
    variant ?? null,
    contrastLevel ?? null,
    accents?.secondarySeed ?? null,
    accents?.tertiarySeed ?? null,
  ]);
}

function solveThemeFromSeed(
  seed: string,
  resolved: 'light' | 'dark',
  variant?: SchemeVariant,
  contrastLevel?: number,
  accents?: SeedAccents,
): Theme {
  const { colors, chartColors } = buildSeedThemeValues(
    seed,
    resolved,
    variant,
    contrastLevel,
    accents,
  );
  return Object.freeze({
    mode: resolved,
    chartColors: Object.freeze(chartColors),
    colors: Object.freeze(colors),
    gradients: THEME_GRADIENTS,
    isDark: resolved === 'dark',
    isLight: resolved === 'light',
  });
}
