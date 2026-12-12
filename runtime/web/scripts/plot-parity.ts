// The values every runtime's plot motion must reproduce, from the web's (`src/plot-motion.ts`, `src/chart-plot.ts`): the line read
// between its points, the morph, the scrub's hit-testing and keys, the label's place and the motion tokens' curves. Android's
// `PlotMotionParityTest` and SwiftUI's `PlotMotionTests` read the file and hold their own to it.
//
//   bun scripts/plot-parity.ts [--check]   (in runtime/web)
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  chartNearestIndex,
  morphSeries,
  plotKeyStep,
  plotSeries,
  seriesAt,
  easingOf,
} from '../src/plot-motion';
import { chartLabelOffset } from '../src/chart-plot';
const r = (n: number) => Math.round(n * 1e9) / 1e9;
const lines = [
  [0.1, 0.8, 0.6, 0.9, 0.2],
  [0, 1],
  [0.5, 0.5, 0.5],
  [0.3, 0.1, 0.7, 0.4, 0.95, 0.6, 0.05],
];
const xs = [0, 0.05, 0.125, 0.3, 0.5, 0.61, 0.875, 1];
const seriesAtCases = [] as unknown[];
for (const values of lines)
  for (const curved of [false, true])
    seriesAtCases.push({
      values,
      curved,
      xs,
      ys: xs.map((x) => r(seriesAt(plotSeries(values), x, curved))),
    });
const morphCases = [] as unknown[];
for (const [from, to] of [
  [lines[0], lines[1]],
  [lines[1], lines[3]],
  [[], lines[2]],
  [lines[3], lines[0]],
])
  for (const curved of [false, true])
    for (const t of [0.25, 0.5, 0.9]) {
      const m = morphSeries(plotSeries(from!), plotSeries(to!), t, curved);
      morphCases.push({ from, to, curved, t, xs: m.xs.map(r), ys: m.ys.map(r) });
    }
const nearest = [
  [120, 3, 0, 200],
  [49, 3, 0, 200],
  [51, 3, 0, 200],
  [-5, 3, 0, 200],
  [260, 3, 0, 200],
  [50, 1, 0, 200],
  [2.5, 5, 2.5, 97.5],
  [60, 5, 2.5, 97.5],
  [333, 200, 0, 360],
].map(([x, c, l, rr]) => ({
  x,
  count: c,
  left: l,
  right: rr,
  index: chartNearestIndex(x!, c!, l!, rr!),
}));
/** A key's step: the category it moves to, `null` (Escape: none), or `"none"` for a key that does not move it. */
const keyStepOf = (n: number | null | undefined) => (n === undefined ? 'none' : n);
const keys = [
  ['ArrowLeft', null, 10],
  ['ArrowLeft', 4, 10],
  ['ArrowRight', 9, 10],
  ['ArrowRight', null, 10],
  ['Home', 4, 10],
  ['End', 4, 10],
  ['PageDown', 50, 100],
  ['PageUp', 95, 100],
  ['Escape', 4, 10],
  ['a', 4, 10],
  ['ArrowLeft', null, 0],
].map(([key, cur, count]) => ({
  key,
  current: cur,
  count,
  next: keyStepOf(plotKeyStep(key as string, cur as number | null, count as number)),
}));
const labels = [
  [100, 40, 200],
  [5, 40, 200],
  [198, 40, 200],
  [10, 300, 200],
].map(([x, w, width]) => ({ x, labelWidth: w, width, offset: chartLabelOffset(x!, w!, width!) }));
const ease = {
  restack: [0.1, 0.25, 0.5, 0.75, 0.9].map((t) =>
    r(easingOf('cubic-bezier(0.165,0.84,0.44,1)')(t)),
  ),
  roll: [0.1, 0.25, 0.5, 0.75, 0.9].map((t) => r(easingOf('cubic-bezier(0.16,1,0.3,1)')(t))),
  ts: [0.1, 0.25, 0.5, 0.75, 0.9],
};
const text = `${JSON.stringify({ $comment: "Generated from runtime/web/src/plot-motion.ts (the web's plot motion): the values every runtime's plot motion must reproduce (web jest, Android's PlotMotionParityTest, iOS's PlotMotionTests). Regenerate only with the web's implementation, never by hand.", seriesAt: seriesAtCases, morph: morphCases, nearest, keys, labels, easing: ease }, null, 1)}\n`;
const out = resolve(import.meta.dir, '../../plot-parity.generated.json');
if (process.argv.includes('--check')) {
  if (readFileSync(out, 'utf8') !== text) {
    console.error(`${out} is stale: run bun scripts/plot-parity.ts in runtime/web`);
    process.exit(1);
  }
} else {
  writeFileSync(out, text);
  console.log(`wrote ${out}`);
}
