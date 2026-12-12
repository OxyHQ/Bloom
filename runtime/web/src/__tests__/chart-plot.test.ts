/** @jest-environment jsdom */
// `ChartPlot`: a cartesian chart's plot. jsdom lays nothing out, so each plot is given its size (`clientWidth`, `clientHeight`) and
// its padding, and the pointer's place is read against a rectangle the test gives it.

import { chartIdleRuns, chartNearestIndex } from '../chart-plot';
import { $r, $signal, ChartPlot, m$gridLines, m$palette, m$shape, m$style, mount } from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A plot of `series`, 200 by 100 with a 10 padding at the top and the floor, in the page, its hovered category in a signal. */
async function plot(series: number[][], look: (e: never) => never = (e) => e) {
  const [hovered, setHovered] = $signal<number | null>(null);
  const host = document.createElement('div');
  document.body.appendChild(host);
  let e!: HTMLElement;
  const dispose = mount(
    (() => {
      e = look(
        ChartPlot(
          $r(() => series),
          [$r(() => hovered()), setHovered] as never,
        ) as never,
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
  return { e, hovered, setHovered, dispose };
}

describe('ChartPlot', () => {
  it('draws each series as a band and its top, the categories edge to edge across its content box', async () => {
    const { e, dispose } = await plot([
      [0.5, 1],
      [1, 1],
    ]);
    try {
      // Scrubbed (a hovered binding), it is a slider over its categories, at rest on the last.
      expect(e.getAttribute('role')).toBe('slider');
      expect(e.getAttribute('aria-valuemax')).toBe('1');
      expect(e.getAttribute('aria-valuenow')).toBe('1');
      const areas = [...e.querySelectorAll('.bl-chart-plot-area')];
      const lines = [...e.querySelectorAll('.bl-chart-plot-line')];
      expect(areas).toHaveLength(2);
      expect(lines).toHaveLength(2);
      // The first series' top from (0, 40) to (200, 0) of its 200 by 80 content box (the SVG sits inside the padding): 0.5 and 1.
      expect(lines[0]!.getAttribute('d')).toBe('M0,40L200,0');
      // Stacked: the second band's floor is the first series' top, drawn back.
      expect(areas[1]!.getAttribute('d')).toBe('M0,0L200,0L200,0L0,40Z');
      // The theme's chart colours, the emphasis on the line, the fill fading at 60%.
      expect(lines[0]!.getAttribute('stroke')).toBe('var(--chart-1-active)');
      expect(lines[1]!.getAttribute('stroke')).toBe('var(--chart-2-active)');
      expect(areas[0]!.getAttribute('fill-opacity')).toBe('0.6');
      const stops = [...e.querySelectorAll('linearGradient')][0]!.querySelectorAll('stop');
      expect(stops[0]!.getAttribute('stop-opacity')).toBe('0.55');
      expect(stops[1]!.getAttribute('stop-opacity')).toBe('0.04');
      for (const out of ['position', 'z-index', 'margin'])
        expect(e.getAttribute('style') ?? '').not.toContain(out);
    } finally {
      dispose();
    }
  });

  it('overlaps from the floor, takes its palette from the colour it is given, and draws its grid', async () => {
    const { e, dispose } = await plot(
      [
        [0.5, 1],
        [0.25, 0.5],
      ],
      (p) => m$gridLines(m$palette(m$style(p, 'overlap'), 6), [0, 0.5, 1]) as never,
    );
    try {
      const areas = [...e.querySelectorAll('.bl-chart-plot-area')];
      expect(areas[1]!.getAttribute('d')).toBe('M0,60L200,40L200,80L0,80Z');
      expect(e.querySelector('.bl-chart-plot-line')!.getAttribute('stroke')).toBe(
        'var(--chart-6-active)',
      );
      const grid = [...e.querySelectorAll('.bl-chart-plot-grid')].map((l) => l.getAttribute('y1'));
      expect(grid).toEqual(['80', '40', '0']);
      expect(e.querySelector('linearGradient stop')!.getAttribute('stop-opacity')).toBe('0.4');
    } finally {
      dispose();
    }
  });

  it('draws a line over its fill, a run of zeros dashed in the tertiary text', async () => {
    const { e, dispose } = await plot(
      [[0.5, 0, 0, 1]],
      (p) => m$shape(m$style(p, 'line'), 'sharp') as never,
    );
    try {
      const lines = [...e.querySelectorAll('.bl-chart-plot-line')];
      expect(lines.map((l) => l.classList.contains('bl-chart-plot-idle'))).toEqual([
        false,
        true,
        false,
      ]);
      expect(lines[1]!.getAttribute('stroke')).toBe('var(--faint-foreground)');
      expect(lines[0]!.getAttribute('stroke')).toBe('var(--chart-1)');
      expect(e.querySelector('.bl-chart-plot-area')!.getAttribute('fill-opacity')).toBe('1');
    } finally {
      dispose();
    }
  });

  it('reports the category under the pointer, draws its cursor and dots, and clears outside the plot', async () => {
    const { e, hovered, setHovered, dispose } = await plot([[0.5, 1, 0.25]]);
    try {
      e.dispatchEvent(new MouseEvent('pointermove', { clientX: 120, clientY: 50 }) as PointerEvent);
      expect(hovered()).toBe(1);
      await settle();
      const cursor = e.querySelector('.bl-chart-plot-cursor')!;
      expect(cursor.getAttribute('x1')).toBe('100');
      expect([cursor.getAttribute('y1'), cursor.getAttribute('y2')]).toEqual(['0', '80']);
      const dot = e.querySelector('.bl-chart-plot-dot')!;
      expect([dot.getAttribute('cx'), dot.getAttribute('cy'), dot.getAttribute('r')]).toEqual([
        '100',
        '0',
        '4',
      ]);
      // Over the padding, outside the plot: cleared.
      e.dispatchEvent(new MouseEvent('pointermove', { clientX: 120, clientY: 95 }) as PointerEvent);
      expect(hovered()).toBe(null);
      // The screen sets it: the plot draws it.
      setHovered(2);
      await settle();
      expect(e.querySelector('.bl-chart-plot-cursor')!.getAttribute('x1')).toBe('200');
      e.dispatchEvent(new MouseEvent('pointerleave'));
      expect(hovered()).toBe(null);
    } finally {
      dispose();
    }
  });
});

describe('the plot geometry', () => {
  it('splits a line into its idle runs, each solid run reaching one point into the zeros', () => {
    expect(chartIdleRuns([3, 0, 0, 4, 5])).toEqual([
      { dashed: false, from: 0, to: 1 },
      { dashed: true, from: 1, to: 2 },
      { dashed: false, from: 2, to: 4 },
    ]);
    expect(chartIdleRuns([0, 0])).toEqual([{ dashed: true, from: 0, to: 1 }]);
  });

  it('picks the nearest category', () => {
    expect(chartNearestIndex(120, 3, 0, 200)).toBe(1);
    expect(chartNearestIndex(-5, 3, 0, 200)).toBe(0);
    expect(chartNearestIndex(260, 3, 0, 200)).toBe(2);
    expect(chartNearestIndex(50, 1, 0, 200)).toBe(0);
  });
});
