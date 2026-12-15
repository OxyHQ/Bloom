// Bloom's colour and paint engine: the paints the DOM's controls are baked from (surfaces, buttons, menus, switches, text fields) for a
// theme. `scripts/dom/generate.ts` bakes the page's stylesheet with it, and `theme.ts` a view's own colour where the page runs. The themes
// a preset or a seed solves to are `solve.ts`, which a page loads only when a view names a colour it has not got (`theme.ts`).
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
export { resolveAmbientSurfaceFill, surfaceInk } from './styles/surface-levels';
export * as textField from './text-field';
export type { Theme } from './theme/types';
export type { SurfaceLevel } from './styles/surface-levels';
export type { BloomTone } from './appearance/types';
export type { AccentTone } from './theme/accent-colors';
export type { ButtonResolvedSize } from './button/shared';
