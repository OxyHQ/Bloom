import type { AppColorName } from './color-presets';

/** Both values are computed with the normal colour engine before becoming CSS. */
export interface ThemePaintModes<T> {
  light: T;
  dark: T;
  resolvePreset?: (preset: AppColorName, mode: 'light' | 'dark') => T;
}

export function resolvePaintMode<T>(
  modes: ThemePaintModes<T>,
  mode: 'light' | 'dark',
  preset?: AppColorName,
): T {
  return preset && modes.resolvePreset ? modes.resolvePreset(preset, mode) : modes[mode];
}

/** Escape declaration delimiters; a custom colour must never become a CSS rule. */
export function paintDeclarations(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(
      ([key, value]) =>
        `${key}:${value.replace(/[{};]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)};`,
    )
    .join('');
}

export interface PresetPaintVars {
  preset: AppColorName;
  light: Record<string, string>;
  dark: Record<string, string>;
}
