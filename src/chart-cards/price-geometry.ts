import type { Point } from './geometry';
import type { PricePoint } from './types';
import { lerp } from './use-chart-progress';

const INSET = 0.06;
const VOLUME = 0.18;
const VOLUME_GAP = 0.04;

export interface PriceScale {
  line: number[];
  reference: number | null;
  bars: number[];
}

/** Fractions measured up from the plot floor. Never shift a scrub index by
 * dropping an invalid price, or paint a made-up zero in its place. */
export function priceChartScale(points: readonly PricePoint[], reference?: number): PriceScale {
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  let peak = 0;
  for (const { value, volume } of points) {
    low = Math.min(low, value);
    high = Math.max(high, value);
    if (volume != null && Number.isFinite(volume)) peak = Math.max(peak, volume);
  }
  const close = Number.isFinite(reference) ? reference : undefined;
  if (close !== undefined) {
    low = Math.min(low, close);
    high = Math.max(high, close);
  }
  const span = high - low;
  if (!points.length || !Number.isFinite(span)) return { line: [], reference: null, bars: [] };
  const floor = peak > 0 ? VOLUME + VOLUME_GAP : INSET;
  const place = (value: number) => lerp(floor, 1 - INSET, span > 0 ? (value - low) / span : 0.5);
  return {
    line: points.map((p) => place(p.value)),
    reference: close === undefined ? null : place(close),
    bars:
      peak > 0
        ? points.map(({ volume }) =>
            volume && volume > 0 && Number.isFinite(volume) ? (volume / peak) * VOLUME : 0,
          )
        : [],
  };
}

export function priceChartRose(points: readonly PricePoint[], reference?: number): boolean {
  const first = points[0];
  const last = points[points.length - 1];
  return (
    !first ||
    !last ||
    last.value >= (reference !== undefined && Number.isFinite(reference) ? reference : first.value)
  );
}

/** A live price or a new period can change the sample count. Retain both
 * sets of corners while interpolating instead of restarting the reveal. */
export function priceSeries(values: readonly number[]): Point[] {
  return values.map((y, i) => ({ x: values.length === 1 ? 0.5 : i / (values.length - 1), y }));
}

export function priceAt(line: readonly Point[], x: number): number {
  const first = line[0],
    last = line[line.length - 1];
  if (!first || !last) return 0;
  if (x <= first.x) return first.y;
  if (x >= last.x) return last.y;
  let lo = 0,
    hi = line.length - 1;
  while (hi - lo > 1) {
    const mid = (hi + lo) >>> 1;
    if ((line[mid]?.x ?? 0) <= x) lo = mid;
    else hi = mid;
  }
  const a = line[lo] ?? first,
    b = line[hi] ?? last;
  return lerp(a.y, b.y, (x - a.x) / (b.x - a.x));
}

export function priceMorph(from: readonly Point[], to: readonly Point[]) {
  const xs = new Set<number>();
  for (const p of from) xs.add(p.x);
  for (const p of to) xs.add(p.x);
  const samples = [...xs]
    .sort((a, b) => a - b)
    .map((x) => ({ x, a: priceAt(from, x), b: priceAt(to, x) }));
  return (progress: number) =>
    progress <= 0
      ? from
      : progress >= 1
        ? to
        : samples.map(({ x, a, b }) => ({ x, y: lerp(a, b, progress) }));
}
