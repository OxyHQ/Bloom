import { IS_WEB } from '../styles/platform';
import { surfaceFillOn } from '../styles/surface-levels';
import { neutralControlTint } from '../surface/material-tokens';
import { resolveSurfaceFill, resolveSurfaceTint } from '../surface/shared';
import { isValidElement, type ReactNode } from 'react';

import { resolveBloomColors } from '../appearance/colors';
import type { BloomAppearance, BloomTone, BloomControlDensity } from '../appearance/types';
import { CONTROL_LABEL_TYPE, MENU_GEOMETRY } from '../appearance/control-geometry';

import { borderRadius, animation } from '../styles/tokens';
import { parseRgba, withAlpha } from '../theme/color-utils';
import { TYPE_SCALE, type TypeScaleStyle, type TypeScaleVariant } from '../typography/scale';
import { srgbToOklch, type Oklch, oklchToRgbString } from '../theme/color-space';
import { mixColors } from '../styles/color-contrast';
import type { Theme } from '../theme/types';
import type { ButtonLinkTone, ButtonUnderline } from './types';
import type { BloomIconComponent } from '../icons/icon-component';

/** Geometry shared by web and native: xs 24, sm 32, md 36, lg 44.
 * Icon actions are squares; native expands compact touch targets with hitSlop.
 */

/** Coarse web controls reserve this real layout box; native uses platform hitSlop. */
export const BUTTON_TOUCH_TARGET = 44;

/** Reserved web touch space outside the visible control; native uses hitSlop. */
export function buttonTouchVisualInset(visualHeight: number, touch: boolean): number {
  return IS_WEB && touch ? Math.max(0, (BUTTON_TOUCH_TARGET - visualHeight) / 2) : 0;
}

/**
 * The size of a control on the floating material under a finger (a floating header's controls and groups,
 * the language's floating button styles): `lg`, 44pt, Apple's iOS 26 and 27 bar buttons, measured at 44pt.
 * Under a finger the standard tap target is the visible control itself. Under a fine pointer the control is
 * `FINE_POINTER_FLOATING_CONTROL_SIZE` instead (`floatingControlSize`).
 */
export const FLOATING_CONTROL_SIZE: ButtonResolvedSize = 'lg';

/**
 * The size of a floating control under a fine pointer (a desktop browser, an OxyOS window): `md`, 36, the size
 * of every other control there. A pointer hits the control itself, as Apple's pointer controls do: no
 * invisible 44 box around it, so a floating header never takes a click meant for the page under its edge.
 * 36 is above WCAG 2.5.8's 24 floor.
 */
export const FINE_POINTER_FLOATING_CONTROL_SIZE: ButtonResolvedSize = 'md';

/**
 * A floating control's size for the input driving it: `lg` (44) under a finger, `md` (36) under a fine
 * pointer. The control decides it, never its caller. `touch` is `useTouchInput()`.
 */
export function floatingControlSize(touch: boolean): ButtonResolvedSize {
  return touch ? FLOATING_CONTROL_SIZE : FINE_POINTER_FLOATING_CONTROL_SIZE;
}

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
 * The `icon` variant. It keeps a fixed square (`size-9` / `size-8`, border
 * included) and a SMALLER glyph at `small` than `Button` does (16 vs 18).
 */
export const ICON_BUTTON_ICON_SIZE: Record<ButtonResolvedSize, number> = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 20,
};

/**
 * The `link` variant: no container, the label on the ramp step of its size,
 * icons 20 / 18 / 14, a 4px gap, underline (offset 3) on hover.
 */
export const LINK_BUTTON_GAP = 4;
export const LINK_BUTTON_UNDERLINE_OFFSET = 3;

/**
 * A round background/tertiary disc with a hand-drawn two-stroke X in its own
 * viewBox, so the stroke is a true pixel value at every size.
 */

export const BUTTON_TRANSITION_MS = animation.duration.fast;

/**
 * The sliding thumb of a segmented control — the sidebar theme toggle and the
 * sidebar's mode switcher — so the two move at one speed on one curve.
 */
export const SEGMENTED_THUMB_MS = 200;
/** Control points for `Easing.bezier(...)` — the constant itself stays out of
 * this module, which every family imports and which must not pull Reanimated in. */
export const SEGMENTED_THUMB_EASE_BEZIER = [0.25, 0.1, 0.25, 1] as const;

/** Tailwind v4 `shadow-xs`, and its dark-mode override. */
export const BUTTON_SHADOW = {
  light: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
  dark: '0 1px 2px 0 rgb(0 0 0 / 0.18)',
} as const;

/** A two-stop, top-to-bottom gradient. */
export type ButtonGradient = readonly [top: string, bottom: string];

