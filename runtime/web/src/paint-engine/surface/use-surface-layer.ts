import type { Theme } from '../theme/types';
import { surfaceFillOn, type SurfaceLevel } from '../styles/surface-levels';

/** Shared pure layer decision for card material consumers. */
export function resolveSurfaceLayer(
  theme: Theme,
  parentFill: string,
  parentLevel: SurfaceLevel = 0,
) {
  return {
    parentFill,
    parentLevel,
    level: Math.min(parentLevel + 1, 3) as SurfaceLevel,
    // Preserve the page's card role; nested surfaces always take a real step,
    // even after the descriptive level number has reached its last rung.
    fill:
      parentLevel === 0 && parentFill === theme.colors.background
        ? theme.colors.card
        : surfaceFillOn(theme, parentFill),
  };
}
