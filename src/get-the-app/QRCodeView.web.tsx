import type { BitMatrix as Matrix } from 'qrcode';
import { memo, useMemo } from 'react';
import { borderRadius } from '../styles/tokens';
import { useTheme } from '../theme/use-theme';

function finderCorner(radius: number) {
  if (radius < 3) return borderRadius._2xs;
  if (radius < 6) return borderRadius.xs;
  if (radius < 10) return borderRadius.sm;
  if (radius < 14) return borderRadius.md;
  if (radius < 18) return borderRadius.lg;
  return borderRadius.xl;
}

// Unit coordinates include one quiet module, then half the 0.1-module dot gap.
function finder(x: number, y: number, unit: number) {
  return [2.2, 1.4, 0.8]
    .map((scale, inset) => {
      const width = 6.9 - 2 * inset;
      const r = Math.min(finderCorner(unit * scale) / unit, width / 2);
      const line = width - 2 * r;
      const arc = `a${r} ${r} 0 0 1`;
      return (
        `M${x + 1.05 + inset + r} ${y + 1.05 + inset}h${line}${arc} ${r} ${r}` +
        `v${line}${arc} -${r} ${r}h-${line}${arc} -${r} -${r}v-${line}${arc} ${r} -${r}Z`
      );
    })
    .join('');
}

/** One path for the entire code, regardless of the number of dark modules. */
export function dotsPath(matrix: Matrix, side: number) {
  const { size } = matrix;
  const unit = side / (size + 8);
  const end = size - 7;
  let path = finder(0, 0, unit) + finder(end, 0, unit) + finder(0, end, unit);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if ((row < 7 && (col < 7 || col >= end)) || (row >= end && col < 7)) continue;
      if (matrix.get(row, col)) {
        path += `M${col + 1.05} ${row + 1.5}a.45 .45 0 1 0 .9 0a.45 .45 0 1 0 -.9 0Z`;
      }
    }
  }
  return path;
}

export const QRCodeView = memo(function QRCodeView({
  matrix,
  side,
}: {
  matrix: Matrix;
  side: number;
}) {
  const { colors, isDark } = useTheme();
  const path = useMemo(() => dotsPath(matrix, side), [matrix, side]);
  // The path already starts one module in. Leave four clear modules on every
  // edge, and keep ink dark when the surrounding material switches to dark.
  const extent = matrix.size + 8;
  return (
    // Keep the SVG above the card's absolutely positioned backdrop paint.
    <svg
      style={{
        position: 'relative',
        flexShrink: 0,
        maxWidth: '100%',
        height: 'auto',
        forcedColorAdjust: 'none',
      }}
      aria-hidden="true"
      focusable="false"
      width={side}
      height={side}
      viewBox={`-3 -3 ${extent} ${extent}`}
    >
      {isDark && <rect x={-3} y={-3} width={extent} height={extent} rx={2} fill={colors.white} />}
      <path fill={colors.black} fillRule="evenodd" d={path} />
    </svg>
  );
});
