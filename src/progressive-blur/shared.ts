/**
 * Ported from expo-glass-tabs v0.1.1 — src/progressive-blur.tsx
 * (MIT © 2026 David Mokos).
 *
 * Shared tint and intensity calibration for the native and web effects.
 */
import { withAlpha } from '../theme/color-utils';

/**
 * Layer heights retained for the compatibility renderer on older Apple hosts.
 * The current native hosts and web each use one masked effect.
 */
export const LAYER_HEIGHTS = [
  '100%',
  '88%',
  '76%',
  '64%',
  '54%',
  '44%',
  '36%',
  '28%',
  '22%',
  '16%',
] as const;

/**
 * px of CSS blur per unit of `intensity` on web.
 *
 * The web fork replaces the whole stack with ONE `backdrop-filter`, so the
 * radius has to stand in for the accumulated effect of ten layers rather than
 * one: the default `intensity` of 5 lands on a 20px radius, which reads like
 * the native stack at the anchored edge. Stacking ten real blurs in a browser
 * would cost ten composited backdrop passes for the same picture.
 */
export const WEB_BLUR_PER_INTENSITY = 4;

/** CSS gradient direction keyword for a blur anchored at `direction`. */
function towards(direction: 'top' | 'bottom'): 'top' | 'bottom' {
  return direction === 'top' ? 'bottom' : 'top';
}

/**
 * The soft tint layered over the blur. It smooths the tail and keeps overlaid
 * content legible; upstream hardcoded black, which only worked on a dark theme,
 * so it is derived from the theme's page background here instead.
 */
export function buildTailGradient(background: string, direction: 'top' | 'bottom'): string {
  const to = towards(direction);
  return (
    `linear-gradient(to ${to}, ` +
    `${withAlpha(background, 0.7)} 0%, ` +
    `${withAlpha(background, 0.32)} 42%, ` +
    `${withAlpha(background, 0.08)} 68%, ` +
    `${withAlpha(background, 0)} 88%)`
  );
}

export { progressiveEdgeMask as buildMaskGradient } from '../design-tokens/progressive-edge';
