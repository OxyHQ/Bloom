import type { BitMatrix as Matrix } from 'qrcode';
import { memo, useMemo } from 'react';
import { borderRadius } from '../styles/tokens';
import { useColorTokens } from '../theme/color-tokens';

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
  const unit = side / (size + 2);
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
  const colors = useColorTokens();
  const path = useMemo(() => dotsPath(matrix, side), [matrix, side]);
  const extent = matrix.size + 2;
  return (
    // Keep the SVG above the card's absolutely positioned backdrop paint.
    <svg
      style={{ position: 'relative', flexShrink: 0, maxWidth: '100%', height: 'auto' }}
      aria-hidden="true"
      focusable="false"
      width={side}
      height={side}
      viewBox={`0 0 ${extent} ${extent}`}
    >
      <path fill={colors.foreground} fillRule="evenodd" d={path} />
    </svg>
  );
});
