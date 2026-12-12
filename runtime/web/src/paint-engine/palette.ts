// A colour's palette as it travels: solved once where the colour is saved (a server, at write time, by `solve.ts`' `colorPalette`), and
// drawn by a page on its first frame with no solving of its own (`.colorPalette(_:)`, `theme.ts`). Each scheme's scope variables (the
// `--*` tokens, no `--color-*` aliases) and the theme's colours, which the paints are baked from; what every theme shares (its gradients,
// its scheme's flags) is not sent.

import { THEME_GRADIENTS } from './theme/gradients';
import type { Theme, ThemeChartColor, ThemeColors } from './theme/types';

/**
 * The engine a palette was solved by. A palette of another engine is not drawn (the page solves the colour itself), so a change to what
 * the engine answers (`paint-engine.golden.json`) bumps it, and a server solves its colours again.
 */
export const PALETTE_ENGINE = '1';

/** The colour a palette is: a preset by name, or a seed (`#rrggbb`). */
export interface PaletteRecipe {
  readonly preset?: string;
  readonly seed?: string;
}

export interface ModePalette {
  readonly vars: Readonly<Record<string, string>>;
  readonly colors: ThemeColors;
  readonly chartColors?: readonly ThemeChartColor[];
}

export interface ColorPalette {
  readonly engine: string;
  readonly recipe: PaletteRecipe;
  readonly light: ModePalette;
  readonly dark: ModePalette;
}

/** A scheme's theme of a palette, as `buildTheme` and `buildThemeFromSeed` answer it. */
export function paletteTheme(palette: ColorPalette, mode: 'light' | 'dark'): Theme {
  const own = palette[mode];
  const flags = { gradients: THEME_GRADIENTS, isDark: mode === 'dark', isLight: mode === 'light' };
  // In the order each builder writes its fields, so the theme is the builder's to the byte.
  return palette.recipe.seed !== undefined
    ? { mode, chartColors: own.chartColors, colors: own.colors, ...flags }
    : { mode, colors: own.colors, chartColors: own.chartColors, ...flags };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isMode = (value: unknown) =>
  isRecord(value) && isRecord(value.vars) && isRecord(value.colors);

/** Whether a value (a server's answer) is a palette this engine draws. */
export function isColorPalette(value: unknown): value is ColorPalette {
  if (!isRecord(value) || value.engine !== PALETTE_ENGINE || !isRecord(value.recipe)) return false;
  const { preset, seed } = value.recipe;
  return (
    (typeof preset === 'string') !== (typeof seed === 'string') &&
    isMode(value.light) &&
    isMode(value.dark)
  );
}
