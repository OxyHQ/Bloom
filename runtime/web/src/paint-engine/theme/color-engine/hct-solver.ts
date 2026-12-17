/**
 * Bloom colour engine — the HCT solver.
 *
 * Faithful port of Material Color Utilities' `HctSolver` (Apache-2.0) into
 * Bloom's own code. Given a desired hue, chroma and tone (L*), it finds the
 * closest sRGB colour — an analytic Newton solve with a geometric bisection
 * fallback that maximises chroma when the exact colour is out of gamut. This is
 * what makes tonal palettes possible. Precision-critical; verified by golden
 * tests.
 */
import { argbFromLinrgb, argbFromLstar, linearized, yFromLstar } from './color-utils';
import { matrixMultiply, sanitizeDegreesDouble, signum } from './math-utils';
import { ViewingConditions } from './viewing-conditions';

type Vec3 = [number, number, number];
type Mat3 = [Vec3, Vec3, Vec3];

const SCALED_DISCOUNT_FROM_LINRGB: Mat3 = [
  [0.001200833568784504, 0.002389694492170889, 0.0002795742885861124],
  [0.0005891086651375999, 0.0029785502573438758, 0.0003270666104008398],
  [0.00010146692491640572, 0.0005364214359186694, 0.0032979401770712076],
];
const LINRGB_FROM_SCALED_DISCOUNT: Mat3 = [
  [1373.2198709594231, -1100.4251190754821, -7.278681089101213],
  [-271.815969077903, 559.6580465940733, -32.46047482791194],
  [1.9622899599665666, -57.173814538844006, 308.7233197812385],
];
const Y_FROM_LINRGB: Vec3 = [0.2126, 0.7152, 0.0722];

// Boundaries between adjacent sRGB bytes in linear light. Compute them once
// from the same transfer function as the channels instead of shipping 255 doubles.
export const CRITICAL_PLANES: readonly number[] = Array.from({ length: 255 }, (_, i) =>
  linearized(i + 0.5),
);

function sanitizeRadians(angle: number): number {
  return (angle + Math.PI * 8) % (Math.PI * 2);
}

function trueDelinearized(rgbComponent: number): number {
  const normalized = rgbComponent / 100.0;
  const delin =
    normalized <= 0.0031308 ? normalized * 12.92 : 1.055 * normalized ** (1.0 / 2.4) - 0.055;
  return delin * 255.0;
}

function chromaticAdaptation(component: number): number {
  const af = Math.abs(component) ** 0.42;
  return (signum(component) * 400.0 * af) / (af + 27.13);
}

function hueOf(linrgb: Vec3): number {
  // `matrixMultiply(linrgb, SCALED_DISCOUNT_FROM_LINRGB)`, term for term, without
  // the array it would allocate: the out-of-gamut search calls this ~20 times
  // per colour.
  const m = SCALED_DISCOUNT_FROM_LINRGB;
  const rA = chromaticAdaptation(linrgb[0] * m[0][0] + linrgb[1] * m[0][1] + linrgb[2] * m[0][2]);
  const gA = chromaticAdaptation(linrgb[0] * m[1][0] + linrgb[1] * m[1][1] + linrgb[2] * m[1][2]);
  const bA = chromaticAdaptation(linrgb[0] * m[2][0] + linrgb[1] * m[2][1] + linrgb[2] * m[2][2]);
  const a = (11.0 * rA + -12.0 * gA + bA) / 11.0;
  const b = (rA + gA - 2.0 * bA) / 9.0;
  return Math.atan2(b, a);
}

function areInCyclicOrder(a: number, b: number, c: number): boolean {
  const deltaAB = sanitizeRadians(b - a);
  const deltaAC = sanitizeRadians(c - a);
  return deltaAB < deltaAC;
}

function intercept(source: number, mid: number, target: number): number {
  return (mid - source) / (target - source);
}

function lerpPoint(source: Vec3, t: number, target: Vec3): Vec3 {
  return [
    source[0] + (target[0] - source[0]) * t,
    source[1] + (target[1] - source[1]) * t,
    source[2] + (target[2] - source[2]) * t,
  ];
}

/**
 * Read a Vec3 lane by a runtime axis index. The axis is always 0–2 in the
 * callers below; this asserts that invariant honestly under
 * `noUncheckedIndexedAccess` rather than masking it.
 */
function coord(v: Vec3, axis: number): number {
  const value = v[axis];
  if (value === undefined) throw new RangeError(`Vec3 axis ${axis} out of range`);
  return value;
}

