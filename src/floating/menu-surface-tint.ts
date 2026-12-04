import { dimColor, resolveSurfaceFill } from '../surface/shared';
import { parseRgba } from '../theme/color-utils';

/** Keep the trigger hue in the expanded glass while preserving contrast for menu rows. */
export function tintedMenuSurface(surface: string, tint?: string): string {
  if (!tint || !parseRgba(tint)?.a) return surface;
  return resolveSurfaceFill(dimColor(tint, 0.22), surface);
}