/** One interaction state of a button. */
export interface ButtonStatePaint {
  /** Solid fill, or the gradient's top colour when `gradient` is set. */
  background: string;
  surface?: boolean;
  /** Controls with a semantic pair keep that pair intact under the outline. */
  opaqueTint?: boolean;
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

/** Tailwind v4 `red-*` — the danger colour. */
export const DANGER_TABLE: RampTable = {
  50: [0.971, 0.013],
  100: [0.936, 0.032],
  200: [0.885, 0.062],
  300: [0.808, 0.114],
  400: [0.704, 0.191],
  500: [0.637, 0.237],
  600: [0.577, 0.245],
  700: [0.505, 0.213],
  800: [0.444, 0.177],
  900: [0.396, 0.141],
  950: [0.258, 0.092],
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

/** Link actions retain their inline foreground and never add hover fill. */
export function resolveLinkButtonPalette(theme: Theme, tone: ButtonLinkTone): ButtonPalette {
  const palette = resolveCanonicalButtonPalette(
    'plain',
    theme,
    tone === 'primary' ? 'accent' : 'neutral',
  );
  const foreground =
    tone === 'primary'
      ? theme.colors.primary
      : tone === 'text'
        ? theme.colors.text
        : theme.colors.textSecondary;
  return {
    ...palette,
    rest: { ...palette.rest, foreground },
    hover: {
      ...palette.hover,
      foreground: tone === 'text' ? theme.colors.textSecondary : foreground,
      background: 'transparent',
    },
    active: {
      ...palette.active,
      foreground: tone === 'text' ? theme.colors.textSecondary : foreground,
      background: 'transparent',
    },
  };
}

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
      ring: tone === 'support' ? c.secondary : tone === 'action' ? c.tertiary : c.primary,
    };
  }
  const surface = appearance !== 'plain';
  const neutral = tone === 'neutral' && !colors;
  const solid = appearance === 'solid' && !neutral && !colors;
  const tint =
    appearance === 'outline' && !colors
      ? resolveBloomColors(c, tone, 'subtle').background
      : pair.background;
  const fill = resolveSurfaceFill(tint, c.card);
  const neutralBase = neutralFill ?? c.card;
  const neutralHover = neutralFill ? surfaceFillOn(theme, neutralBase) : c.backgroundSecondary;
  const neutralActive = neutralFill ? surfaceFillOn(theme, neutralHover) : c.backgroundTertiary;
  const semanticAlpha = colors ? (parseRgba(tint)?.a ?? 1) : 1;
  const background = (state: 0 | 1 | 2): string => {
    if (!surface) {
      if (state === 0) return 'transparent';
      return colors && tint !== 'transparent' && semanticAlpha > 0
        ? pair.background
        : resolveBloomColors(c, tone, 'subtle').background;
    }
    // Keep the semantic pair together. A second veil would break the contrast of the label.
    if (solid) return state === 0 ? tint : mixColors(tint, '#000000', state * 0.04);
    if (neutral) {
      if (state === 0) return IS_WEB ? neutralControlTint(theme) : neutralBase;
      return resolveSurfaceTint(state === 1 ? neutralHover : neutralActive);
    }
    if (state === 0) return resolveSurfaceTint(colors ? tint : fill);
    return resolveSurfaceTint(
      withAlpha(
        mixColors(fill, state === 1 ? '#ffffff' : '#000000', state === 1 ? 0.06 : 0.08),
        semanticAlpha,
      ),
    );
  };
  const paint = (state: 0 | 1 | 2): ButtonStatePaint => ({
    background: background(state),
    opaqueTint: solid,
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
    ring: tone === 'support' ? c.secondary : tone === 'action' ? c.tertiary : c.primary,
  };
}

/** Elements are content; function, memo and forwardRef icons are components. */
export function isIconComponent(icon: ReactNode | BloomIconComponent): icon is BloomIconComponent {
  return (
    typeof icon === 'function' ||
    (typeof icon === 'object' && icon !== null && !isValidElement(icon) && '$$typeof' in icon)
  );
}

export function resolveButtonUnderline(
  isLink: boolean,
  underline: ButtonUnderline | undefined,
): ButtonUnderline {
  if (underline !== undefined) return underline;
  return isLink ? 'hover' : 'none';
}

/** State overrides are applied to the same palette for every Button presentation. */
export function resolveButtonOverrides(
  base: ButtonPalette,
  overrides: Pick<
    import('./types').ButtonProps,
    | 'color'
    | 'hoverColor'
    | 'activeColor'
    | 'activeHoverColor'
    | 'fill'
    | 'hoverFill'
    | 'ring'
    | 'disabledOpacity'
  >,
) {
  const {
    color,
    hoverColor,
    activeColor,
    activeHoverColor,
    fill,
    hoverFill,
    ring,
    disabledOpacity,
  } = overrides;
  const rest = {
    ...base.rest,
    foreground: color ?? base.rest.foreground,
    background: fill ?? base.rest.background,
  };
  const hover = {
    ...base.hover,
    foreground: hoverColor ?? base.hover.foreground,
    background: hoverFill ?? base.hover.background,
  };
  const active = {
    ...base.active,
    foreground: hoverColor ?? base.active.foreground,
    background: hoverFill ?? base.active.background,
  };
  const selected = {
    ...base.active,
    foreground: activeColor ?? base.active.foreground,
    background: fill ?? base.active.background,
  };
  return {
    ...base,
    rest,
    hover,
    active,
    selected,
    selectedHover: {
      ...selected,
      foreground: activeHoverColor ?? activeColor ?? selected.foreground,
      background: hoverFill ?? selected.background,
    },
    disabled: {
      ...base.disabled,
      foreground: color ?? base.disabled.foreground,
      background: fill ?? base.disabled.background,
    },
    ring: ring ?? base.ring,
    disabledOpacity: disabledOpacity ?? base.disabledOpacity,
  };
}
