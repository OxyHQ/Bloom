// Bloom's colour and paint engine: the themes a preset or a seed solves to, and the paints the DOM's controls are baked from
// (surfaces, buttons, menus, switches, text fields). `scripts/dom/generate.ts` bakes the page's stylesheet with it, and
// `theme.ts` solves a view's own colour (`.colorPreset`) with the same functions where the page runs. A seed's (`.seed`, a tuned
// preset) is `seed.ts`, which a page loads when a view first asks for one.
export { resolveSurfaceLayer } from './surface/use-surface-layer';
export { resolveSurfaceMaterial } from './surface/resolve-surface-material';
export {
  compositeOnto,
  resolveSurfaceOptics,
  translucentTint,
} from './surface/shared';
export {
  resolveButtonPalette,
  resolveButtonGeometry,
  resolveButtonRamps,
} from './button/shared';
export { resolveBloomColors } from './appearance/colors';
export { resolveSwitchOffPaint } from './switch/paint';
export { filterColor, parseLook } from './surface/filter-color';
export { resolveAccentColors } from './theme/accent-colors';
export { buttonMenuTint } from './floating/menu-trigger-tint';
export { tintedMenuSurface } from './floating/menu-surface-tint';
export { resolveMenuPalette } from './floating/menu-palette';
export { fontFamilies } from './fonts/tokens';
export { parseRgba } from './theme/color-utils';
export { normalizeAvatarSkinColor } from './agent-avatar/skin-color';
export { paintDeclarations } from './theme/paint';
export {
  APP_COLOR_NAMES,
  APP_COLOR_PRESETS,
  HANDLE_COLOR_NAMES,
  PREMIUM_COLOR_NAMES,
} from './theme/color-presets';
export { buildTheme } from './theme/build-theme';
export { buildScopeVars } from './theme/color-scope/style-builder';
export { resolveAmbientSurfaceFill } from './styles/surface-levels';
export * as textField from './text-field';
export type { Theme } from './theme/types';
export type { SurfaceLevel } from './styles/surface-levels';
export type { BloomTone } from './appearance/types';
export type { AccentTone } from './theme/accent-colors';
export type { ButtonResolvedSize } from './button/shared';
