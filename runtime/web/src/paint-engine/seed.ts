// A theme solved from any colour (`.seed`, and a preset tuned by `.variant` or `.contrast`, which is solved as its seed): what `theme.ts`
// loads when a view first asks for one, so a page whose views only name presets never carries it.
export { buildSeedScopeVars } from './theme/color-scope/seed-scope';
export { buildThemeFromSeed } from './theme/build-theme-from-seed';
