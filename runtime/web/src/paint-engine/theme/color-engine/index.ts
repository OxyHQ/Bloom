/**
 * Bloom colour engine: a dependency-free tonal colour system (HCT, tonal palettes and dynamic roles) reimplemented from
 * the Material Color Utilities algorithm (Apache-2.0). Give it any seed colour and it derives a full, WCAG-legible set of
 * roles for light and dark at any contrast level.
 *
 * What the themes read of it. The ports underneath (`Hct`, `TonalPalette`, `DynamicScheme`, `ColorRole`) are imported from
 * their own modules by the files that need them.
 */
export type { SchemeVariant, AccentSources } from './scheme-variants';
export type { RoleName } from './color-roles';
export { argbFromHex, hexFromArgb } from './color-utils';
export { generateRoleColors } from './generate-role-colors';
export type { RoleColors, GenerateOptions } from './generate-role-colors';
