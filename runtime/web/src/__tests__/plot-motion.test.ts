/** @jest-environment jsdom */
// How a plot moves and answers a pointer (`plot-motion.ts`), shared by `ChartPlot` and `Sparkline`: the line read between its
// points, the morph from one line to another (no jump at either end), the draw-in and its first frame, reduced motion, the scrub's
// hit-testing and keys. A test clock plays the frames.

import { chartLabelOffset } from '../chart-plot';
import {
  $r,
  $signal,
  ChartPlot,
  m$bars,
  m$labels,
  m$referenceLine,
  m$shape,
  m$style,
  m$tint,
  mount,
} from '../index';
import {
  chartNearestIndex,
  easingOf,
  morphSeries,
  type PlotClock,
  PlotMotion,
  plotKeyStep,
  plotSeries,
  seriesAt,
  setPlotClockForTests,
} from '../plot-motion';
import { linePath } from '../display';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A clock that plays its frames only when told, at the time it is told. */
function testClock() {
  let now = 0;
  let queue: ((now: number) => void)[] = [];
  const clock: PlotClock = {
    now: () => now,
    frame: (run) => {
      queue.push(run);
      return () => {
        queue = queue.filter((r) => r !== run);
      };
    },
  };
  const advance = (ms: number) => {
    now += ms;
    const due = queue;
    queue = [];
    for (const run of due) run(now);
  };
  return { clock, advance, pending: () => queue.length };
}

afterEach(() => setPlotClockForTests(undefined));

describe('the line between its points', () => {
  it('reads a sharp line straight between them and flat past its ends', () => {
    const s = plotSeries([0, 1, 0.5]);
    expect(s.xs).toEqual([0, 0.5, 1]);
    expect(seriesAt(s, 0.25, false)).toBeCloseTo(0.5);
    expect(seriesAt(s, 0.75, false)).toBeCloseTo(0.75);
    expect(seriesAt(s, -1, false)).toBe(0);
    expect(seriesAt(s, 2, false)).toBe(0.5);
    expect(seriesAt(plotSeries([]), 0.5, true)).toBe(0);
    expect(seriesAt(plotSeries([0.3]), 0.9, true)).toBe(0.3);
  });

  it('reads a curved line on the curve the plot draws, through its points and never past them', () => {
    const values = [0.1, 0.8, 0.6, 0.9, 0.2];
    const s = plotSeries(values);
    values.forEach((v, i) => expect(seriesAt(s, s.xs[i]!, true)).toBeCloseTo(v, 9));
    // The SVG's cubic at its middle parameter (a Bézier with its handles a third of the way along is a Hermite in x).
    const d = linePath(
      s.xs.map((x, i) => ({ x: x * 400, y: values[i]! * 100 })),
      true,
    );
    const c = /C([^C]+)/.exec(d)![1]!.split(',').map(Number);
    const [p0y, c1y, c2y, p1y] = [values[0]! * 100, c[1]!, c[3]!, c[5]!];
    const mid = (p0y + 3 * c1y + 3 * c2y + p1y) / 8;
    expect(seriesAt(s, 0.125, true) * 100).toBeCloseTo(mid, 2);
    // Monotone: between a rise's ends it stays between them.
    for (let x = 0.75; x <= 1; x += 0.01) {
      const y = seriesAt(s, x, true);
      expect(y).toBeGreaterThanOrEqual(0.2 - 1e-9);
      expect(y).toBeLessThanOrEqual(0.9 + 1e-9);
    }
  });
});

describe('the morph', () => {
  it('starts on the old line and ends on the new one, whatever their counts', () => {
    const from = plotSeries([0, 1]);
    const to = plotSeries([0.5, 0.25, 0.75, 1]);
    for (const curved of [false, true]) {
      const start = morphSeries(from, to, 0, curved);
      expect(start).toBe(from);
      const end = morphSeries(from, to, 1, curved);
      expect(end).toBe(to);
      // Just after the start, every point is on the old line: no jump.
      const early = morphSeries(from, to, 1e-6, curved);
      expect(early.xs).toEqual([0, 1 / 3, 2 / 3, 1]);
      early.xs.forEach((x, i) => expect(early.ys[i]).toBeCloseTo(seriesAt(from, x, curved), 4));
      // Just before the end, every point of the new line is where it lands.
      const late = morphSeries(from, to, 1 - 1e-6, curved);
      to.xs.forEach((x, i) => expect(seriesAt(late, x, curved)).toBeCloseTo(to.ys[i]!, 4));
    }
    // Halfway, each point is halfway between the two lines there.
    const half = morphSeries(from, to, 0.5, false);
    expect(half.ys[1]).toBeCloseTo((1 / 3 + 0.25) / 2);
  });

  it('grows a new line from the floor', () => {
    const half = morphSeries(plotSeries([]), plotSeries([1, 1]), 0.5, true);
    expect(half.ys).toEqual([0.5, 0.5]);
  });
});

