/**
 * The sparkline's points and paths, case for case, against the table the Kotlin backend is held to
 * (`src/__tests__/__fixtures__/sparkline-cases.txt`; its JVM harness is
 * `packages/bloom-language-compiler/crates/native/tests/jvm/SparklineConformance.kt`): the line is
 * `curvePath(sparklinePoints(…))`, the fill `areaBandPath` down to the floor.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { areaBandPath, curvePath } from '../chart-cards/geometry';
import { sparklinePoints } from '../chart-cards/primitives/Sparkline';

const FIXTURE = join(__dirname, '__fixtures__', 'sparkline-cases.txt');

const CASES: ReadonlyArray<
  [
    name: string,
    width: number,
    height: number,
    inset: number,
    shape: 'monotone' | 'linear',
    data: number[],
  ]
> = [
  ['default', 72, 28, 2.5, 'monotone', [3, 1, 4, 1, 5, 9, 2, 6]],
  ['default-sharp', 72, 28, 2.5, 'linear', [3, 1, 4, 1, 5, 9, 2, 6]],
  ['two-points', 72, 28, 2.5, 'monotone', [1, 2]],
  ['two-points-sharp', 72, 28, 2.5, 'linear', [2, 1]],
  ['flat', 72, 28, 2.5, 'monotone', [5, 5, 5, 5]],
  ['decimals', 96, 36, 3, 'monotone', [-2.5, 0.75, 3.1, -1, 2]],
  ['plateaus', 72, 28, 2.5, 'monotone', [1, 2, 2, 3, 1, 1, 4]],
  ['revenue', 120, 40, 2.5, 'monotone', [12000, 13500, 9800, 15000, 14200, 16100]],
  ['steep', 72, 28, 2.5, 'monotone', [0, 100, 99, 0, 1, 0.5]],
  ['narrow', 4, 28, 2.5, 'monotone', [1, 3, 2]],
  ['one-value', 72, 28, 2.5, 'monotone', [7]],
];

function row([name, width, height, inset, shape, data]: (typeof CASES)[number]): string {
  const points = sparklinePoints(data, width, height, inset);
  const line = curvePath(points, shape);
  const area = points.length
    ? areaBandPath(
        points,
        points.map((p) => ({ x: p.x, y: height })),
        shape,
      )
    : '';
  return [name, width, height, inset, shape, data.join(','), line || '-', area || '-'].join('\t');
}

describe('sparkline geometry, the Kotlin backend’s cases', () => {
  const header =
    '# name\twidth\theight\tinset\tshape\tdata\tline (curvePath)\tarea (areaBandPath to the floor)\n' +
    '# Written by src/__tests__/sparkline-geometry.test.ts (WRITE_SPARKLINE_CASES=1); read by the JVM harness too.\n';
  const expected = `${header}${CASES.map(row).join('\n')}\n`;

  it('matches the table', () => {
    if (process.env.WRITE_SPARKLINE_CASES === '1') writeFileSync(FIXTURE, expected);
    expect(readFileSync(FIXTURE, 'utf8')).toBe(expected);
  });

  it('draws nothing for fewer than two values and a flat series on the middle line', () => {
    expect(sparklinePoints([7], 72, 28, 2.5)).toEqual([]);
    expect(sparklinePoints([5, 5], 72, 28, 2.5).map((p) => p.y)).toEqual([14, 14]);
  });
});
