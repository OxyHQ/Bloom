// The engine's solving: a preset's or a seed's light and dark themes and scope variables, through the HCT colour engine and Bloom's colour
// policy. A page does not start with it: the app's own preset is solved when the app is built (`baked-palette.ts`) and the page's own colour
// is kept from its last visit, so `theme.ts` loads it when a view first asks for another colour. A server solves a colour a person saves
// with it once, where it is saved (`colorPalette`), and a page draws that palette on its first frame (`.colorPalette(_:)`); this is the
// package's `@oxy.so/bloom-language/paint-engine`.
import type { ColorPalette, PaletteRecipe } from './palette';
import { PALETTE_ENGINE, packScheme } from './palette';
import { buildTheme } from './theme/build-theme';
import { buildThemeFromSeed } from './theme/build-theme-from-seed';
import { buildSeedScopeVars } from './theme/color-scope/seed-scope';
import { buildScopeVars } from './theme/color-scope/style-builder';
import { APP_COLOR_NAMES, type AppColorName } from './theme/color-presets';

export { buildTheme, buildScopeVars, buildSeedScopeVars, buildThemeFromSeed };
export {
  APP_COLOR_NAMES,
  APP_COLOR_PRESETS,
  HANDLE_COLOR_NAMES,
  PREMIUM_COLOR_NAMES,
} from './theme/color-presets';
export { PALETTE_ENGINE, type ColorPalette, type PaletteRecipe } from './palette';
// A picture's colour: the engine's ranked seeds of an image (the page's `.imageSeed(_:)`, a server's from an uploaded avatar or banner).
export {
  seedHexFromImagePixels,
  seedsFromImagePixels,
  seedsFromRgbBytes,
} from './theme/color-engine/seed-from-image';

/**
 * The recipe a saved colour stands for, as a profile draws it: one of the presets by name (`amber` is `yellow`), or a seed for a hex colour
 * (`#rgb` widened); none for anything else.
 */
export function recipeOfColor(color: string): PaletteRecipe | undefined {
  const normalized = color.trim().toLowerCase();
  const name = normalized === 'amber' ? 'yellow' : normalized;
  if ((APP_COLOR_NAMES as readonly string[]).includes(name)) return { preset: name };
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(normalized)?.[1];
  if (!hex) return undefined;
  return { seed: `#${hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex}` };
}

/** A recipe's palette, solved as a view of it solves it (`theme.ts`): the same themes and scope variables, in both schemes. */
export function recipePalette(recipe: PaletteRecipe): ColorPalette {
  const scheme = (mode: 'light' | 'dark'): string[] => {
    const theme =
      recipe.seed !== undefined
        ? buildThemeFromSeed(recipe.seed, mode, undefined, undefined, {
            secondarySeed: undefined,
            tertiarySeed: undefined,
          })
        : buildTheme(recipe.preset as AppColorName, mode, false, undefined);
    const vars =
      recipe.seed !== undefined
        ? buildSeedScopeVars({
            seed: recipe.seed,
            variant: undefined,
            contrastLevel: undefined,
            secondarySeed: undefined,
            tertiarySeed: undefined,
            mode,
          })
        : buildScopeVars(recipe.preset as AppColorName, mode, undefined);
    const packed = packScheme(vars, theme);
    // The engine's variables are a palette's (`PALETTE_VARS`) or the engine changed without its palette: never send what would draw otherwise.
    if (!packed)
      throw new Error(
        `the engine's ${mode} scheme of ${JSON.stringify(recipe)} is not a palette of engine ${PALETTE_ENGINE}`,
      );
    return packed;
  };
  return { engine: PALETTE_ENGINE, recipe, light: scheme('light'), dark: scheme('dark') };
}

/** The palette of a saved colour (a preset's name or a hex colour), solved once where it is saved; none for a colour that is neither. */
export function colorPalette(color: string): ColorPalette | undefined {
  const recipe = recipeOfColor(color);
  return recipe && recipePalette(recipe);
}
