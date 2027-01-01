import { MATERIAL_BLUR_DP } from './material-tokens';
import { parseLook } from './filter-color';

/** The tint and frost are independent of the single stroke around a surface. */
export interface SurfaceLook {
  saturate: number;
  slope: number;
  offset: number;
  rimAlpha: number;
}

// Model the same levels as the native material. CSS applies saturation before levels.
// A linear fit of the luminance roll-off gives (1 - r) * luminance + r / 6.
function surfaceLook(
  saturation: number,
  black: number,
  white: number,
  rollOff: number,
  rimAlpha: number,
): SurfaceLook {
  const range = white - black;
  const slope = range * (1 - rollOff);
  return {
    saturate: Number((saturation / slope).toFixed(4)),
    slope,
    offset: (black + (range * rollOff) / 6) * 255,
    rimAlpha,
  };
}

export const CONTROL_LOOKS = {
  light: surfaceLook(1.2, 0.4, 1.03, 0, 0.55),
  dark: surfaceLook(1.3, 0.125, 1.125, 0.4, 1),
} as const;

// The page is a fixed backing. Its broad filter is baked once beneath the panel,
// independent of the controls that move above it or sample its colour.
export const SURFACE_LOOKS = {
  light: { saturate: 1.8705, slope: 0.6098, offset: 98.2, rimAlpha: 0.55 },
  dark: { saturate: 1.2652, slope: 0.8684, offset: 32.48, rimAlpha: 1 },
} as const;

// CSS blur is a standard deviation. Android takes a radius in dp.
function blurSigma(radius: number): number {
  return Math.round((0.57735 * radius + 0.2) * 10) / 10;
}
export const SURFACE_BLUR_PX = 24;
export const CONTROL_BLUR_PX = blurSigma(MATERIAL_BLUR_DP.control);
export const OVERLAY_BLUR_PX = blurSigma(MATERIAL_BLUR_DP.panel);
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