describe('the timing', () => {
  it('reads a cubic-bezier and a linear() of stops as the browser plays them', () => {
    const ease = easingOf('cubic-bezier(0.16,1,0.3,1)');
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeGreaterThan(0.9);
    expect(easingOf('cubic-bezier(0,0,1,1)')(0.3)).toBeCloseTo(0.3, 4);
    const spring = easingOf('linear(0, 0.5, 1.2, 1)');
    expect(spring(0.5)).toBeCloseTo(0.85);
    expect(spring(1)).toBe(1);
  });
});

describe('PlotMotion', () => {
  it('draws its first data in from nothing: the first frame shows none of it, the last all of it', () => {
    const t = testClock();
    setPlotClockForTests(t.clock, false);
    let frames = 0;
    const motion = new PlotMotion(() => frames++);
    motion.set([plotSeries([0, 1])], true);
    expect(motion.reveal).toBe(0);
    expect(motion.shown[0]!.ys).toEqual([0, 1]);
    t.advance(300);
    expect(motion.reveal).toBeGreaterThan(0);
    expect(motion.reveal).toBeLessThan(1);
    t.advance(400);
    expect(motion.reveal).toBe(1);
    expect(t.pending()).toBe(0);
    expect(frames).toBe(2);
  });

  it('morphs new data from where the line is, and hands a morph that is playing over from there', () => {
    const t = testClock();
    setPlotClockForTests(t.clock, false);
    const motion = new PlotMotion(() => {});
    motion.set([plotSeries([0, 0])], false);
    t.advance(1000);
    motion.set([plotSeries([1, 1])], false);
    // The frame before the morph plays is the old line.
    expect(motion.shown[0]!.ys).toEqual([0, 0]);
    t.advance(100);
    const mid = motion.shown[0]!.ys[0]!;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    // A live update meanwhile: it carries on from `mid`, no jump back to either end.
    motion.set([plotSeries([0.5, 0.5])], false);
    expect(motion.shown[0]!.ys[0]).toBeCloseTo(mid, 6);
    t.advance(1000);
    expect(motion.shown[0]!.ys).toEqual([0.5, 0.5]);
    expect(t.pending()).toBe(0);
  });

  it('draws at once under reduced motion', () => {
    const t = testClock();
    setPlotClockForTests(t.clock, true);
    const motion = new PlotMotion(() => {});
    motion.set([plotSeries([0, 1])], true);
    expect(motion.reveal).toBe(1);
    motion.set([plotSeries([1, 0])], true);
    expect(motion.shown[0]!.ys).toEqual([1, 0]);
    expect(t.pending()).toBe(0);
  });

  it('does nothing for the same data again', () => {
    const t = testClock();
    setPlotClockForTests(t.clock, false);
    const motion = new PlotMotion(() => {});
    motion.set([plotSeries([0, 1])], true);
    t.advance(1000);
    motion.set([plotSeries([0, 1])], true);
    expect(motion.playing).toBe(false);
  });
});

describe('the scrub', () => {
  it('hit-tests the nearest category inside the plot', () => {
    expect(chartNearestIndex(120, 3, 0, 200)).toBe(1);
    expect(chartNearestIndex(49, 3, 0, 200)).toBe(0);
    expect(chartNearestIndex(51, 3, 0, 200)).toBe(1);
    expect(chartNearestIndex(-5, 3, 0, 200)).toBe(0);
    expect(chartNearestIndex(260, 3, 0, 200)).toBe(2);
    // A sparkline's box is inset: its first and last points are 2.5 in.
    expect(chartNearestIndex(2.5, 5, 2.5, 97.5)).toBe(0);
    expect(chartNearestIndex(97.5, 5, 2.5, 97.5)).toBe(4);
  });

  it('moves by key, starting from the latest value', () => {
    expect(plotKeyStep('ArrowLeft', null, 10)).toBe(9);
    expect(plotKeyStep('ArrowLeft', 4, 10)).toBe(3);
    expect(plotKeyStep('ArrowRight', 9, 10)).toBe(9);
    expect(plotKeyStep('Home', 4, 10)).toBe(0);
    expect(plotKeyStep('End', 4, 10)).toBe(9);
    expect(plotKeyStep('PageDown', 50, 100)).toBe(40);
    expect(plotKeyStep('PageUp', 95, 100)).toBe(99);
    expect(plotKeyStep('Escape', 4, 10)).toBe(null);
    expect(plotKeyStep('a', 4, 10)).toBe(undefined);
    expect(plotKeyStep('ArrowLeft', null, 0)).toBe(undefined);
  });

  it('keeps the label inside the plot', () => {
    expect(chartLabelOffset(100, 40, 200)).toBe(80);
    expect(chartLabelOffset(5, 40, 200)).toBe(0);
    expect(chartLabelOffset(198, 40, 200)).toBe(160);
  });
});

/** A plot of `series` in the page, 200 by 100 with 10 at its top and floor, on the test clock. */
async function plot(series: () => number[][], look: (e: never) => never = (e) => e) {
  const [hovered, setHovered] = $signal<number | null>(null);
  const host = document.createElement('div');
  document.body.appendChild(host);
  let e!: HTMLElement;
  const dispose = mount(
    (() => {
      e = look(
        ChartPlot($r(series), [$r(() => hovered()), setHovered] as never) as never,
      ) as unknown as HTMLElement;
      e.style.padding = '10px 0px';
      Object.defineProperty(e, 'clientWidth', { configurable: true, value: 200 });
      Object.defineProperty(e, 'clientHeight', { configurable: true, value: 100 });
      e.getBoundingClientRect = () =>
        ({ left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100 }) as DOMRect;
      return e;
    }) as never,
    host,
  );
  await settle();
  return { e, hovered, setHovered, dispose: () => (dispose(), host.remove()) };
}

