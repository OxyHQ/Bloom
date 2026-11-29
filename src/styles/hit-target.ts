/**
 * One hit-area rule for every Bloom control (`docs/control-sizing.mdx`).
 *
 * - Under a finger a control's target reaches 44pt (Apple's HIG), 48dp on Android (Material), however
 *   small it is drawn. The visible control does not grow: its target does, into the space around it.
 * - Under a fine pointer (a desktop browser, an OxyOS window) the target is the control itself, as
 *   Apple's pointer controls are, never below WCAG 2.5.8's 24px floor.
 * - In a bar, a group or a segmented track, the gap between two controls goes half to each, so the
 *   targets meet and there is no dead zone between them, and never more than half: a target never covers
 *   a neighbour it does not own.
 *
 * Native applies it as `hitSlop`; react-native-web drops `hitSlop`, so the web applies the same insets as
 * an invisible box around the control (`webHitTargetStyle`), which takes the pointer without moving the
 * layout. Touch is the PRIMARY pointer (`useTouchInput`, `(pointer: coarse)`), never `any-pointer`.
 */
import { Platform } from 'react-native';

import { useInteractiveWebCss } from './interactive-web-css';
import { useTouchInput } from './pointer';
import type { WebCssStyle } from './web-view-style';

/** Apple's touch target (HIG › Accessibility › Mobility). */
export const TOUCH_TARGET = 44;
/** Material's touch target on Android. */
export const ANDROID_TOUCH_TARGET = 48;
/** WCAG 2.2 SC 2.5.8 Target Size (Minimum): the floor under a fine pointer. */
export const POINTER_TARGET_FLOOR = 24;

export interface HitInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface HitTargetInput {
  /** `useTouchInput()`: the primary pointer is a finger. */
  touch: boolean;
  /** The platform; Android's touch target is 48. Defaults to the running one. */
  os?: typeof Platform.OS;
}

export interface HitTargetOptions {
  /**
   * `'vertical'`: the target grows above and below only, for a control with neighbours at its sides (a
   * row button, a link); side slack steals a neighbour's presses. `'all'` (default): every side, for a
   * square or a standalone control.
   */
  axes?: 'vertical' | 'all';
  /**
   * The gap to the neighbours at its sides in a bar, a group or a track. Half of it joins this control's
   * target, so neighbouring targets meet; the target never reaches further sideways than that.
   */
  gap?: number;
  /**
   * The padding of the bar or track the control sits in, above and below it. It joins the control's
   * target, so a press on the track's edge reaches the nearest control; the target never reaches past it
   * under a pointer.
   */
  padding?: number;
}

/** The target a control reaches for this input: 44 (48 on Android) under a finger, 24 under a pointer. */
export function controlTarget({ touch, os = Platform.OS }: HitTargetInput): number {
  if (!touch) return POINTER_TARGET_FLOOR;
  return os === 'android' ? ANDROID_TOUCH_TARGET : TOUCH_TARGET;
}

/** The insets that bring a control drawn at `width` × `height` to its input's target. */
export function controlHitInsets(
  visual: { width?: number; height: number },
  input: HitTargetInput,
  { axes = 'all', gap, padding }: HitTargetOptions = {},
): HitInsets {
  const target = controlTarget(input);
  const vertical = Math.max(0, Math.ceil((target - visual.height) / 2), padding ?? 0);
  const width = visual.width ?? visual.height;
  // Between neighbours the side slack is half the gap, so their targets meet and never overlap.
  const horizontal =
    gap !== undefined
      ? Math.max(0, gap / 2)
      : axes === 'all'
        ? Math.max(0, Math.ceil((target - width) / 2))
        : 0;
  return { top: vertical, bottom: vertical, left: horizontal, right: horizontal };
}

/** `controlHitInsets` for the input driving this control now. */
export function useControlHitInsets(
  visual: { width?: number; height: number },
  options?: HitTargetOptions,
): HitInsets {
  const touch = useTouchInput();
  return controlHitInsets(visual, { touch }, options);
}

const ZERO: HitInsets = { top: 0, bottom: 0, left: 0, right: 0 };

function isZero(insets: HitInsets): boolean {
  return insets.top === 0 && insets.bottom === 0 && insets.left === 0 && insets.right === 0;
}

/**
 * The web's half of the rule: the insets as custom properties on a host that carries
 * `data-bloom-hit-target`, whose `::before` (`HIT_TARGET_CSS`) is an invisible box that far around it.
 * `undefined` when there is nothing to add. Native returns nothing: it uses `hitSlop`.
 */
export function webHitTargetStyle(insets: HitInsets = ZERO): WebCssStyle | undefined {
  if (Platform.OS !== 'web' || isZero(insets)) return undefined;
  return {
    '--bloom-hit-top': `${insets.top}px`,
    '--bloom-hit-bottom': `${insets.bottom}px`,
    '--bloom-hit-left': `${insets.left}px`,
    '--bloom-hit-right': `${insets.right}px`,
  } as WebCssStyle;
}

/**
 * The invisible box. A pseudo-element belongs to its host, so a press on it is a press on the control,
 * and it is absolutely positioned, so the layout does not move. `inset-inline` follows the writing
 * direction. `::before`, so it paints before the control's own (positioned) children and never takes a
 * press aimed at one of them; outside the control it is the topmost thing of its own.
 */
export const HIT_TARGET_CSS = `
[data-bloom-hit-target] { position: relative; }
[data-bloom-hit-target]::before {
  content: "";
  position: absolute;
  top: calc(-1 * var(--bloom-hit-top, 0px));
  bottom: calc(-1 * var(--bloom-hit-bottom, 0px));
  inset-inline-start: calc(-1 * var(--bloom-hit-left, 0px));
  inset-inline-end: calc(-1 * var(--bloom-hit-right, 0px));
  background: transparent;
}
`;

export interface HitTarget {
  /** Native: the `hitSlop` to pass to the control's `Pressable`. */
  hitSlop: HitInsets;
  /** Web: merge into the control's `dataSet`; `undefined` when nothing is added. */
  dataSet: { bloomHitTarget: '' } | undefined;
  /** Web: add to the control's style; `undefined` when nothing is added. */
  style: WebCssStyle | undefined;
}

/**
 * The rule for one control, for the input driving it now: its `hitSlop` on native, and on the web the
 * data hook and style of its invisible box (the shared sheet is adopted once).
 */
export function useHitTarget(
  visual: { width?: number; height: number },
  options?: HitTargetOptions,
): HitTarget {
  const insets = useControlHitInsets(visual, options);
  useInteractiveWebCss(HIT_TARGET_STYLE_ID, HIT_TARGET_CSS);
  const style = webHitTargetStyle(insets);
  return { hitSlop: insets, dataSet: style ? { bloomHitTarget: '' } : undefined, style };
}

const HIT_TARGET_STYLE_ID = 'bloom-hit-target';
