import { parseLook } from './filter-color';

/** The tint and frost are independent of the single stroke around a surface. */
export interface SurfaceLook {
  saturate: number;
  slope: number;
  offset: number;
  rimAlpha: number;
}

export const SURFACE_LOOKS = {
  light: { saturate: 1.8705, slope: 0.6098, offset: 98.2, rimAlpha: 0.55 },
  dark: { saturate: 1.2652, slope: 0.8684, offset: 32.48, rimAlpha: 1 },
} as const;

export const SURFACE_BLUR_PX = 24;
export const RIM_WIDTH = 1;

/** Bloom's shared outline. Transform only the inside stroke, never the face. */
const RIM_GAIN = 0.9117;
const RIM_SATURATION = 1.29;
const RIM_LIFT = 0.1471;

// contrast(c) brightness(b) implements the line gain * channel + lift.
function levels(gain: number, lift: number): string {
  const brightness = gain + 2 * lift;
  return `contrast(${(gain / brightness).toFixed(5)}) brightness(${brightness.toFixed(5)})`;
}

export function materialFilter(
  { saturate, slope, offset }: SurfaceLook,
  blur: number = SURFACE_BLUR_PX,
): string {
  return `blur(${blur}px) saturate(${saturate}) ${levels(slope, offset / 255)}`;
}

export const RIM_FILTER = `saturate(${RIM_SATURATION}) ${levels(RIM_GAIN, RIM_LIFT)}`;
export const RIM_LOOK = parseLook(RIM_FILTER) ?? [];

/** Keep the stroke visible at the sides, even along a capsule's vertical ends. */
export function rimMask({ rimAlpha }: SurfaceLook): string {
  if (rimAlpha === 1) return 'linear-gradient(#000 0 0)';
  const stop = ((1 - Math.cos((80 * Math.PI) / 180)) * (1 - rimAlpha)) / 2;
  const side = `rgba(0,0,0,${rimAlpha})`;
  return `linear-gradient(#000, ${side} ${(stop * 100).toFixed(4)}%, ${side} ${((1 - stop) * 100).toFixed(4)}%, #000)`;
}
