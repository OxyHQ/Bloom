import { surfaceFillOn } from '../styles/surface-levels';
import { resolveSurfaceFill, resolveSurfaceTint } from '../surface/shared';

import { resolveBloomColors } from '../appearance/colors';
import type { BloomAppearance, BloomTone, BloomControlDensity } from '../appearance/types';
import { CONTROL_LABEL_TYPE, MENU_GEOMETRY } from '../appearance/control-geometry';

import { borderRadius, animation } from '../styles/tokens';
import { parseRgba, withAlpha } from '../theme/color-utils';
import { TYPE_SCALE, type TypeScaleStyle, type TypeScaleVariant } from '../typography/scale';
import { srgbToOklch, type Oklch, oklchToRgbString } from '../theme/color-space';
import { mixColors } from '../styles/color-contrast';
import type { Theme } from '../theme/types';

/** Geometry shared by web and native: xs 24, sm 32, md 36, lg 44.
 * Icon actions are squares; native expands compact touch targets with hitSlop.
 */

/** Coarse web controls reserve this real layout box; native uses platform hitSlop. */
export const BUTTON_TOUCH_TARGET = 44;

/** Every size is a full pill. */
export const BUTTON_RADIUS = borderRadius.full;

export type ButtonResolvedSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonGeometry {
  height: number;
  paddingHorizontal: number;
  gap: number;
  iconSize: number;
  labelPaddingHorizontal: number;
  /** The `text-*` ramp step; the four fields below are read from it. */
  type: TypeScaleVariant;
  fontSize: number;
  lineHeight: number;
  /** Any ramp weight — `textVariant` can name a step outside the sizes' own. */
  fontWeight: TypeScaleStyle['fontWeight'];
  letterSpacing: number;
  /** Icon-only width grows with the border (content-derived), vs forced square. */
}

function typeFields(type: TypeScaleVariant) {
  const t = TYPE_SCALE[type];
  return {
    type,
    fontSize: t.fontSize,
    lineHeight: t.lineHeight,
    fontWeight: t.fontWeight,
    letterSpacing: t.letterSpacing,
  };
}

/**
 * The geometry a button paints from: the size's row, with the four TYPE fields
 * replaced when the caller named a `textVariant`. Height, padding, gap and icon
 * size stay the SIZE's — a ramp step is a label, not a geometry.
 */
export function resolveButtonGeometry(
  size: ButtonResolvedSize | number,
  textVariant?: TypeScaleVariant,
  density: BloomControlDensity = 'default',
  touch = false,
): ButtonGeometry {
  if (typeof size === 'number') {
    const height = Number.isFinite(size) && size > 0 ? size : BUTTON_GEOMETRY.md.height;
    const base = { ...BUTTON_GEOMETRY.md, height, iconSize: Math.round(height * 0.6) };
    return textVariant ? { ...base, ...typeFields(textVariant) } : base;
  }
  const base = BUTTON_GEOMETRY[size];
  const contextual =
    density === 'compact'
      ? {
          ...base,
          height: Math.max(MENU_GEOMETRY[size].height, touch ? BUTTON_TOUCH_TARGET : 0),
          iconSize: size === 'xs' ? 14 : size === 'lg' ? 20 : 16,
          labelPaddingHorizontal: 0,
          ...typeFields(CONTROL_LABEL_TYPE[size]),
        }
      : base;
  return textVariant ? { ...contextual, ...typeFields(textVariant) } : contextual;
}

