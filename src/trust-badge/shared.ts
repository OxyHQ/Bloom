import { mixColors } from '../styles/color-contrast';
import type { BloomSize } from '../appearance';
import type { Theme } from '../theme/types';

/** The highest score: the verified blue. */
export const TRUST_MAX_SCORE = 100;

/** The colour of score 100 in both modes: the verified blue. */
export const TRUST_BLUE = '#0095F6';

/** The mark's side in points. */
export const TRUST_BADGE_SIZE: Readonly<Record<BloomSize, number>> = {
  xs: 14,
  sm: 16,
  md: 18,
  lg: 22,
};

/** Clamps any number to 0..100; a non-finite value is 0. */
export function clampTrustScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.min(TRUST_MAX_SCORE, Math.max(0, score));
}

/**
 * The mark's colour: the theme's secondary text grey at score 1, blending
 * linearly in sRGB toward the verified blue, which is exactly `#0095F6` at
 * score 100. The grey is the theme's own, so a low score reads in light and
 * dark mode alike. Score 0 has no mark; it answers the score 1 grey.
 */
export function trustBadgeColor(score: number, theme: Theme): string {
  const clamped = Math.max(1, clampTrustScore(score));
  if (clamped >= TRUST_MAX_SCORE) return TRUST_BLUE;
  return mixColors(theme.colors.textSecondary, TRUST_BLUE, (clamped - 1) / (TRUST_MAX_SCORE - 1));
}
