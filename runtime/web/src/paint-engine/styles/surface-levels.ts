/**
 * The surface LADDER: one answer to "what colour is the thing I am sitting on,
 * and what colour is the thing I put on top of it".
 *
 * Thirty families had each resolved that themselves, and the result was four
 * different dark "card on a page" fills in one tree — `#14171c` (chart cards),
 * `#23262b` (menus, fields, tab rails), `#2e353e` (`theme.colors.card`) and a
 * per-family mix — plus two light ones. Two of those collisions are not a
 * cosmetic drift but a disappearing act: a dark text field painted `n[800]`
 * inside a menu painted `n[800]` measured 1.000:1, and a tab rail painted
 * `n[800]` inside a queue panel painted `n[800]` measured ΔE 0. In both cases
 * the control had no shell at all.
 *
 * The fix is not another table of hexes. A control cannot know its own parent,
 * so the only durable form of the answer is RELATIVE: every step is computed
 * from the fill it lands on.
 *
 *   surfaceFillOn(theme, parent)   the next surface up — a field, a track, a tile
 *   hairlineOn(theme, parent)      the line that separates them
 *   surfaceTextOn(theme, parent)   text rungs that clear AA *on that fill*
 *
 * A step moves the parent fill toward the theme's own `text` colour by a fixed
 * alpha. That is deliberately the same move the neutral ramp makes, so nothing
 * new enters the palette — but it is anchored on the ACTUAL parent instead of a
 * ramp stop that happens to match one page colour.
 *
 * **Light and dark are one rule here, not two.** Moving toward `text` darkens a
 * light surface and lightens a dark one, which is what each mode wants; the
 * alphas differ only because a dark page has more headroom above it than a light
 * page has below white.
 *
 * ## The named rungs
 *
 * `resolveSurfaceLevel(theme, level)` names the four rungs a screen actually
 * uses, and the first two land on what Bloom already paints, so adopting the
 * API is not a repaint:
 *
 *   0  page          `theme.colors.background`
 *   1  card on page  light `theme.colors.card` (white), dark one step off the
 *                    page — `#212327` against the `#23262b` that
 *                    `floating/menu-palette` has always used, 1.03:1 apart
 *   2  card on card  one step off level 1 — a popover's inner tile, a field
 *   3  deep          one step off level 2
 *
 * The ladder is NOT monotonic in lightness. In light mode the first step goes
 * UP to white and every step after goes down; in dark every step goes up. What
 * is monotonic — and what the gate pins — is the SEPARATION between neighbours:
 * measured on `blue`, every adjacent pair separates by fill alone (light 1.11 /
 * 1.15 / 1.15, dark 1.23 / 1.30 / 1.30).
 *
 * 1.11:1 is a thin margin, and that is why every rung ALSO carries the `border`
 * that separates it from its parent (light 1.21 / 1.53 / 1.50). A surface either
 * separates by fill or it draws its hairline, and on a light page a card needs
 * the hairline. `surface-levels.test.ts` pins both mechanisms over every preset,
 * so losing either one goes red.
 *
 * ## The rung is a derivation; `fill` is the fact
 *
 * A rung ANSWERS the question from the page down, and for a control that only
 * needs a legible step off its parent that is enough. It is not enough for a
 * surface that must take the colour its container actually painted (a panel
 * paints `card`, which in dark mode is not rung 1): such a surface publishes its
 * exact fill (`resolveAmbientSurfaceFill`), and everything derived (the hairline,
 * the raised fill, the text rungs) is computed off that real parent.
 *
 * ## The same answer for CSS
 *
 * {@link SURFACE_FILL_VAR} (`--bloom-surface`) carries the published fill down
 * the DOM, so a stylesheet or a `::after` seam can follow the surface without a
 * colour threaded through. It is set on the element a surface paints, with
 * {@link surfaceFillVars}, never at `:root`, which would resolve once for the
 * whole document and defeat a colour scope (a subtree scoped to another preset
 * paints its own `--background`).
 */
import { resolvePaintMode, type ThemePaintModes } from '../theme/paint';
import type { AppColorName } from '../theme/color-presets';
import type { Theme } from '../theme/types';
import { contrastRatio, mixColors, quietText } from './color-contrast';

