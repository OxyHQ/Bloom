import { parseRgba, withAlpha } from '../theme/color-utils';

import { SURFACE_BLUR_PX, SURFACE_LOOKS, materialFilter } from './optics';

export const SURFACE_FILTER = materialFilter(SURFACE_LOOKS.light);

export interface SurfaceOptics {
  filter: string;
}

const LIGHT_OPTICS: SurfaceOptics = { filter: SURFACE_FILTER };
const DARK_OPTICS: SurfaceOptics = { filter: materialFilter(SURFACE_LOOKS.dark) };

const FROSTED_OPTICS = new Map<string, SurfaceOptics>();

/**
 * The web material's optics for a scheme. `frost` (CSS px) blurs the backdrop
 * by that much instead of `SURFACE_BLUR_PX`: a lighter frost than the floating
 * material's (the language's regular and clear materials).
 */
export function resolveSurfaceOptics(isDark: boolean, frost?: number): SurfaceOptics {
  const optics = isDark ? DARK_OPTICS : LIGHT_OPTICS;
  if (frost === undefined || frost === SURFACE_BLUR_PX) return optics;
  const key = `${isDark ? 'dark' : 'light'}|${frost}`;
  let frosted = FROSTED_OPTICS.get(key);
  if (!frosted) {
    frosted = {
      ...optics,
      filter: materialFilter(isDark ? SURFACE_LOOKS.dark : SURFACE_LOOKS.light, frost),
    };
    FROSTED_OPTICS.set(key, frosted);
  }
  return frosted;
}

/**
 * How much of an opaque fill the web material keeps: the rest is the frosted
 * backdrop showing through, which is what makes the blur visible at all.
 */
export const SURFACE_TINT_OPACITY = 0.72;

/**
 * One subtle material: retain explicit alpha; opaque fills keep `SURFACE_TINT_OPACITY` and let the rest of the frosted
 * backdrop through. (Android and iOS have no blur under a surface, so their opaque fills stay opaque: the web's alone.)
 */
export function resolveSurfaceTint(fill: string): string {
  return translucentTint(fill);
}

/**
 * An opaque fill at `SURFACE_TINT_OPACITY`, for a body with a blur under it (the
 * web's, and an iOS floating surface's); an explicit alpha is kept.
 */
export function translucentTint(fill: string): string {
  const parsed = parseRgba(fill);
  return parsed?.a === 1 ? withAlpha(fill, SURFACE_TINT_OPACITY) : fill;
}

/** Estimate the backing descendants see by compositing tint onto its parent. */
export function resolveSurfaceFill(fill: string, backdrop: string): string {
  if (fill.trim().toLowerCase() === 'transparent') return backdrop;
  const tint = parseRgba(fill);
  const base = parseRgba(backdrop);
  if (!tint || !base || tint.a === 1) return fill;
  const channel = (front: number, back: number) => Math.round(front * tint.a + back * (1 - tint.a));
  return `rgb(${channel(tint.r, base.r)}, ${channel(tint.g, base.g)}, ${channel(tint.b, base.b)})`;
}

/** A translucent fill over its backing, as one opaque colour; a clear fill stays clear. */
export function compositeOnto(fill: string, backing: string): string {
  const alpha = parseRgba(fill)?.a;
  return alpha === undefined || alpha === 0 ? fill : resolveSurfaceFill(fill, backing);
}

/**
 * A colour at `factor` of its own alpha: how a control on the material dims a
 * stroke when disabled, since dimming its host with `opacity` would make the
 * host the material's backdrop root.
 */
export function dimColor(color: string, factor: number): string {
  const parsed = parseRgba(color);
  return parsed ? `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${parsed.a * factor})` : color;
}
