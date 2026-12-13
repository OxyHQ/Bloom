// The glyphs the runtime's own nodes draw by name (a chevron, an admonition's mark). Their paths are the set's (`glyphs.ts`).
import {
  GlyphBlock,
  GlyphChevronRight,
  GlyphInfo,
  GlyphLightbulb,
  GlyphSentimentDissatisfied,
  GlyphWarning,
} from './glyphs';

/** Each glyph's path, on the 24-unit grid. */
export const GLYPHS: Readonly<Record<string, string>> = {
  chevronRight: GlyphChevronRight,
  info: GlyphInfo,
  tip: GlyphLightbulb,
  warning: GlyphWarning,
  error: GlyphBlock,
  apology: GlyphSentimentDissatisfied,
};
