import type { LayoutRectangle } from 'react-native';

export const REACTION_OVERLAP = 8;
const CLEARANCE = 2;

/** One alpha mask in bubble-local points for both renderers. Only the first wrapped line touches the bubble. */
export function reactionMaskPath(
  width: number,
  height: number,
  chips: readonly LayoutRectangle[],
  horizontalInset = 0,
): string | undefined {
  if (width <= 0 || height <= 0) return undefined;
  const holes: string[] = [];
  for (const chip of chips) {
    if (chip.y >= REACTION_OVERLAP + CLEARANCE || chip.width <= 0 || chip.height <= 0) continue;
    const left = chip.x + horizontalInset - CLEARANCE;
    const top = height - REACTION_OVERLAP + chip.y - CLEARANCE;
    const right = left + chip.width + 2 * CLEARANCE;
    const bottom = top + chip.height + 2 * CLEARANCE;
    const radius = Math.min((right - left) / 2, (bottom - top) / 2);
    holes.push(
      `M${left + radius} ${top}H${right - radius}a${radius} ${radius} 0 0 1 ${radius} ${radius}V${bottom - radius}a${radius} ${radius} 0 0 1 ${-radius} ${radius}H${left + radius}a${radius} ${radius} 0 0 1 ${-radius} ${-radius}V${top + radius}a${radius} ${radius} 0 0 1 ${radius} ${-radius}Z`,
    );
  }
  if (!holes.length) return undefined;
  // Enclose the entire pill, including the half below the bubble, for an even-odd subtraction.
  return `M-64 -64H${width + 64}V${height + 64}H-64Z ${holes.join(' ')}`;
}