const CANONICAL_BUTTON_GEOMETRY: Record<ButtonResolvedSize, ButtonGeometry> = {
  xs: {
    height: 24,
    paddingHorizontal: 8,
    gap: 2,
    iconSize: 14,
    labelPaddingHorizontal: 2,
    ...typeFields('caption-1-semibold'),
  },
  sm: {
    height: 32,
    paddingHorizontal: 8,
    gap: 2,
    iconSize: 18,
    labelPaddingHorizontal: 2,
    ...typeFields('body-medium'),
  },
  md: {
    height: 36,
    paddingHorizontal: 8,
    gap: 2,
    iconSize: 20,
    labelPaddingHorizontal: 4,
    ...typeFields('body-medium'),
  },
  lg: {
    height: 44,
    paddingHorizontal: 12,
    gap: 2,
    iconSize: 20,
    labelPaddingHorizontal: 4,
    ...typeFields('headline-medium'),
  },
};
export const BUTTON_GEOMETRY = {
  ...CANONICAL_BUTTON_GEOMETRY,
  small: CANONICAL_BUTTON_GEOMETRY.sm,
  medium: CANONICAL_BUTTON_GEOMETRY.md,
  large: CANONICAL_BUTTON_GEOMETRY.lg,
};

/**
 * A round background/tertiary disc with a hand-drawn two-stroke X in its own
 * viewBox, so the stroke is a true pixel value at every size.
 */

export const BUTTON_TRANSITION_MS = animation.duration.fast;

/** A two-stop, top-to-bottom gradient. */
export type ButtonGradient = readonly [top: string, bottom: string];

/** One interaction state of a button. */
export interface ButtonStatePaint {
  /** Solid fill, or the gradient's top colour when `gradient` is set. */
  background: string;
  surface?: boolean;
  gradient: ButtonGradient | null;
  border: string;
  foreground: string;
}

export interface ButtonPalette {
  rest: ButtonStatePaint;
  hover: ButtonStatePaint;
  active: ButtonStatePaint;
  disabled: ButtonStatePaint;
  /** Border width at every state — 1 for the bordered variants, 0 otherwise. */
  borderWidth: number;
  /** Whether the enabled states carry the xs drop shadow. */
  shadow: boolean;
  /** The keyboard focus ring colour (accent-500). */
  ring: string;
  /** Opacity of the whole control when disabled (`icon`: 0.6). */
  disabledOpacity?: number;
}

const TRANSPARENT = 'rgba(0, 0, 0, 0)';

// ---------------------------------------------------------------------------
//  Tonal ramps — Bloom's colours
//
//  Every state paints from a Tailwind ramp (`accent-50…950`,
//  `red-*`, `neutral-*`). Bloom's theme carries ONE colour per role, so each
//  ramp is rebuilt around it in OKLCH: the theme colour IS the 500 stop, and
//  every other stop takes Tailwind's own lightness and chroma for that step
//  (chroma as a ratio of the 500's, so a muted preset stays muted) at the theme
//  colour's hue. The stops a gradient pairs with 500 (400, 600, 700) keep
//  Tailwind's lightness OFFSET from 500 instead, so the gradient has the same
//  depth whatever lightness the preset's colour sits at.
// ---------------------------------------------------------------------------

export type RampStop = 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950;
export type Ramp = Record<RampStop, string>;
type Stop = RampStop;
export type RampTable = Record<Stop, readonly [l: number, c: number]>;

/** Tailwind v4 `blue-*` — the default accent. */
export const ACCENT_TABLE: RampTable = {
  50: [0.97, 0.014],
  100: [0.932, 0.032],
  200: [0.882, 0.059],
  300: [0.809, 0.105],
  400: [Math.SQRT1_2, 0.165],
  500: [0.623, 0.214],
  600: [0.546, 0.245],
  700: [0.488, 0.243],
  800: [0.424, 0.199],
  900: [0.379, 0.146],
  950: [0.282, 0.091],
};

/**
 * The `neutral-*` lightness ramp, with two overrides (100 `#f7f7f7`, 200
 * `#ebebeb`). Chroma is not Tailwind's zero: the neutrals take the tint of the
 * theme's own text colour, so they belong to the preset.
 */
