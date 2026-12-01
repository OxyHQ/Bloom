/**
 * @jest-environment jsdom
 */
// The DOM's Sparkline against Bloom's (`chart-cards/primitives/Sparkline.tsx`): the same points
// and path text (so the same pixels), its colour, its fill and its name.
import { m$filled, m$foreground, m$label, m$shape, m$tint, Sparkline } from '../index';
import { areaPath, curvePath, sparklinePoints } from '../sparkline';

// Bloom's geometry, loaded as jest loads it: a static import would typecheck Bloom's sources here.
type Point = { x: number; y: number };
const geometry: {
  curvePath: (points: readonly Point[], shape: 'monotone' | 'linear') => string;
  areaBandPath: (
    top: readonly Point[],
    base: readonly Point[],
    shape: 'monotone' | 'linear',
  ) => string;
} = jest.requireActual('../../../../../src/chart-cards/geometry');

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const SERIES = [
  [3, 4, 4, 6, 5, 8, 9, 12],
  [12, 11, 9, 9, 7, 6, 4, 2],
  [5, 9, 2, 8, 3, 7, 4, 6, 1, 9],
  [4, 4, 4],
  [1, 2],
];

describe("Sparkline: Bloom's Sparkline on the DOM", () => {
  test("its paths are Bloom's, curved and sharp, line and area", () => {
    for (const data of SERIES) {
      const points = sparklinePoints(data, 72, 28, 2.5);
      const floor = points.map((p) => ({ x: p.x, y: 28 }));
      for (const sharp of [false, true]) {
        const shape = sharp ? 'linear' : 'monotone';
        expect(curvePath(points, sharp)).toBe(geometry.curvePath(points, shape));
        expect(areaPath(points, floor, sharp)).toBe(geometry.areaBandPath(points, floor, shape));
      }
    }
  });

  test('a flat series sits on the middle line; one point draws nothing', async () => {
    expect(sparklinePoints([4, 4, 4], 72, 28, 2.5).every((p) => p.y === 14)).toBe(true);
    const one = Sparkline([7]);
    await flush();
    expect(one.querySelector('svg')).toBeNull();
    expect(one.style.width).toBe('72px');
  });

  test("its line: the tone's, or its own foreground's over it", async () => {
    const tone = m$tint(Sparkline([1, 3, 2]), 'positive');
    const role = m$foreground(m$tint(Sparkline([1, 3, 2]), 'positive'), 'primary');
    await flush();
    const stroke = (e: HTMLElement) =>
      (e.querySelector('path[fill="none"]') as SVGPathElement).style.stroke;
    expect(stroke(tone)).toBe('var(--bl-spark-positive)');
    expect(stroke(role)).toBe('var(--primary)');
    expect(role.style.color).toBe('');
  });

  test('sharp, unfilled and named', async () => {
    const e = m$label(
      m$filled(m$shape(Sparkline([1, 3, 2], { width: 50, height: 24 }), 'sharp'), false),
      'Trend',
    );
    await flush();
    expect(e.style.width).toBe('50px');
    expect(e.querySelectorAll('path')).toHaveLength(1);
    expect(e.querySelector('path')?.getAttribute('d')?.includes('C')).toBe(false);
    expect(e.getAttribute('role')).toBe('img');
    expect(e.getAttribute('aria-label')).toBe('Trend');
    const hidden = Sparkline([1, 2]);
    await flush();
    expect(hidden.getAttribute('aria-hidden')).toBe('true');
  });
});
