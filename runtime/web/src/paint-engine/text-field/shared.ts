import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import { quietTextOnBody } from '../surface/body-backing';
import { AA_TEXT_CONTRAST } from '../styles/color-contrast';
import type { BloomSize } from '../appearance/types';
import { surfaceFillOn, surfaceTextOn } from '../styles/surface-levels';
import type { Theme } from '../theme/types';
import { RADIUS } from '../design-tokens/scales';
import { TYPE_SCALE, type TypeScaleStyle } from '../typography/scale';
import { animation } from '../styles/tokens';
import { FIELD_REST_BORDER_WIDTH, resolveFieldRestBorder } from '../styles/field-border';

/**
 * The geometry and palette the `Input` shell paints, shared by `TextField`,
 * `Textarea` and `InputGroup` so a stacked input and textarea line up to the
 * pixel and change colour together.
 *
 *                 medium          small
 *   height        36              32
 *   shell px      8               6
 *   input pl      4               4
 *   text          14/20 400       14/20 400
 *   icon          20              20
 *   radius        12              12
 *
 * The shell is a FILLED surface with an inset 2px ring rather than a border:
 * transparent at rest, `border-button-hover` on hover, `border-button-active`
 * on focus, and no ring at all once the field is invalid or disabled — the
 * tinted fill carries those states. The focus ring on a text field is
 * NEUTRAL, not the accent; the accent ring belongs to the OTP boxes.
 */

export type TextFieldSize = BloomSize;

export interface TextFieldGeometry {
  height: number;
  paddingHorizontal: number;
}

/**
 * One height per size, the same as `Button`'s and a segmented control's track (24, 32, 36, 44), so a
 * row of mixed controls of one size lines up. `xs` was 28, against Button's 24.
 */
export const TEXT_FIELD_GEOMETRY: Record<TextFieldSize, TextFieldGeometry> = {
  xs: { height: 24, paddingHorizontal: 4 },
  lg: { height: 44, paddingHorizontal: 10 },
  md: { height: 36, paddingHorizontal: 8 },
  sm: { height: 32, paddingHorizontal: 6 },
};

/** Shared field family corner rung. */
export const TEXT_FIELD_RADIUS = RADIUS['radius-12'];
/** Width of the inset ring (`ring-2 ring-inset`). */
export const TEXT_FIELD_RING_WIDTH = 2;
/** `pl-1` on the control. */
export const TEXT_FIELD_INPUT_INSET = 4;
/** `size-5` adornments. */
export const TEXT_FIELD_ICON_SIZE = 20;
/** `gap-0.5` between a leading icon and the control. */
export const TEXT_FIELD_LEADING_GAP = 2;
/** `gap-2` between the control and a trailing adornment. */
export const TEXT_FIELD_TRAILING_GAP = 8;
/** `--input-transition-ms`. */
export const TEXT_FIELD_TRANSITION_MS = animation.duration.fast;

/** `text-body-regular` — the control. */
export const TEXT_FIELD_TEXT = TYPE_SCALE['body-regular'];

/** Minimum height and vertical padding of the multiline editor on every backend. */
export const TEXT_FIELD_MULTILINE_PADDING = 8;
export const TEXT_FIELD_MULTILINE_MIN_HEIGHT =
  3 * TEXT_FIELD_TEXT.lineHeight + 2 * TEXT_FIELD_MULTILINE_PADDING;

/**
 * A single-line field's value text at a size: `body` (14/20) from `sm` up, and `caption-1` (12/16) at
 * `xs`, as an `xs` Button's label is. A 24 `xs` field around a 20pt line had 2pt above and below; its
 * 16pt line has 4. Multi-line fields and the floating label keep `body`.
 */
export function textFieldText(size: TextFieldSize): TypeScaleStyle {
  return size === 'xs' ? TYPE_SCALE['caption-1-regular'] : TEXT_FIELD_TEXT;
}
export const TEXT_FIELD_REST_BORDER_WIDTH = FIELD_REST_BORDER_WIDTH;

export interface TextFieldPalette {
  /** The resting 1px outline shared with `Select`'s trigger (`resolveFieldRestBorder`). */
  restBorder: string;
  /** `background-tertiary-default`. */
  background: string;
  /** `input-disabled-background`. */
  backgroundDisabled: string;
  /** `background-tertiary-error`. */
  backgroundInvalid: string;
  /** `border-button-hover` — the ring under a parked pointer. */
  ringHover: string;
  /** `border-button-active` — the ring while focused. */
  ringFocus: string;
  /** `text-primary`. */
  text: string;
  /** `input-disabled-text` — value and placeholder of a disabled field. */
  textDisabled: string;
  /** `text-tertiary` — the resting placeholder. */
  placeholder: string;
  /** `text-error-placeholder` — the placeholder of an invalid field. */
  placeholderInvalid: string;
  /** `foreground-icon-tertiary` — adornments. */
  icon: string;
  /** `input-disabled-foreground`. */
  iconDisabled: string;
  /** `foreground-icon-error`. */
  iconInvalid: string;
  /** `text-secondary` — hint text. */
  hint: string;
  /** `text-error-primary` — invalid hint, required asterisk. */
  error: string;
  /** `foreground-icon-quaternary` — the label's info glyph. */
  infoIcon: string;
  /** `text-tertiary` — the character counter. */
  count: string;
}

const TRANSPARENT = 'rgba(0, 0, 0, 0)';

/**
 * Resolve the input tokens against a Bloom theme and the SURFACE the field sits
 * on. Pure, so it can be walked over every preset × mode without rendering.
 *
 * Surfaces and their foregrounds come from the shared tonal policy.
 * Invalid fields use the semantic error tint and its paired foreground.
 */
export function resolveTextFieldPalette(
  theme: Theme,
  surface: string = theme.colors.background,
  reducedTransparency = false,
  interiorInset = 4,
): TextFieldPalette {
  const c = theme.colors;
  const background = surfaceFillOn(theme, surface);
  const body = resolveSurfaceMaterial({
    fill: background,
    parentFill: surface,
    webOptics: { mode: theme.isDark ? 'dark' : 'light', reducedTransparency, interiorInset },
  }).bodyBounds;
  const quiet = body
    ? quietTextOnBody(body, c.text, AA_TEXT_CONTRAST).color
    : surfaceTextOn(theme, background).textTertiary;
  return {
    restBorder: resolveFieldRestBorder(theme),
    background,
    backgroundDisabled: background,
    backgroundInvalid: c.errorSubtle,
    ringHover: c.border,
    ringFocus: c.primary,
    text: c.text,
    textDisabled: c.textTertiary,
    placeholder: quiet,
    placeholderInvalid: c.errorSubtleForeground,
    icon: c.textSecondary,
    iconDisabled: c.textTertiary,
    iconInvalid: c.errorSubtleForeground,
    hint: surfaceTextOn(theme, surface).textTertiary,
    error: c.errorSubtleForeground,
    infoIcon: c.textSecondary,
    count: surfaceTextOn(theme, background).textTertiary,
  };
}

export interface TextFieldState {
  hovered: boolean;
  focused: boolean;
  invalid: boolean;
  disabled: boolean;
}
