// The palette of the app's own colour (`App(colorPreset:)`), solved when the app is built: `bloom build web` puts the preset's palette here as it
// travels (`paint-engine/palette.ts`, `dom.rs`' bundler), so a page draws the app's colour on its first frame without the engine's solving
// (`theme.ts`). None where nothing built it (a test, `bloom dev web`): the colour is solved where the page runs.
import type { ColorPalette } from './paint-engine/palette';

export const BAKED_PALETTE: ColorPalette | undefined = undefined;