/** WCAG AA for body-size text. */
export const AA_TEXT = 4.5;
/** WCAG AAA-ish: the rung a SECONDARY label sits at, clearly quieter than the primary one. */
export const AA_TEXT_STRONG = 7;
/** WCAG AA for large text, icons and graphical objects (gridlines, tracks, rules). */
export const AA_GRAPHICAL = 3;

/**
 * How far one surface step moves its parent toward `theme.colors.text`.
 *
 * Tuned so that the step off the PAGE reproduces what Bloom already painted
 * there: light `#f3f3f7` → `#e6e6ea` (today's `n[200]`, 1.12:1) and dark
 * `#0c0e11` → `#21232a` (today's `n[800]`, 1.86:1). Dark takes the larger alpha
 * because a near-black page has the whole range above it while a light page has
 * only the sliver below white.
 */
const FILL_STEP = { light: 0.07, dark: 0.1 } as const;

/** The same move, further: a hairline has to read AS a line, not as another fill. */
const HAIRLINE_STEP = { light: 0.14, dark: 0.2 } as const;

/**
 * The next surface up from `parent` — a text field's fill, a progress track, a
 * stat tile, a hovered row. Always a visible step off whatever it is given.
 */
export function surfaceFillOn(theme: Theme, parent: string): string {
  const amount = FILL_STEP[theme.isDark ? 'dark' : 'light'];
  const step = mixColors(parent, theme.colors.text, amount);
  // Deep stacks and high-chroma seeds can run out of room toward the ink. Step back
  // toward the canvas instead of sacrificing text contrast or flattening the next layer.
  return contrastRatio(step, theme.colors.text) >= AA_TEXT
    ? step
    : mixColors(parent, theme.colors.background, amount * 2);
}

/** Keep a palette's quiet inks where they pass, including previously solved profile palettes.
 * Only the surface that needs a stronger ink pays for the contrast search. */
export function surfaceInk(theme: Theme, fill: string) {
  const quiet = (ink: string, floor: number) =>
    contrastRatio(ink, fill) >= AA_TEXT ? ink : quietText(fill, theme.colors.text, floor);
  return {
    '--muted-foreground': quiet(theme.colors.textSecondary, AA_TEXT_STRONG),
    '--faint-foreground': quiet(theme.colors.textTertiary, AA_TEXT),
    '--surface-hairline': hairlineOn(theme, fill),
  };
}

/** The hairline that reads on `parent` — a divider, a card edge, a tab rail. */
export function hairlineOn(theme: Theme, parent: string): string {
  return mixColors(parent, theme.colors.text, HAIRLINE_STEP[theme.isDark ? 'dark' : 'light']);
}

/** The text rungs legible on one fill. Every member is floored against that fill. */
export interface SurfaceTextPaint {
  /** The primary label — the theme's own text colour. */
  text: string;
  /** A secondary label: clearly quieter, still {@link AA_TEXT_STRONG}. */
  textSecondary: string;
  /** The quietest TEXT rung — captions, axis ticks, placeholders, counters. {@link AA_TEXT}. */
  textTertiary: string;
  /** Not text: gridlines, rules, a disabled glyph, a chart's own furniture. {@link AA_GRAPHICAL}. */
  textGraphical: string;
}

/**
 * The three text rungs plus the graphical one, resolved against `parent`.
 *
 * A ramp stop cannot do this job: `n[400]` clears AA on the page and measures
 * 2.42:1 on a chart card, because the card is not the page. Reading the rungs
 * off the fill they land on is the whole difference.
 */
export function surfaceTextOn(theme: Theme, parent: string): SurfaceTextPaint {
  const text = theme.colors.text;
  return {
    text,
    textSecondary: quietText(parent, text, AA_TEXT_STRONG),
    textTertiary: quietText(parent, text, AA_TEXT),
    textGraphical: quietText(parent, text, AA_GRAPHICAL),
  };
}

/** The four rungs a screen stacks. See the module comment for what each one is. */
export type SurfaceLevel = 0 | 1 | 2 | 3;

