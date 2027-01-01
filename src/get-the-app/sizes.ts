import { BREAKPOINTS } from '../styles/breakpoints';
import { space } from '../styles/tokens';

const compact = { card: 120, code: 86, edge: space._2xl };
const medium = { card: 140, code: 106, edge: space._2xl };
const large = { card: 157, code: 123, edge: space._3xl };
const largest = { card: 174, code: 141, edge: space._3xl };

const mediumWidth = 956;
const largeWidth = 1100;
const largestWidth = 1200;
export const widths = [BREAKPOINTS.md, mediumWidth, largeWidth, largestWidth];
export const wideWidths = [BREAKPOINTS.lg, largeWidth, largestWidth];
export const dialogCode = 244;
export const dialogCard = 310;

export function getTheAppSize(width: number) {
  if (width >= largestWidth) return largest;
  if (width >= largeWidth) return large;
  if (width >= mediumWidth) return medium;
  return compact;
}

/** Bottom inset + two vertical paddings + label + gap + QR side. */
export function getTheAppRoom(width: number, wideOnly = false): number {
  if (!(width >= (wideOnly ? BREAKPOINTS.lg : BREAKPOINTS.md))) return 0;
  const { code, edge } = getTheAppSize(width);
  return edge + 2 * space.md + space.xl + space.sm + code;
}