describe('ChartPlot in motion', () => {
  it('paints its first frame with none of its lines, then draws them in; under reduced motion, all at once', async () => {
    const t = testClock();
    setPlotClockForTests(t.clock, false);
    const { e, dispose } = await plot(() => [[0.5, 1]]);
    try {
      const layer = e.querySelector('.bl-chart-plot-line')!.parentElement!;
      const rect = e.querySelector('clipPath rect')!;
      expect(layer.getAttribute('clip-path')).toMatch(/^url\(#bl-plot\d+-reveal\)$/);
      // The clip reaches only into the leading padding: nothing of the plot shows.
      expect(Number(rect.getAttribute('x')) + Number(rect.getAttribute('width'))).toBe(0);
      t.advance(1000);
      expect(layer.hasAttribute('clip-path')).toBe(false);
    } finally {
      dispose();
    }
    setPlotClockForTests(testClock().clock, true);
    const still = await plot(() => [[0.5, 1]]);
    try {
      expect(
        still.e.querySelector('.bl-chart-plot-line')!.parentElement!.hasAttribute('clip-path'),
      ).toBe(false);
    } finally {
      still.dispose();
    }
  });

  it('morphs its line to new data over its frames, from the line it showed to the new one', async () => {
    const t = testClock();
    setPlotClockForTests(t.clock, false);
    const [data, setData] = $signal([[0, 0]]);
    const { e, dispose } = await plot(
      () => data(),
      (p) => m$shape(p, 'sharp') as never,
    );
    try {
      t.advance(1000);
      const line = () => e.querySelector('.bl-chart-plot-line')!.getAttribute('d');
      expect(line()).toBe('M0,80L200,80');
      setData([[1, 1, 1]]);
      await settle();
      // The first frame is the old line itself.
      expect(line()).toBe('M0,80L200,80');
      t.advance(100);
      const y = Number(/L100,([\d.]+)/.exec(line()!)![1]);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(80);
      t.advance(1000);
      expect(line()).toBe('M0,0L100,0L200,0');
    } finally {
      dispose();
    }
  });

  it('draws a previous close, volume bars, a tone and the hovered label, and scrubs by key', async () => {
    setPlotClockForTests(testClock().clock, true);
    const { e, hovered, dispose } = await plot(
      () => [[0.5, 1, 0.25]],
      (p) =>
        m$labels(
          m$bars(m$referenceLine(m$tint(m$style(p, 'line'), 'negative'), 0.5), [0.1, 0.2, 0.05]),
          ['a', 'b', 'c'],
        ) as never,
    );
    try {
      const reference = e.querySelector('.bl-chart-plot-reference')!;
      expect([reference.getAttribute('y1'), reference.getAttribute('x2')]).toEqual(['40', '200']);
      const bars = [...e.querySelectorAll('.bl-chart-plot-bar')];
      expect(bars.map((b) => b.getAttribute('height'))).toEqual(['8', '16', '4']);
      expect(bars.map((b) => b.getAttribute('y'))).toEqual(['72', '64', '76']);
      expect(e.querySelector('.bl-chart-plot-line')!.getAttribute('stroke')).toBe(
        'var(--error-text)',
      );
      expect(e.getAttribute('aria-valuetext')).toBe('c');
      e.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      expect(hovered()).toBe(2);
      e.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      expect(hovered()).toBe(1);
      const label = e.querySelector('.bl-chart-plot-label')!;
      expect(label.textContent).toBe('b');
      expect(e.getAttribute('aria-valuetext')).toBe('b');
      expect(e.getAttribute('aria-valuenow')).toBe('1');
      e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(hovered()).toBe(null);
      expect(e.querySelector('.bl-chart-plot-label')).toBe(null);
    } finally {
      dispose();
    }
  });
});

describe('parity', () => {
  it('reads the values every runtime holds its plot motion to (`plot-parity.generated.json`)', () => {
    // biome-ignore lint/style/noCommonJs: jest reads the JSON synchronously
    const parity = require('../../../plot-parity.generated.json');
    for (const c of parity.seriesAt) {
      c.xs.forEach((x: number, i: number) =>
        expect(seriesAt(plotSeries(c.values), x, c.curved)).toBeCloseTo(c.ys[i], 9),
      );
    }
    for (const c of parity.nearest)
      expect(chartNearestIndex(c.x, c.count, c.left, c.right)).toBe(c.index);
    for (const c of parity.keys) {
      const next = plotKeyStep(c.key, c.current, c.count);
      expect(next === undefined ? 'none' : next).toBe(c.next);
    }
    for (const c of parity.labels)
      expect(chartLabelOffset(c.x, c.labelWidth, c.width)).toBe(c.offset);
  });
});