export interface SurfaceLevelPaint extends SurfaceTextPaint {
  level: SurfaceLevel;
  /** The fill at this rung. */
  background: string;
  /** The hairline that separates this rung from the one below it, and divides it internally. */
  border: string;
  /** The next fill UP — what a control placed on this rung paints itself. */
  raised: string;
}

/** The fill of one rung. Levels 0 and 1 are pinned to what Bloom already paints. */
function levelBackground(theme: Theme, level: SurfaceLevel): string {
  const page = theme.colors.background;
  if (level === 0) return page;
  // Level 1 is `card` in light (white) and a step off the page in dark, which is
  // byte-for-byte the surface `floating/menu-palette` has always used.
  const card = theme.isDark ? surfaceFillOn(theme, page) : theme.colors.card;
  if (level === 1) return card;
  const inner = surfaceFillOn(theme, card);
  return level === 2 ? inner : surfaceFillOn(theme, inner);
}

/** Everything a surface paints, given the fill it actually has. */
function paintOn(theme: Theme, level: SurfaceLevel, background: string): SurfaceLevelPaint {
  return {
    level,
    background,
    border: hairlineOn(theme, background),
    raised: surfaceFillOn(theme, background),
    ...surfaceTextOn(theme, background),
  };
}

/** The four rungs, per palette and mode: what a rung paints is read from nothing else. */
const resolvedLevels = new WeakMap<
  Theme['colors'],
  { isDark: boolean; levels: SurfaceLevelPaint[] }
>();

/**
 * Everything one rung paints. Pure, so it can be walked over every preset × mode,
 * and computed once per palette and mode: the contrast search behind it is
 * measurable, and every row's lens menu asks for it as it mounts.
 */
export function resolveSurfaceLevel(theme: Theme, level: SurfaceLevel): SurfaceLevelPaint {
  let entry = resolvedLevels.get(theme.colors);
  if (entry?.isDark !== theme.isDark) {
    entry = { isDark: theme.isDark, levels: [] };
    resolvedLevels.set(theme.colors, entry);
  }
  entry.levels[level] ??= paintOn(theme, level, levelBackground(theme, level));
  return entry.levels[level];
}

/**
 * The CSS custom property carrying the published surface fill to a web subtree.
 *
 * Named like `--bloom-ring-offset` (its opposite number: a CONTAINER publishes
 * this one, a CONTROL consumes that one, and they are the same colour) rather
 * than like a palette token — it is not one. `--surface` is already a token, and
 * this deliberately does not shadow it.
 */
export const SURFACE_FILL_VAR = '--bloom-surface';

/**
 * How to REFERENCE the published fill from CSS (web only):
 *
 * ```
 * background-color: var(--bloom-surface, var(--background));
 * ```
 *
 * The fallback is what makes it safe: the variable exists only where a container
 * published one, so outside every surface — and in a `BloomColorScope` subtree
 * that owns no surface of its own — this resolves to the page. Both halves
 * substitute at the USING element, so a scoped subtree gets the scope's
 * `--background`, not the document root's.
 */
export const SURFACE_FILL_CSS = `var(${SURFACE_FILL_VAR}, var(--background))`;

/**
 * The variables a surface puts on the element it paints, so CSS below it can read {@link SURFACE_FILL_CSS}: on the same element
 * as the fill, so the two never disagree. `undefined` in, `undefined` out: a surface that cannot name its own colour publishes
 * no variable rather than a wrong one.
 */
export function surfaceFillVars(fill: string | undefined): Record<string, string> | undefined {
  if (fill === undefined) return undefined;
  return { [SURFACE_FILL_VAR]: fill };
}

/** What a container publishes: the rung, and the fill if it knows it exactly. */
interface AmbientSurface {
  level: SurfaceLevel;
  /** The colour the container actually painted, or `null` to use the rung's. */
  fill: string | null;
  fillModes?: ThemePaintModes<string>;
}

/** The exact fill a surface publishes for this document palette (including prepaint). */
export function resolveAmbientSurfaceFill(
  theme: Theme,
  surface: AmbientSurface,
  mode: 'light' | 'dark',
  preset?: AppColorName,
): string {
  return (
    (surface.fillModes ? resolvePaintMode(surface.fillModes, mode, preset) : undefined) ??
    surface.fill ??
    levelBackground(theme, surface.level)
  );
}
