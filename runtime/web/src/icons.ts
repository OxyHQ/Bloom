// The glyphs the runtime's own nodes draw by name (a chevron, an admonition's mark). Their paths are the set's (`glyphs.ts`).
import {
  GlyphMetaBlockpano,
  GlyphMetaChevronrightpano,
  GlyphMetaInfopano,
  GlyphLightbulb,
  GlyphSentimentDissatisfied,
  GlyphWarning,
} from './glyphs';

/** Each glyph's path, on the 24-unit grid. */
export const GLYPHS: Readonly<Record<string, string>> = {
  chevronRight: GlyphMetaChevronrightpano,
  info: GlyphMetaInfopano,
  tip: GlyphLightbulb,
  warning: GlyphWarning,
  error: GlyphMetaBlockpano,
  apology: GlyphSentimentDissatisfied,
};