const NEUTRAL_LIGHTNESS: Record<Stop, number> = {
  50: 0.985,
  100: 0.975,
  200: 0.943,
  300: 0.87,
  400: 0.708,
  500: 0.556,
  600: 0.439,
  700: 0.371,
  800: 0.269,
  900: 0.205,
  950: 0.145,
};

const RELATIVE_STOPS = new Set<Stop>([400, 600, 700]);
const STOPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

function toOklch(color: string): Oklch | null {
  const rgba = parseRgba(color);
  return rgba ? srgbToOklch(rgba) : null;
}

/**
 * A Tailwind-shaped ramp around one theme colour (the 500 stop). Pass
 * {@link ACCENT_TABLE} for an accent/status hue, {@link DANGER_TABLE} for red.
 */
export function colorRamp(color: string, table: RampTable): Ramp {
  const base = toOklch(color);
  const ramp = {} as Ramp;
  const [baseL, baseC] = table[500];
  for (const stop of STOPS) {
    if (stop === 500 || !base) {
      ramp[stop] = color;
      continue;
    }
    const [l, c] = table[stop];
    const lightness = RELATIVE_STOPS.has(stop) ? base.l + (l - baseL) : l;
    ramp[stop] = oklchToRgbString({
      l: Math.min(0.99, Math.max(0.05, lightness)),
      c: base.c * (c / baseC),
      h: base.h,
    });
  }
  return ramp;
}

/** The `neutral-*` lightness ramp, tinted by a theme colour (normally `text`). */
export function neutralRamp(tintSource: string): Ramp {
  const tint = toOklch(tintSource);
  const c = Math.min(tint?.c ?? 0, 0.01);
  const h = tint?.h ?? 0;
  const ramp = {} as Ramp;
  for (const stop of STOPS) ramp[stop] = oklchToRgbString({ l: NEUTRAL_LIGHTNESS[stop], c, h });
  return ramp;
}

/**
 * The two ramps every control here paints from: the accent (around
 * `primary`) and the neutrals (tinted by `text`). Shared with `button-group`.
 */
export function resolveButtonRamps(theme: Theme): { accent: Ramp; neutral: Ramp } {
  return {
    accent: colorRamp(theme.colors.primary, ACCENT_TABLE),
    neutral: neutralRamp(theme.colors.text),
  };
}

/** Shared semantic recipe. Color and fill are independent axes. */
/** Resolve the shared appearance/tone contract. */
export const resolveButtonPalette = resolveCanonicalButtonPalette;

