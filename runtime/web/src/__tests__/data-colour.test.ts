// A colour that comes as data (ADR 0019): a person's colour (a mail label's, a calendar's) is drawn as a view's `.seed(seedColor(value))`,
// whose `.primary` the colour engine solves from that seed for the theme in front. These are the ADR's cases: Inbosh's ten label swatches,
// on the pages of a few app presets, light and dark. The ink keeps the swatch's hue and reaches text contrast (4.5:1) on the page and a
// glyph's (3:1) on its cards, as the theme's own accent does; a pale yellow darkens on white and a navy lightens at night. The engine
// written in Bloom (runtime/theme-engine), which Android and iOS draw from, is held to the same solver by its goldens, so the table holds
// there too.
import { buildThemeFromSeed } from '../paint-engine/theme/build-theme-from-seed';
import { parseRgb } from '../paint-engine/theme/color-utils';
import { srgbToOklch } from '../paint-engine/theme/color-space';

/** Inbosh's label swatches (Settings → Labels, `LABEL_COLORS`). */
const SWATCHES = [
  '#4285f4',
  '#ea4335',
  '#fbbc04',
  '#34a853',
  '#ff6d01',
  '#46bdc6',
  '#7b1fa2',
  '#c2185b',
  '#795548',
  '#607d8b',
];
/** The pages they land on: a few presets' seeds (blue is Inbosh's, oxy Oxy's, green a light page with a strong tint). */
const PAGES = { blue: '#1D9BF0', oxy: '#C46EDE', green: '#10B981' };
const MODES = ['light', 'dark'] as const;

function rgb(color: string): { r: number; g: number; b: number } {
  if (color.startsWith('#')) {
    const n = Number.parseInt(color.slice(1, 7), 16);
    return { r: n >> 16, g: (n >> 8) & 255, b: n & 255 };
  }
  const parsed = parseRgb(color);
  if (!parsed) throw new Error(`not a colour: ${color}`);
  return parsed;
}

function luminance(color: string): number {
  const { r, g, b } = rgb(color);
  const lin = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function hueDistance(a: string, b: string): number {
  const d = Math.abs(srgbToOklch(rgb(a)).h - srgbToOklch(rgb(b)).h) % 360;
  return d > 180 ? 360 - d : d;
}

describe('a colour that comes as data (.seed of a person colour)', () => {
  for (const mode of MODES) {
    for (const [preset, pageSeed] of Object.entries(PAGES)) {
      const page = buildThemeFromSeed(pageSeed, mode).colors;
      test.each(SWATCHES)(
        `${mode}, on ${preset}'s page: %s reads as the theme's own accent does and keeps its hue`,
        (swatch) => {
          const ink = buildThemeFromSeed(swatch, mode).colors.primary;
          // Text on the page; a glyph (3:1, WCAG's non-text contrast) on a card, which is all the theme's own `.primary` promises there
          // (blue's is 4.4:1 and oxy's 3.7:1 on their dark cards).
          expect(contrast(ink, page.background)).toBeGreaterThanOrEqual(4.5);
          expect(contrast(ink, page.card)).toBeGreaterThanOrEqual(3);
          // The greys of the set (#607d8b, #795548) have little chroma, so their hue is the loosest.
          const chroma = srgbToOklch(rgb(swatch)).c;
          expect(hueDistance(ink, swatch)).toBeLessThanOrEqual(chroma < 0.08 ? 30 : 15);
        },
      );
    }
  }

  test('a pale yellow darkens on a light page and a navy lightens on a dark one', () => {
    const yellow = buildThemeFromSeed('#fbbc04', 'light').colors.primary;
    expect(luminance(yellow)).toBeLessThan(luminance('#fbbc04'));
    const navy = buildThemeFromSeed('#1a237e', 'dark').colors.primary;
    expect(luminance(navy)).toBeGreaterThan(luminance('#1a237e'));
  });
});
