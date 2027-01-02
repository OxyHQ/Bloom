// The Alia launcher. The orbit, spectral stops and radial attenuation are
// shared across renderers. Distances are fractions of the material height.
export const ORBIT = 4400;
export const REST = 4100 / ORBIT;
export const LABEL_REST = 5500;
export const FADE = 150;
export const FOCUS = 770;
export const RESIZE = 240;
export const READING_LIMIT = 240;
export const READING_EDGE_PERCENT = 9;

export const SPECTRUM = [
  [-0.3, '#8872a7', '#a38ac8', 0],
  [-0.22, '#8872a7', '#a38ac8', 0.32],
  [-0.157, '#bd5e7f', '#d77d99', 0.65],
  [-0.1, '#bc872b', '#e4ac50', 0.89],
  [-0.048, '#378e63', '#70c490', 1],
  [0, '#1398a8', '#45c0cb', 1],
  [0.073, '#367ec6', '#569fec', 0.94],
  [0.167, '#687fbc', '#829be1', 0.5],
  [0.26, '#687fbc', '#829be1', 0],
] as const;

export const FALLOFF = [
  [-0.5, 0],
  [-0.36, 0.012],
  [-0.25, 0.055],
  [-0.18, 0.105],
  [-0.1, 0.21],
  [-0.055, 0.32],
  [-0.028, 0.44],
  [-0.012, 0.61],
  [0, 0.94],
  [0.018, 0.81],
  [0.055, 0.63],
  [0.11, 0.46],
  [0.19, 0.29],
  [0.29, 0.15],
  [0.41, 0.057],
  [0.57, 0],
] as const;

const TAU = 2 * Math.PI;

/** Walk the actual perimeter at 0.68–1.32 times the mean speed, then turn
 * the field towards that point in the pill's own aspect. Keep turns continuous. */
export function orbitAngle(time: number, width: number, height: number) {
  'worklet';
  const phase = time - (0.32 / TAU) * Math.sin(TAU * time);
  const round = Math.floor(phase);
  const start = round * TAU;
  const span = Math.max(0, width - height);
  const cap = (Math.PI * height) / 2;
  let d = (phase - round) * (2 * span + 2 * cap);
  if (d < span) return start + Math.atan2((2 * d - span) / width, 1);
  d -= span;
  if (d < cap) {
    const theta = (2 * d) / height;
    return start + Math.atan2((span + height * Math.sin(theta)) / width, Math.cos(theta));
  }
  d -= cap;
  if (d < span) return start + Math.PI - Math.atan2((span - 2 * d) / width, 1);
  const theta = (2 * (d - span)) / height;
  return start + Math.PI + Math.atan2((span + height * Math.sin(theta)) / width, Math.cos(theta));
}

/** A long suggestion travels once, with both ends held still long enough to
 * read. Direction concerns the phrase, not the direction of the spectrum. */
export function readingRoute(
  text: string,
  natural: number,
  width: number,
  height: number,
  rtl: boolean,
) {
  const inset = Math.min(width / 5, Math.max(4, Math.round(height * 0.14)));
  const distance = Math.max(0, natural + 2 * inset - width);
  const travel = (distance * 1000) / Math.max(38, 2 * height);
  const from = ((rtl ? -1 : 1) * distance) / 2;
  return {
    from,
    travel,
    // Android's native fadingEdgeLength takes integer dp.
    edgeWidth: travel ? Math.max(1, Math.round((width * READING_EDGE_PERCENT) / 100)) : 0,
    hold: travel ? 1300 + travel + 1100 : 2300 + Math.min(1600, Array.from(text).length * 35),
  };
}

export type Route = ReturnType<typeof readingRoute>;

export interface SpectrumProps {
  width: number;
  height: number;
  dark: boolean;
  animate: boolean;
}

export const OUTSET = 0.57;
export const RADIUS = 0.5 + OUTSET;

/**
 * Adjacent translucent SVG rects lose alpha when both antialias a shared
 * boundary. Snap each segment in physical pixels, then map it back into
 * the original viewBox so the rotating field keeps its centre.
 */
export function spectrumMask(width: number, height: number, scale: number) {
  const capPixels = Math.round(RADIUS * height * scale);
  const railPixels = Math.round((width - height) * scale);
  const pixels = 2 * capPixels + railPixels;
  const box = width + 2 * OUTSET * height;
  const units = box / pixels;
  return {
    box,
    inset: (width - pixels / scale) / 2,
    cap: capPixels * units,
    rail: railPixels * units,
  };
}

// Both caps use the same distance field. Between them the field is a pair of
// straight rails mirrored at the centre line.
export const CAP = FALLOFF.map(([distance, opacity]) => ({
  offset: (distance + 0.5) / RADIUS,
  opacity,
}));
export const RAIL = [
  ...[...CAP].reverse().map(({ offset, opacity }) => ({ offset: (1 - offset) / 2, opacity })),
  ...CAP.slice(1).map(({ offset, opacity }) => ({ offset: (1 + offset) / 2, opacity })),
];

/** Fabric animates the group’s six native SVG coefficients directly. A string
 * transform is parsed only by the SVG React render path, before worklets run. */
export function rotorMatrix(
  time: number,
  width: number,
  height: number,
): [number, number, number, number, number, number] {
  'worklet';
  const angle = orbitAngle(time, width, height);
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  return [
    (width * cos) / 2,
    (height * sin) / 2,
    (-width * sin) / 2,
    (height * cos) / 2,
    width / 2 + OUTSET * height,
    RADIUS * height,
  ];
}
