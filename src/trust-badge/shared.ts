import { mixColors } from '../styles/color-contrast';
import type { BloomSize } from '../appearance';
import type { Theme } from '../theme/types';
import type { TrustLevel } from './types';

/** The highest level: the verified blue. */
export const TRUST_MAX_LEVEL = 4;

/** The colour of level 4 in both modes: the verified blue. */
export const TRUST_BLUE = '#0095F6';

/** The mark's side in points. */
export const TRUST_BADGE_SIZE: Readonly<Record<BloomSize, number>> = {
  xs: 14,
  sm: 16,
  md: 18,
  lg: 22,
};

/** Rounds and clamps any number to a level; a non-finite value is 0. */
export function clampTrustLevel(level: number): TrustLevel {
  if (!Number.isFinite(level)) return 0;
  return Math.min(TRUST_MAX_LEVEL, Math.max(0, Math.round(level))) as TrustLevel;
}

/**
 * The mark's colour: the theme's secondary text grey at level 1, stepping in
 * thirds toward the verified blue, which is exactly `#0095F6` at level 4. The
 * grey is the theme's own, so level 1 reads in light and dark mode alike.
 * Level 0 has no mark; it answers the level 1 grey.
 */
export function trustBadgeColor(level: number, theme: Theme): string {
  const clamped = Math.max(1, clampTrustLevel(level));
  if (clamped === TRUST_MAX_LEVEL) return TRUST_BLUE;
  return mixColors(theme.colors.textSecondary, TRUST_BLUE, (clamped - 1) / (TRUST_MAX_LEVEL - 1));
}
