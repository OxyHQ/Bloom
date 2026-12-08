// The DOM renderer shares the controls' material, typography and theme math with Bloom UI.
export { resolveSurfaceLayer } from '../surface/use-surface-layer';
export { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
export {
  compositeOnto,
  resolveSurfaceOptics,
  surfaceOpticsVars,
  translucentTint,
} from '../surface/shared';
export {
  resolveButtonPalette,
  resolveButtonGeometry,
  resolveButtonRamps,
  BUTTON_SHADOW,
} from '../button/shared';
export { resolveBloomColors } from '../appearance/colors';
export { resolveSwitchOffPaint } from '../switch/paint';
export { filterColor, parseLook } from '../surface/filter-color';
export { resolveAccentColors } from '../theme/accent-colors';
export { buttonMenuTint } from '../floating/menu-trigger-tint';
export { tintedMenuSurface } from '../floating/menu-surface-tint';
export { resolveMenuPalette } from '../floating/menu-palette';
export { fontFamilies } from '../fonts/tokens';
export { parseRgba } from '../theme/color-utils';
export { APP_COLOR_NAMES, HANDLE_COLOR_NAMES, PREMIUM_COLOR_NAMES } from '../theme/color-presets';
export { normalizeAvatarSkinColor } from '../agent-avatar/skin-color';
export { paintDeclarations } from '../theme/paint';
export { buildTheme } from '../theme/build-theme';
export { buildScopeVars } from '../theme/color-scope/style-builder';
export { buildSeedScopeVars } from '../theme/color-scope/seed-scope';
export { buildThemeFromSeed } from '../theme/build-theme-from-seed';
export { APP_COLOR_PRESETS } from '../theme/color-presets';
export { ThemeScopeContext } from '../theme/color-scope/context';
export { BloomThemeContext } from '../theme/context';
export type { Theme } from '../theme/types';
export { resolveAmbientSurfaceFill, useSurfaceSnapshot } from '../styles/surface-levels';
export type { SurfaceLevel } from '../styles/surface-levels';
export type { BloomTone } from '../appearance/types';
export type { AccentTone } from '../theme/accent-colors';
export type { ButtonResolvedSize } from '../button/shared';
export * as textField from './text-field';
