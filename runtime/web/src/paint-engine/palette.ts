// A colour's palette as it travels: solved once where the colour is saved (a server, at write time, by `solve.ts`' `colorPalette`), when the
// app is built (its own preset, `baked-palette.ts`) or when the page last drew it (`PAGE_PALETTE_KEY`), and drawn by a page on its first
// frame with no solving of its own (`.colorPalette(_:)`, `theme.ts`). It carries only what a page reads: each scheme's scope variables
// (`PALETTE_VARS`, in that order, so their names are not sent) and the two theme colours no variable holds (`negative` and its foreground,
// the engine's error roles). The theme's colours are read back from the variables by the mapping every builder reads them by
// (`theme/token-colors.ts`), so the theme is the builder's to the byte; what every theme shares (its gradients, its scheme's flags) is not
// sent. An opaque colour travels as `#rrggbb` and is drawn as the engine writes it (`rgb(r g b)`).

import { THEME_GRADIENTS } from './theme/gradients';
import { chartColorsFromTokens, themeColorsFromTokens } from './theme/token-colors';
import type { Theme } from './theme/types';

/**
 * The engine a palette was solved by and the shape it travels in. A palette of another engine is not drawn (the page solves the colour
 * itself), so a change to what the engine answers (`paint-engine.golden.json`) or to this shape bumps it, and a server solves its colours
 * again when they are next read.
 */
export const PALETTE_ENGINE = '2';

/** The scope variables a scheme of a palette carries, in the order the engine writes them (no `--color-*` aliases, which the DOM does not read). */
export const PALETTE_VARS = [
  '--background',
  '--foreground',
  '--surface',
  '--surface-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--secondary',
  '--secondary-foreground',
  '--tertiary',
  '--tertiary-foreground',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--accent-foreground',
  '--destructive',
  '--border',
  '--input',
  '--ring',
  '--sidebar',
  '--card',
  '--card-foreground',
  '--chart-1',
  '--chart-2',
  '--chart-3',
  '--chart-4',
  '--chart-5',
  '--content-area',
  '--sidebar-foreground',
  '--sidebar-primary',
  '--sidebar-primary-foreground',
  '--sidebar-accent',
  '--sidebar-accent-foreground',
  '--sidebar-border',
  '--sidebar-ring',
  '--vivid',
  '--vivid-foreground',
  '--primary-text',
  '--primary-subtle',
  '--faint-foreground',
  '--secondary-text',
  '--secondary-subtle',
  '--tertiary-text',
  '--tertiary-subtle',
  '--chart-1-active',
  '--chart-2-active',
  '--chart-3-active',
  '--chart-4-active',
  '--chart-5-active',
  '--chart-6',
  '--chart-6-active',
  '--chart-7',
  '--chart-7-active',
  '--chart-8',
  '--chart-8-active',
  '--chart-9',
  '--chart-9-active',
  '--success',
  '--success-foreground',
  '--success-text',
  '--success-subtle',
  '--error',
  '--error-foreground',
  '--error-text',
  '--error-subtle',
  '--warning',
  '--warning-foreground',
  '--warning-text',
  '--warning-subtle',
  '--info',
  '--info-foreground',
  '--info-text',
  '--info-subtle',
] as const;

/** How many colours a scheme of a palette holds: its variables, then `negative` and `negativeForeground`. */
const SCHEME_LENGTH = PALETTE_VARS.length + 2;

/** The colour a palette is: a preset by name, or a seed (`#rrggbb`). */
export interface PaletteRecipe {
  readonly preset?: string;
  readonly seed?: string;
}

export type Mode = 'light' | 'dark';

export interface ColorPalette {
  readonly engine: string;
  readonly recipe: PaletteRecipe;
  /** {@link PALETTE_VARS}' values, then `negative` and `negativeForeground`. */
  readonly light: readonly string[];
  readonly dark: readonly string[];
}

const RGB = /^rgb\((\d{1,3}) (\d{1,3}) (\d{1,3})\)$/;
const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/;
const byte = (value: string) => Number.parseInt(value, 16);

/** A colour as it travels: an opaque `rgb(r g b)` as `#rrggbb`, anything else (a translucent tint) as it is. */
function packColor(value: string): string {
  const rgb = RGB.exec(value);
  if (!rgb) return value;
  return `#${[rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
}

/** A colour as the engine writes it. */
function unpackColor(value: string): string {
  const hex = HEX.exec(value);
  return hex ? `rgb(${byte(hex[1]!)} ${byte(hex[2]!)} ${byte(hex[3]!)})` : value;
}

/**
 * A scheme as it travels, from its scope variables and its theme; none when they are not what a palette of this engine carries (another
 * set of variables, a colour the packing would not give back as it is), so nothing is ever sent that would draw differently.
 */
export function packScheme(
  vars: Readonly<Record<string, string>>,
  theme: Theme,
): string[] | undefined {
  const names = Object.keys(vars).filter((k) => k.startsWith('--') && !k.startsWith('--color-'));
  if (names.length !== PALETTE_VARS.length || names.some((name, i) => name !== PALETTE_VARS[i]))
    return undefined;
  const values = [
    ...PALETTE_VARS.map((name) => vars[name]!),
    theme.colors.negative,
    theme.colors.negativeForeground,
  ];
  const packed = values.map(packColor);
  if (packed.some((value, i) => unpackColor(value) !== values[i])) return undefined;
  return packed;
}

/** A scheme's scope variables, in the engine's order. */
export function schemeVars(scheme: readonly string[]): Record<string, string> {
  const vars: Record<string, string> = {};
  PALETTE_VARS.forEach((name, i) => {
    vars[name] = unpackColor(scheme[i]!);
  });
  return vars;
}

/**
 * A scheme's theme, as `buildTheme` (a preset, `seedOrder` false) or `buildThemeFromSeed` (a seed) answers it, field for field and in the
 * order each writes its fields.
 */
export function schemeTheme(scheme: readonly string[], mode: Mode, seedOrder: boolean): Theme {
  const vars = schemeVars(scheme);
  const isDark = mode === 'dark';
  const colors = themeColorsFromTokens(
    vars,
    unpackColor(scheme[PALETTE_VARS.length]!),
    unpackColor(scheme[PALETTE_VARS.length + 1]!),
    isDark,
  );
  const chartColors = chartColorsFromTokens(vars);
  const flags = { gradients: THEME_GRADIENTS, isDark, isLight: !isDark };
  return seedOrder
    ? { mode, chartColors, colors, ...flags }
    : { mode, colors, chartColors, ...flags };
}

/** A palette's theme in a scheme. */
export function paletteTheme(palette: ColorPalette, mode: Mode): Theme {
  return schemeTheme(palette[mode], mode, palette.recipe.seed !== undefined);
}

/** A palette's scope variables in a scheme. */
export function paletteVars(palette: ColorPalette, mode: Mode): Record<string, string> {
  return schemeVars(palette[mode]);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const isScheme = (value: unknown): value is readonly string[] =>
  Array.isArray(value) &&
  value.length === SCHEME_LENGTH &&
  value.every((v) => typeof v === 'string');

/** Whether a value (a server's answer) is a palette this engine draws. */
export function isColorPalette(value: unknown): value is ColorPalette {
  if (!isRecord(value) || value.engine !== PALETTE_ENGINE || !isRecord(value.recipe)) return false;
  const { preset, seed } = value.recipe;
  return (
    (typeof preset === 'string') !== (typeof seed === 'string') &&
    isScheme(value.light) &&
    isScheme(value.dark)
  );
}
