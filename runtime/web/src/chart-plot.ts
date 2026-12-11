// `ChartPlot(series, $hovered)`: a cartesian chart's plot, the one drawing primitive the chart cards need (BloomUI's `ChartCards`
// compose the header, the axes' labels and the legend around it in `.bloom`). It is handed each series' line as fractions of its height
// (0 its floor, 1 its top: the card scaled and stacked the data), one value per category, the categories spread edge to edge across its
// content box (its `.padding` insets the plot, and what it draws may reach into that padding: a dot on the first point). It draws, in
// one SVG of its own:
//
//   grid     `.gridLines([fractions])`: a 1 dashed (4 4) line across at each, in the muted fill
//   areas    each series' band, in series order: stacked on the series before it (`.style(.stacked)`, the default; the card hands
//            the running totals), from the floor (`.overlap`) or one fill under a line (`.line`). A band fills with its colour
//            fading down, 55% to 4% (40% overlapping) at 60%, or 32% to nothing under a line; then its top, 2 thick, in the colour's
//            emphasis (its colour under a line, where a run of zeros is a 5 5 dashed line in the tertiary text instead)
//   cursor   at the hovered category, a 1 dashed (4 4) rule from the plot's top to its floor, in the border colour
//   dots     one per series on its line there, 4 round, the emphasis (the tertiary text on a line's zero), ringed 2 in the card fill
//
// `.shape(.curved)` (a monotone cubic through the points, never past one) or `.sharp`. `.palette(n)`: the first series takes the
// theme's chart colour `n` (`--chart-<n>`, `--chart-<n>-active`), the next the next (1 by default). The pointer over the plot, or a
// finger pressed and drawn across it, sets `hovered` to the nearest category; leaving it (or lifting the finger) sets `none`. The SVG
// is drawn once the plot is in the page and has its size (before its first paint) and again when its size, its data or its look
// changes, once per turn.

import { bind, doc, el } from './core';
import { linePath } from './display';
import { own, type BloomElement } from './nodes';
import type { Value } from './reactive';

const SVG_NS = 'http://www.w3.org/2000/svg';

type Pt = { x: number; y: number };
type Selection = readonly [Value<number | null | undefined>, (index: number | null) => unknown];

/** The categories a run of zeros of a line covers (dashed), and the runs between (solid, reaching one point into the zeros at each side). */
export function chartIdleRuns(
  values: readonly number[],
): { dashed: boolean; from: number; to: number }[] {
  const runs: { dashed: boolean; from: number; to: number }[] = [];
  let i = 0;
  while (i < values.length) {
    const zero = values[i] === 0;
    let end = i;
    while (end + 1 < values.length && (values[end + 1] === 0) === zero) end++;
    if (zero) runs.push({ dashed: true, from: i, to: end });
    else
      runs.push({
        dashed: false,
        from: Math.max(0, i - 1),
        to: Math.min(values.length - 1, end + 1),
      });
    i = end + 1;
  }
  return runs;
}

