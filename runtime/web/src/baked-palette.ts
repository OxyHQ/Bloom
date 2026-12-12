// The palette of the app's own colour (`App(colorPreset:)`), solved when the app is built: `bloom build web` puts the preset's themes and scope
// variables here (`dom.rs`' bundler), so a page draws the app's colour on its first frame without the engine's solving (`theme.ts`). None where
// nothing built it (a test, `bloom dev web`): the colour is solved where the page runs.

/** A palette as data: its light and dark themes and its scope's variables (no `--color-*` aliases). */
export interface PaletteData {
  readonly theme: { readonly light: unknown; readonly dark: unknown };
  readonly vars: { readonly light: Record<string, string>; readonly dark: Record<string, string> };
}

export const BAKED_PALETTE: (PaletteData & { readonly preset: string }) | undefined = undefined;
