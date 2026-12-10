// Declarations of paint-engine.generated.js, Bloom's colour and paint engine: a bundle the React kit built, kept as the runtime's
// own file and edited in place (scripts/dom/generate.ts reads it). The kit's typed sources were deleted with it (77cb83628), so its
// values are declared loosely: what the runtime makes of them is checked by their output (the stylesheet the generator writes, the
// theme and paint tests), not by these types. A name the bundle exports is declared here, as it is in the bundle's `export { … }`.

type Loose = any;

/** A theme the engine builds (`buildTheme`, `buildThemeFromSeed`). */
export type Theme = Loose;
/** A surface's depth: the page 0, a card on it 1, a card on that 2… */
export type SurfaceLevel = number;
/** A control's tone (`neutral`, `accent`, `danger`…). */
export type BloomTone = Loose;
/** An accent's tone (an admonition's, a badge's). */
export type AccentTone = Loose;
/** A control size the engine resolves (`resolveButtonGeometry`). */
export type ButtonResolvedSize = Loose;
/** The text field's geometry, type and palette (the engine's `text-field`). */
export declare const textField: Loose;

export declare const APP_COLOR_NAMES: readonly string[];
export declare const APP_COLOR_PRESETS: Loose;
export declare const BUTTON_SHADOW: Loose;
export declare const BloomThemeContext: Loose;
export declare const HANDLE_COLOR_NAMES: readonly string[];
export declare const PREMIUM_COLOR_NAMES: readonly string[];
export declare const ThemeScopeContext: Loose;
export declare function buildScopeVars(...args: Loose[]): Loose;
export declare function buildSeedScopeVars(...args: Loose[]): Loose;
export declare function buildTheme(...args: Loose[]): Loose;
export declare function buildThemeFromSeed(...args: Loose[]): Loose;
export declare function buttonMenuTint(...args: Loose[]): Loose;
export declare function compositeOnto(...args: Loose[]): Loose;
export declare function filterColor(...args: Loose[]): Loose;
export declare const fontFamilies: Loose;
export declare function normalizeAvatarSkinColor(...args: Loose[]): Loose;
export declare function paintDeclarations(...args: Loose[]): Loose;
export declare function parseLook(...args: Loose[]): Loose;
export declare function parseRgba(...args: Loose[]): Loose;
export declare function resolveAccentColors(...args: Loose[]): Loose;
export declare function resolveAmbientSurfaceFill(...args: Loose[]): Loose;
export declare function resolveBloomColors(...args: Loose[]): Loose;
export declare function resolveButtonGeometry(...args: Loose[]): Loose;
export declare function resolveButtonPalette(...args: Loose[]): Loose;
export declare function resolveButtonRamps(...args: Loose[]): Loose;
export declare function resolveMenuPalette(...args: Loose[]): Loose;
export declare function resolveSurfaceLayer(...args: Loose[]): Loose;
export declare function resolveSurfaceMaterial(...args: Loose[]): Loose;
export declare function resolveSurfaceOptics(...args: Loose[]): Loose;
export declare function resolveSwitchOffPaint(...args: Loose[]): Loose;
export declare function tintedMenuSurface(...args: Loose[]): Loose;
export declare function translucentTint(...args: Loose[]): Loose;
export declare function useSurfaceSnapshot(...args: Loose[]): Loose;