function setCoordinate(source: Vec3, coordinate: number, target: Vec3, axis: number): Vec3 {
  const t = intercept(coord(source, axis), coordinate, coord(target, axis));
  return lerpPoint(source, t, target);
}

function isBounded(x: number): boolean {
  return 0.0 <= x && x <= 100.0;
}

function nthVertex(y: number, n: number): Vec3 {
  const kR = Y_FROM_LINRGB[0];
  const kG = Y_FROM_LINRGB[1];
  const kB = Y_FROM_LINRGB[2];
  const coordA = n % 4 <= 1 ? 0.0 : 100.0;
  const coordB = n % 2 === 0 ? 0.0 : 100.0;
  if (n < 4) {
    const g = coordA;
    const b = coordB;
    const r = (y - g * kG - b * kB) / kR;
    return isBounded(r) ? [r, g, b] : [-1.0, -1.0, -1.0];
  } else if (n < 8) {
    const b = coordA;
    const r = coordB;
    const g = (y - r * kR - b * kB) / kG;
    return isBounded(g) ? [r, g, b] : [-1.0, -1.0, -1.0];
  } else {
    const r = coordA;
    const g = coordB;
    const b = (y - r * kR - g * kG) / kB;
    return isBounded(b) ? [r, g, b] : [-1.0, -1.0, -1.0];
  }
}

/**
 * Where the plane of luminance `y` cuts the edges of the RGB cube, in edge order,
 * with each point's hue. It depends on `y` alone, and a palette search solves the
 * same few tones for dozens of hues (the colour policy's accent search: 63 tones
 * for each of ~50 hues), so the cut is kept per luminance, bounded.
 */
interface CubeCut {
  readonly vertices: readonly Vec3[];
  readonly hues: readonly number[];
}

const CUBE_CUT_LIMIT = 512;
const CUBE_CUTS = new Map<number, CubeCut>();

function cubeCut(y: number): CubeCut {
  const cached = CUBE_CUTS.get(y);
  if (cached !== undefined) return cached;
  const vertices: Vec3[] = [];
  const hues: number[] = [];
  for (let n = 0; n < 12; n++) {
    const vertex = nthVertex(y, n);
    if (vertex[0] < 0) continue;
    vertices.push(vertex);
    hues.push(hueOf(vertex));
  }
  const cut = { vertices, hues };
  CUBE_CUTS.set(y, cut);
  if (CUBE_CUTS.size > CUBE_CUT_LIMIT) CUBE_CUTS.delete(CUBE_CUTS.keys().next().value as number);
  return cut;
}

function bisectToSegment(y: number, targetHue: number): [Vec3, Vec3] {
  let left: Vec3 = [-1.0, -1.0, -1.0];
  let right: Vec3 = left;
  let leftHue = 0.0;
  let rightHue = 0.0;
  let initialized = false;
  let uncut = true;
  const { vertices, hues } = cubeCut(y);
  for (let i = 0; i < vertices.length; i++) {
    const mid = vertices[i] as Vec3;
    const midHue = hues[i] as number;
    if (!initialized) {
      left = mid;
      right = mid;
      leftHue = midHue;
      rightHue = midHue;
      initialized = true;
      continue;
    }
    if (uncut || areInCyclicOrder(leftHue, midHue, rightHue)) {
      uncut = false;
      if (areInCyclicOrder(leftHue, targetHue, midHue)) {
        right = mid;
        rightHue = midHue;
      } else {
        left = mid;
        leftHue = midHue;
      }
    }
  }
  return [left, right];
}