/** Semantic pairs remain authoritative; translucent subtle fills are composited once. */
export function resolveCanonicalButtonPalette(
  appearance: BloomAppearance,
  theme: Theme,
  tone: BloomTone = 'accent',
  colors?: { background: string; foreground: string },
  neutralFill?: string,
  material: 'surface' | 'flat' | 'shared' | 'lens' = 'surface',
): ButtonPalette {
  if (material === 'shared') {
    const base = resolveCanonicalButtonPalette(
      appearance,
      theme,
      tone,
      colors,
      neutralFill,
      'surface',
    );
    return {
      ...base,
      rest: {
        ...base.rest,
        background: 'transparent',
        border: TRANSPARENT,
        gradient: null,
        surface: false,
      },
      hover: { ...base.hover, border: TRANSPARENT, gradient: null, surface: false },
      active: { ...base.active, border: TRANSPARENT, gradient: null, surface: false },
      disabled: {
        ...base.disabled,
        background: 'transparent',
        border: TRANSPARENT,
        gradient: null,
        surface: false,
      },
      borderWidth: 0,
      shadow: false,
    };
  }
  const c = theme.colors;
  const pair = colors ?? resolveBloomColors(c, tone, appearance);
  if (material === 'flat' && appearance !== 'plain') {
    const semantic = resolveBloomColors(c, tone, appearance);
    const alpha = parseRgba(pair.background)?.a ?? 1;
    const state = (amount: number): ButtonStatePaint => ({
      background:
        amount === 0 || pair.background === 'transparent'
          ? pair.background
          : withAlpha(mixColors(pair.background, '#000000', amount), alpha),
      foreground: pair.foreground,
      border: appearance === 'outline' ? semantic.border : TRANSPARENT,
      gradient: null,
      surface: false,
    });
    return {
      rest: state(0),
      hover: state(0.04),
      active: state(0.08),
      disabled: {
        background: appearance === 'outline' ? TRANSPARENT : c.backgroundSecondary,
        foreground: c.textTertiary,
        border: appearance === 'outline' ? c.border : TRANSPARENT,
        gradient: null,
        surface: false,
      },
      disabledOpacity: 1,
      borderWidth: appearance === 'outline' ? 1 : 0,
      shadow: false,
      ring: tone === 'support' ? c.secondary : tone === 'action' ? c.tertiary : c.primary,
    };
  }
  // Outline: no fill and the theme's border, one pixel, at rest (the solid material's hairline, as Android and iOS draw it); a press or a
  // hover lays the tone's subtle wash under its label. No shadow.
  if (appearance === 'outline' && !colors) {
    const wash = resolveBloomColors(c, tone, 'subtle').background;
    const ink = tone === 'neutral' ? c.text : pair.foreground;
    const state = (background: string): ButtonStatePaint => ({
      background,
      foreground: ink,
      border: c.border,
      gradient: null,
      surface: false,
    });
    return {
      rest: state('transparent'),
      hover: state(wash),
      active: state(wash),
      disabled: {
        background: 'transparent',
        foreground: c.textTertiary,
        border: c.border,
        gradient: null,
        surface: false,
      },
      disabledOpacity: 1,
      borderWidth: 1,
      shadow: false,
      ring: tone === 'support' ? c.secondary : tone === 'action' ? c.tertiary : c.primary,
    };
  }
  const surface = appearance !== 'plain';
  const neutral = tone === 'neutral' && !colors;
  const tint =
    appearance === 'outline' && !colors
      ? resolveBloomColors(c, tone, 'subtle').background
      : pair.background;
  const fill = resolveSurfaceFill(tint, c.card);
  const neutralBase = neutralFill ?? c.card;
  const neutralHover = neutralFill ? surfaceFillOn(theme, neutralBase) : c.backgroundSecondary;
  const neutralActive = neutralFill ? surfaceFillOn(theme, neutralHover) : c.backgroundTertiary;
  const semanticAlpha = colors ? (parseRgba(tint)?.a ?? 1) : 1;
  const paint = (state: 0 | 1 | 2): ButtonStatePaint => ({
    background: !surface
      ? state
        ? colors && tint !== 'transparent' && semanticAlpha > 0
          ? pair.background
          : resolveBloomColors(c, tone, 'subtle').background
        : 'transparent'
      : resolveSurfaceTint(
          neutral
            ? [neutralBase, neutralHover, neutralActive][state]!
            : state === 0
              ? colors
                ? tint
                : fill
              : withAlpha(
                  mixColors(fill, state === 1 ? '#ffffff' : '#000000', state === 1 ? 0.06 : 0.08),
                  semanticAlpha,
                ),
        ),
    foreground: neutral
      ? appearance === 'plain' && state === 0
        ? c.textSecondary
        : c.text
      : pair.foreground,
    border: TRANSPARENT,
    gradient: null,
    surface,
  });
  return {
    rest: paint(0),
    hover: paint(1),
    active: paint(2),
    disabled: {
      background: surface ? resolveSurfaceTint(neutralHover) : TRANSPARENT,
      foreground: c.textTertiary,
      border: TRANSPARENT,
      gradient: null,
      surface,
    },
    disabledOpacity: 1,
    borderWidth: 0,
    shadow: surface,
    ring: tone === 'support' ? c.secondary : tone === 'action' ? c.tertiary : c.primary,
  };
}
