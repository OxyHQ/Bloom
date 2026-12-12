// The engine's solving: a preset's or a seed's light and dark themes and scope variables, through the HCT colour engine and Bloom's colour
// policy. A page does not start with it: the app's own preset is solved when the app is built (`baked-palette.ts`) and the page's own colour
// is kept from its last visit, so `theme.ts` loads it when a view first asks for another colour.
export { buildTheme } from './theme/build-theme';
export { buildScopeVars } from './theme/color-scope/style-builder';
export { buildSeedScopeVars } from './theme/color-scope/seed-scope';
export { buildThemeFromSeed } from './theme/build-theme-from-seed';
export {
  APP_COLOR_NAMES,
  APP_COLOR_PRESETS,
  HANDLE_COLOR_NAMES,
  PREMIUM_COLOR_NAMES,
} from './theme/color-presets';