/** The category nearest to `x` on a scale whose `count` categories run from `left` to `right`. */
export function chartNearestIndex(x: number, count: number, left: number, right: number): number {
  if (count <= 1) return 0;
  const step = (right - left) / (count - 1);
  return Math.min(count - 1, Math.max(0, Math.round((x - left) / step)));
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

/** A band: its top drawn, a straight drop to its floor's last point, its floor drawn back, closed. */
function bandPath(top: readonly Pt[], floor: readonly Pt[], curved: boolean): string {
  if (top.length === 0) return '';
  const upper = linePath(top, curved);
  const back = [...floor].reverse();
  const last = back[0];
  if (!last) return `${upper}Z`;
  const lower = linePath(back, curved).replace(/^M[^A-Za-z]*/, '');
  return `${upper}L${r3(last.x)},${r3(last.y)}${lower}Z`;
}

function svg<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const e = doc().createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

let plots = 0;

export function ChartPlot(
  series: Value<readonly (readonly number[])[]>,
  hovered?: Selection,
): BloomElement {
  const e: BloomElement = el('div', 'bl-chart-plot');
  e.setAttribute('role', 'img');
  const id = `bl-plot${plots++}`;
  const root = svg('svg', { 'aria-hidden': 'true' });
  e.appendChild(root);
  let data: readonly (readonly number[])[] = [];
  let style = 'stacked';
  let curved = true;
  let grid: readonly number[] = [];
  let first = 1;
  let active: number | null = null;
  let scheduled = false;
  // The content box the plot is drawn in (inside the element's padding, where its SVG sits), and its padding, as last measured.
  let box = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  let inset = { left: 0, top: 0 };

  const tone = (s: number, emphasis: boolean) =>
    `var(--chart-${((((first - 1 + s) % 9) + 9) % 9) + 1}${emphasis ? '-active' : ''})`;
  const count = () => data.reduce((n, s) => Math.max(n, s.length), 0);
  const xAt = (i: number, n: number) =>
    n <= 1 ? (box.left + box.right) / 2 : box.left + (i * (box.right - box.left)) / (n - 1);
  const yAt = (f: number) => box.bottom - f * (box.bottom - box.top);

  const measure = (): boolean => {
    if (!e.isConnected) return false;
    const css = getComputedStyle(e);
    const px = (v: string) => Number.parseFloat(v) || 0;
    inset = { left: px(css.paddingLeft), top: px(css.paddingTop) };
    const width = Math.max(0, e.clientWidth - inset.left - px(css.paddingRight));
    const height = Math.max(0, e.clientHeight - inset.top - px(css.paddingBottom));
    box = { left: 0, top: 0, right: width, bottom: height, width, height };
    return width > 0 && height > 0;
  };

  const draw = () => {
    scheduled = false;
    if (!measure()) return;
    root.replaceChildren();
    root.setAttribute('width', String(box.width));
    root.setAttribute('height', String(box.height));
    root.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    const n = count();
    const line = style === 'line';
    const defs = svg('defs', {});
    root.appendChild(defs);
    for (const f of grid) {
      const y = r3(yAt(f));
      root.appendChild(
        svg('line', {
          class: 'bl-chart-plot-grid',
          x1: String(box.left),
          x2: String(box.right),
          y1: String(y),
          y2: String(y),
        }),
      );
    }
    const tops = data.map((values) => values.map((v, i) => ({ x: xAt(i, n), y: yAt(v) })));
    data.forEach((values, s) => {
      const floorOf = style === 'stacked' && s > 0 ? data[s - 1]! : undefined;
      const floor = values.map((_, i) => ({ x: xAt(i, n), y: yAt(floorOf?.[i] ?? 0) }));
      const top = tops[s]!;
      const gradient = svg('linearGradient', {
        id: `${id}-${s}`,
        x1: '0',
        y1: '0',
        x2: '0',
        y2: '1',
      });
      const peak = line ? '0.32' : style === 'overlap' ? '0.4' : '0.55';
      gradient.append(
        svg('stop', { offset: '0', 'stop-color': tone(s, false), 'stop-opacity': peak }),
        svg('stop', {
          offset: '1',
          'stop-color': tone(s, false),
          'stop-opacity': line ? '0' : '0.04',
        }),
      );
      defs.appendChild(gradient);
      root.appendChild(
        svg('path', {
          class: 'bl-chart-plot-area',
          d: bandPath(top, floor, curved),
          fill: `url(#${id}-${s})`,
          'fill-opacity': line ? '1' : '0.6',
        }),
      );
      if (!line) {
        root.appendChild(
          svg('path', {
            class: 'bl-chart-plot-line',
            d: linePath(top, curved),
            stroke: tone(s, true),
          }),
        );
        return;
      }
      for (const run of chartIdleRuns(values)) {
        const part = top.slice(run.from, run.to + 1);
        root.appendChild(
          svg('path', {
            class: run.dashed ? 'bl-chart-plot-line bl-chart-plot-idle' : 'bl-chart-plot-line',
            d: linePath(part, curved),
            stroke: run.dashed ? 'var(--faint-foreground)' : tone(s, false),
          }),
        );
      }
    });
    if (active !== null && active >= 0 && active < n) {
      const x = r3(xAt(active, n));
      root.appendChild(
        svg('line', {
          class: 'bl-chart-plot-cursor',
          x1: String(x),
          x2: String(x),
          y1: String(box.top),
          y2: String(box.bottom),
        }),
      );
      data.forEach((values, s) => {
        const p = tops[s]![active!];
        if (!p) return;
        const idle = line && values[active!] === 0;
        root.appendChild(
          svg('circle', {
            class: 'bl-chart-plot-dot',
            cx: String(r3(p.x)),
            cy: String(r3(p.y)),
            r: '4',
            fill: idle ? 'var(--faint-foreground)' : tone(s, true),
          }),
        );
      });
    }
  };
  // Data, look and the hovered category are bound one by one at build time: one draw for all of them, once per turn.
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(draw);
  };

  bind(series, (d) => {
    data = d ?? [];
    schedule();
  });
  if (hovered) {
    bind(hovered[0], (i) => {
      active = typeof i === 'number' ? i : null;
      schedule();
    });
  }
  const set = (i: number | null) => {
    if (i === active) return;
    active = i;
    schedule();
    hovered?.[1](i);
  };
  const track = (event: PointerEvent) => {
    const r = e.getBoundingClientRect();
    const x = event.clientX - r.left - inset.left;
    const y = event.clientY - r.top - inset.top;
    const n = count();
    if (n === 0) return;
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
      set(chartNearestIndex(x, n, box.left, box.right));
    } else {
      set(null);
    }
  };
  e.addEventListener('pointermove', track);
  e.addEventListener('pointerdown', track);
  e.addEventListener('pointerleave', () => set(null));
  // A finger lifted (or a scroll that took the touch) clears it; a mouse keeps hovering.
  e.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'mouse') set(null);
  });
  e.addEventListener('pointercancel', () => set(null));
  if (typeof ResizeObserver === 'function') new ResizeObserver(schedule).observe(e);

  return own(e, {
    style: (v: Value<string>) =>
      bind(v, (s) => {
        style = s === 'overlap' || s === 'line' ? s : 'stacked';
        schedule();
      }),
    shape: (v: Value<string>) =>
      bind(v, (s) => {
        curved = s !== 'sharp';
        schedule();
      }),
    gridLines: (v: Value<readonly number[]>) =>
      bind(v, (g) => {
        grid = g ?? [];
        schedule();
      }),
    palette: (v: Value<number>) =>
      bind(v, (p) => {
        first = Math.max(1, Math.floor(Number(p) || 1));
        schedule();
      }),
  });
}
