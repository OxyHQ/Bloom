import { Platform } from 'react-native';
import { SURFACE_TINT_OPACITY } from './material-tokens';
import { parseRgba, withAlpha } from '../theme/color-utils';
import { quietText } from '../styles/color-contrast';

import {
  CONTROL_BLUR_PX,
  CONTROL_LOOKS,
  RIM_FILTER,
  RIM_LOOK,
  SURFACE_BLUR_PX,
  SURFACE_LOOKS,
  materialFilter,
  rimMask,
} from './optics';
import { filterColor } from './filter-color';

export { SURFACE_TINT_OPACITY };

export const SURFACE_FILTER = materialFilter(SURFACE_LOOKS.light);
export const SURFACE_HIGHLIGHT_FILTER = RIM_FILTER;
export const SURFACE_RIM_MASK = rimMask(SURFACE_LOOKS.light);

export interface SurfaceOptics {
  filter: string;
  rimMask: string;
}

const LIGHT_OPTICS: SurfaceOptics = {
  filter: SURFACE_FILTER,
  rimMask: SURFACE_RIM_MASK,
};
const DARK_OPTICS: SurfaceOptics = {
  filter: materialFilter(SURFACE_LOOKS.dark),
  rimMask: rimMask(SURFACE_LOOKS.dark),
};

const CONTROL_OPTICS = {
  light: { ...LIGHT_OPTICS, filter: materialFilter(CONTROL_LOOKS.light, CONTROL_BLUR_PX) },
  dark: { ...DARK_OPTICS, filter: materialFilter(CONTROL_LOOKS.dark, CONTROL_BLUR_PX) },
};

export function resolveControlOptics(dark: boolean): SurfaceOptics {
  return dark ? CONTROL_OPTICS.dark : CONTROL_OPTICS.light;
}

/** Native has no CSS backdrop filter. Resolve the same stroke against the visible tint. */
export function surfaceRimColor(fill: string, backing: string, isDark: boolean): string {
  const body = parseRgba(resolveSurfaceFill(fill, backing));
  if (!body) return 'rgba(255, 255, 255, 0.15)';
  const [r, g, b] = filterColor([body.r / 255, body.g / 255, body.b / 255], RIM_LOOK);
  const alpha = isDark ? SURFACE_LOOKS.dark.rimAlpha : SURFACE_LOOKS.light.rimAlpha;
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${alpha})`;
}

const FROSTED_OPTICS = new Map<string, SurfaceOptics>();

/**
 * The web material's optics for a scheme. `frost` (CSS px) blurs the backdrop
 * by that much instead of the default surface blur.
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

// Each host resets these variables so it cannot inherit a parent's material.
export function surfaceOpticsVars(optics: SurfaceOptics, edge = true): Record<string, string> {
  return {
    '--bloom-surface-filter': optics.filter,
    '--bloom-surface-highlight-filter': edge ? SURFACE_HIGHLIGHT_FILTER : 'none',
    '--bloom-surface-rim-mask': optics.rimMask,
  };
}

/** Every material variable at rest, for a host that paints no material. */
export const SURFACE_VARS_OFF: Record<string, string> = {
  '--bloom-surface-fill': 'transparent',
  '--bloom-surface-solid': 'transparent',
  '--bloom-surface-hairline': 'transparent',
  '--bloom-surface-filter': 'none',
  '--bloom-surface-highlight-filter': 'none',
};

/**
 * One subtle material: retain explicit alpha; on the web, opaque fills keep
 * `SURFACE_TINT_OPACITY` and let the rest of the frosted backdrop through. Native
 * has no blur under a surface (a `BlurView` inside one can SIGSEGV on Android), so
 * a transmitted share would show the content behind unblurred (a bar's labels
 * over a post's text), and an opaque fill stays opaque there.
 */
export function resolveSurfaceTint(fill: string): string {
  if (Platform.OS !== 'web') return fill;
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

/** Whether a fill paints nothing, so its host has no surface to put material on. */
export function isClearFill(fill: string | undefined | null): boolean {
  if (fill == null) return true;
  if (fill.trim().toLowerCase() === 'transparent') return true;
  return parseRgba(fill)?.a === 0;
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

/**
 * WCAG 1.4.11's floor for a graphical object against what is next to it: the
 * hairline a surface draws when contrast is increased.
 */
export const SURFACE_CONTRAST_EDGE_RATIO = 3;

/**
 * The edge a surface draws when contrast is increased, instead of the edge
 * light: the quietest mix of its body toward the theme's text that still holds
 * {@link SURFACE_CONTRAST_EDGE_RATIO} against the body. A clear body has no edge.
 */
export function surfaceContrastEdge(body: string, text: string): string {
  if (isClearFill(body)) return 'transparent';
  return quietText(body, text, SURFACE_CONTRAST_EDGE_RATIO);
}
