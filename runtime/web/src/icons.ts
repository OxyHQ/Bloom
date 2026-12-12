// The glyphs the runtime's own nodes draw by name (a chevron, an admonition's mark), and the glyphs of Bloom's set that are not a
// 24-unit fill. Their paths are the set's (`glyphs.ts`).
import {
  LikeFillIcon,
  LikeIcon,
  ReplyIcon,
  RiAlertLine,
  RiArrowRightSLine,
  RiEmotionUnhappyLine,
  RiForbidLine,
  RiInformationLine,
  RiLightbulbLine,
} from './glyphs';

/** Each glyph's path, in a 24-unit viewBox. */
export const GLYPHS: Readonly<Record<string, string>> = {
  chevronRight: RiArrowRightSLine,
  info: RiInformationLine,
  tip: RiLightbulbLine,
  warning: RiAlertLine,
  error: RiForbidLine,
  apology: RiEmotionUnhappyLine,
};

/** The glyphs that are not a 24-unit fill, by path: [viewBox, stroke width, linecap, linejoin] (the own icons: the heart is an 18-unit outline stroked 1.8 wide). */
export const GLYPH_STYLES: Readonly<Record<string, readonly [number, number, string, string]>> = {
  [LikeFillIcon]: [18, 0, 'butt', 'miter'],
  [LikeIcon]: [18, 1.8, 'butt', 'miter'],
  [ReplyIcon]: [18, 1.5, 'butt', 'miter'],
};
