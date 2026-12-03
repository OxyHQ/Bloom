import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import { quietTextOnBody } from '../surface/body-backing';
import { AA_TEXT_CONTRAST } from '../styles/color-contrast';
import { useReducedTransparency } from '../theme/reduced-transparency';
import { useIncreasedContrast } from '../theme/increased-contrast';
import { useMemo } from 'react';
import type { BloomSize } from '../appearance';
import { Platform, type ViewStyle } from 'react-native';

import type { WebCssStyle } from '../styles/web-view-style';

import { surfaceFillOn, surfaceTextOn, useSurfaceFill } from '../styles/surface-levels';
import type { Theme } from '../theme/types';
import { useTheme } from '../theme/use-theme';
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

/**
 * The shell's side padding with a `leadingAddon` (`fieldWithAddonSize`):
 * `pl-1 pr-2` on medium, `pl-1 pr-1.5` on small. Longhands, because that is what
 * the shell spells them in, so a caller's `paddingLeft` still wins on web.
 */
export const TEXT_FIELD_ADDON_PADDING: Record<
  TextFieldSize,
  { paddingLeft: number; paddingRight: number }
> = {
  xs: { paddingLeft: 4, paddingRight: 4 },
  lg: { paddingLeft: 4, paddingRight: 10 },
  md: { paddingLeft: 4, paddingRight: 8 },
  sm: { paddingLeft: 4, paddingRight: 6 },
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
/** `gap-1` between label, shell and hint. */
export const TEXT_FIELD_STACK_GAP = 4;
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
/** `text-caption-1-medium` — hint and counter. */
export const TEXT_FIELD_HINT_TEXT = TYPE_SCALE['caption-1-medium'];

/** Bloom's sans family, as the typography primitives resolve it. */
export const SANS_FONT_FAMILY = Platform.OS === 'web' ? 'var(--bloom-font-sans)' : 'Inter';
/** Bloom's mono family (`font-mono`). */
export const MONO_FONT_FAMILY = Platform.OS === 'web' ? 'var(--bloom-font-mono)' : 'JetBrains Mono';

/** Web-only colour transition on the shell; inert on native. */
const TEXT_FIELD_TRANSITION_STYLE: WebCssStyle = {
  transitionProperty: 'background-color, border-color, box-shadow, color',
  transitionDuration: `${TEXT_FIELD_TRANSITION_MS}ms`,
  transitionTimingFunction: 'ease',
};

/** The shell fill's transition, as the surface material spells it. */
export const TEXT_FIELD_FILL_TRANSITION = `background-color ${TEXT_FIELD_TRANSITION_MS}ms ease`;

export const TEXT_FIELD_WEB_TRANSITION: ViewStyle | undefined =
  Platform.OS === 'web' ? TEXT_FIELD_TRANSITION_STYLE : undefined;

export const TEXT_FIELD_REST_BORDER_WIDTH = FIELD_REST_BORDER_WIDTH;
export { resolveFieldRestBorder };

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

/**
 * The field palette for the surface this subtree is actually on.
 *
 * Every `TextField` / `Textarea` / `InputGroup` / `Label` / `Field` reads it
 * through this hook rather than calling `resolveTextFieldPalette(theme)`, so a
 * field inside a `SurfaceLevelProvider` steps off that container instead of off
 * the page.
 */
export function useTextFieldPalette(interiorInset = 4): TextFieldPalette {
  const theme = useTheme();
  const surface = useSurfaceFill();
  const reduced = useReducedTransparency();
  const increased = useIncreasedContrast();
  return useMemo(
    () => resolveTextFieldPalette(theme, surface, reduced || increased, interiorInset),
    [theme, surface, reduced, increased, interiorInset],
  );
}

export interface TextFieldState {
  hovered: boolean;
  focused: boolean;
  invalid: boolean;
  disabled: boolean;
}

/** The shell's fill and ring for one interaction state. */
export function resolveShellPaint(
  palette: TextFieldPalette,
  { hovered, focused, invalid, disabled }: TextFieldState,
): { backgroundColor: string; borderColor: string } {
  // Invalid is declared after disabled in the class list, so its fill wins.
  const backgroundColor = invalid
    ? palette.backgroundInvalid
    : disabled
      ? palette.backgroundDisabled
      : palette.background;
  const borderColor =
    invalid || disabled
      ? TRANSPARENT
      : focused
        ? palette.ringFocus
        : hovered
          ? palette.ringHover
          : TRANSPARENT;
  return { backgroundColor, borderColor };
}

/**
 * The placeholder colour. `aria-invalid:` is emitted after `disabled:` and
 * `focus:` in the stylesheet, so invalid wins over both; a focused field
 * darkens its placeholder to `text-primary`.
 */
export function resolvePlaceholderColor(
  palette: TextFieldPalette,
  { focused, invalid, disabled }: TextFieldState,
): string {
  if (invalid) return palette.placeholderInvalid;
  if (disabled) return palette.textDisabled;
  if (focused) return palette.text;
  return palette.placeholder;
}

/** Adornment colour: `foreground-icon-tertiary`, dimmed or reddened by state. */
export function resolveIconColor(
  palette: TextFieldPalette,
  { invalid, disabled }: Pick<TextFieldState, 'invalid' | 'disabled'>,
): string {
  if (invalid) return palette.iconInvalid;
  if (disabled) return palette.iconDisabled;
  return palette.icon;
}