function midpoint(a: Vec3, b: Vec3): Vec3 {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

const criticalPlaneBelow = (x: number): number => Math.floor(x - 0.5);
const criticalPlaneAbove = (x: number): number => Math.ceil(x - 0.5);

function bisectToLimit(y: number, targetHue: number): Vec3 {
  const segment = bisectToSegment(y, targetHue);
  let left = segment[0];
  let leftHue = hueOf(left);
  let right = segment[1];
  for (let axis = 0; axis < 3; axis++) {
    const leftAxis = coord(left, axis);
    const rightAxis = coord(right, axis);
    if (leftAxis !== rightAxis) {
      let lPlane = -1;
      let rPlane = 255;
      if (leftAxis < rightAxis) {
        lPlane = criticalPlaneBelow(trueDelinearized(leftAxis));
        rPlane = criticalPlaneAbove(trueDelinearized(rightAxis));
      } else {
        lPlane = criticalPlaneAbove(trueDelinearized(leftAxis));
        rPlane = criticalPlaneBelow(trueDelinearized(rightAxis));
      }
      for (let i = 0; i < 8; i++) {
        if (Math.abs(rPlane - lPlane) <= 1) break;
        const mPlane = Math.floor((lPlane + rPlane) / 2.0);
        const midPlaneCoordinate = CRITICAL_PLANES[mPlane];
        if (midPlaneCoordinate === undefined)
          throw new RangeError(`critical plane ${mPlane} out of range`);
        const mid = setCoordinate(left, midPlaneCoordinate, right, axis);
        const midHue = hueOf(mid);
        if (areInCyclicOrder(leftHue, targetHue, midHue)) {
          right = mid;
          rPlane = mPlane;
        } else {
          left = mid;
          leftHue = midHue;
          lPlane = mPlane;
        }
      }
    }
  }
  return midpoint(left, right);
}

function inverseChromaticAdaptation(adapted: number): number {
  const adaptedAbs = Math.abs(adapted);
  const base = Math.max(0, (27.13 * adaptedAbs) / (400.0 - adaptedAbs));
  return signum(adapted) * base ** (1.0 / 0.42);
}

function findResultByJ(hueRadians: number, chroma: number, y: number): number {
  let j = Math.sqrt(y) * 11.0;
  // Read the CAM16 default viewing conditions directly (no magic constants).
  const vc = ViewingConditions.DEFAULT;
  const tInnerCoeff = 1 / vc.chromaFactor;
  const eHue = 0.25 * (Math.cos(hueRadians + 2.0) + 3.8);
  const p1 = eHue * (50000.0 / 13.0) * vc.nc * vc.ncb;
  const hSin = Math.sin(hueRadians);
  const hCos = Math.cos(hueRadians);
  for (let iterationRound = 0; iterationRound < 5; iterationRound++) {
    const jNormalized = j / 100.0;
    const alpha = chroma === 0.0 || j === 0.0 ? 0.0 : chroma / Math.sqrt(jNormalized);
    const t = (alpha * tInnerCoeff) ** (1.0 / 0.9);
    const ac = vc.aw * jNormalized ** (1.0 / vc.c / vc.z);
    const p2 = ac / vc.nbb;
    const gamma = (23.0 * (p2 + 0.305) * t) / (23.0 * p1 + 11 * t * hCos + 108.0 * t * hSin);
    const a = gamma * hCos;
    const b = gamma * hSin;
    const rA = (460.0 * p2 + 451.0 * a + 288.0 * b) / 1403.0;
    const gA = (460.0 * p2 - 891.0 * a - 261.0 * b) / 1403.0;
    const bA = (460.0 * p2 - 220.0 * a - 6300.0 * b) / 1403.0;
    const rCScaled = inverseChromaticAdaptation(rA);
    const gCScaled = inverseChromaticAdaptation(gA);
    const bCScaled = inverseChromaticAdaptation(bA);
    const linrgb = matrixMultiply([rCScaled, gCScaled, bCScaled], LINRGB_FROM_SCALED_DISCOUNT);
    if (linrgb[0] < 0 || linrgb[1] < 0 || linrgb[2] < 0) return 0;
    const kR = Y_FROM_LINRGB[0];
    const kG = Y_FROM_LINRGB[1];
    const kB = Y_FROM_LINRGB[2];
    const fnj = kR * linrgb[0] + kG * linrgb[1] + kB * linrgb[2];
    if (fnj <= 0) return 0;
    if (iterationRound === 4 || Math.abs(fnj - y) < 0.002) {
      if (linrgb[0] > 100.01 || linrgb[1] > 100.01 || linrgb[2] > 100.01) return 0;
      return argbFromLinrgb(linrgb);
    }
    j = j - ((fnj - y) * j) / (2 * fnj);
  }
  return 0;
}

/**
 * Find the sRGB ARGB with the given hue (deg), chroma, and L*. When the exact
 * colour is out of gamut, hue + L* are preserved and chroma is maximised.
 */
export function solveToInt(hueDegrees: number, chroma: number, lstar: number): number {
  if (chroma < 0.0001 || lstar < 0.0001 || lstar > 99.9999) {
    return argbFromLstar(lstar);
  }
  hueDegrees = sanitizeDegreesDouble(hueDegrees);
  const hueRadians = (hueDegrees / 180) * Math.PI;
  const y = yFromLstar(lstar);
  const exactAnswer = findResultByJ(hueRadians, chroma, y);
  if (exactAnswer !== 0) return exactAnswer;
  const linrgb = bisectToLimit(y, hueRadians);
  return argbFromLinrgb(linrgb);
}
