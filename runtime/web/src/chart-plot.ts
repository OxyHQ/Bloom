// `ChartPlot(series, $hovered)`: a cartesian chart's plot, the one drawing primitive the chart cards need (BloomUI's `ChartCards`
// compose the header, the axes' labels and the legend around it in `.bloom`; its `PriceChart` the range chips). It is handed each
// series' line as fractions of its height (0 its floor, 1 its top: the card scaled and stacked the data), one value per category,
// the categories spread edge to edge across its content box (its `.padding` insets the plot, and what it draws may reach into that
// padding: a dot on the first point). It draws, in one SVG of its own:
//
//   grid       `.gridLines([fractions])`: a 1 dashed (4 4) line across at each, in the muted fill
//   reference  `.referenceLine(fraction)`: a 1 dashed (2 3) line across there, in the tertiary text (a price's previous close)
//   areas      each series' band, in series order: stacked on the series before it (`.style(.stacked)`, the default; the card
//              hands the running totals), from the floor (`.overlap`) or one fill under a line (`.line`). A band fills with its
//              colour fading down, 55% to 4% (40% overlapping) at 60%, or 32% to nothing under a line; then its top, 2 thick, in
//              the colour's emphasis (its colour under a line, where a run of zeros is a 5 5 dashed line in the tertiary text)
//   bars       `.bars([fractions])`: one bar per category from the floor up to its fraction (a price's volume), 60% of a
//              category's step wide (1 to 6), in the tertiary text at 35%
//   cursor     at the hovered category, a 1 dashed (4 4) rule from the plot's top to its floor, in the border colour
//   dots       one per series on its line there, 4 round, the emphasis (the tertiary text on a line's zero), ringed 2 in the card
//              fill
//   label      `.labels([text])`: the hovered category's words over the plot's top (in its top padding), centred on the cursor
//              and kept inside the plot (caption 1 medium, the muted text)
//
// `.shape(.curved)` (a monotone cubic through the points, never past one) or `.sharp`. `.palette(n)`: the first series takes the
// theme's chart colour `n` (`--chart-<n>`, `--chart-<n>-active`), the next the next (1 by default); `.tint(tone)` gives the first
// series a sparkline's tone instead (`positive` the success text, `negative` the error text, `neutral` the tertiary text, `accent`
// the chart blue): a price up or down.
//
// It moves (`plot-motion.ts`): its first data is drawn in from its leading edge, new data morphs from the lines it shows, and
// neither plays under reduced motion; each frame sets its paths, nothing else is built. With a `hovered` binding it scrubs: the
// pointer over it, or a finger pressed and drawn across it, sets `hovered` to the nearest category; leaving it (or lifting the
// finger) sets `none`, so the screen returns to its latest value. Focused, ← → Home End Page Up Page Down move it and Escape
// clears it; to assistive tech it is a slider whose value is the hovered category's label (the last one's at rest). The SVG is
// drawn once the plot is in the page and has its size (before its first paint) and again when its size, its data or its look
// changes, once per turn.

import { bind, doc, el } from './core';
import { linePath } from './display';
import { own, type BloomElement } from './nodes';
import {
  chartNearestIndex,
  PLOT_TONES,
  PlotMotion,
  type PlotSeries,
  plotScrub,
  plotSeries,
  plotSliderState,
  seriesAt,
} from './plot-motion';
import type { Value } from './reactive';

export { chartNearestIndex } from './plot-motion';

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

/** Where the label of the category at `x` starts: centred on it, kept inside `[0, width]`. */
export function chartLabelOffset(x: number, labelWidth: number, width: number): number {
  return Math.min(Math.max(0, width - labelWidth), Math.max(0, x - labelWidth / 2));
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
  const defs = svg('defs', {});
  const clip = svg('clipPath', { id: `${id}-reveal` });
  const reveal = svg('rect', {});
  clip.appendChild(reveal);
  const gridLayer = svg('g', {});
  const drawn = svg('g', {});
  const marks = svg('g', {});
  root.append(defs, gridLayer, drawn, marks);
  e.appendChild(root);
  const label = el('div', 'bl-chart-plot-label');
  label.setAttribute('aria-hidden', 'true');
  let data: readonly (readonly number[])[] = [];
  let bars: readonly number[] = [];
  let labels: readonly string[] = [];
  let style = 'stacked';
  let curved = true;
  let grid: readonly number[] = [];
  let reference: number | null = null;
  let tint: string | null = null;
  let first = 1;
  let active: number | null = null;
  let scheduled = false;
  // The content box the plot is drawn in (inside the element's padding, where its SVG sits), and its padding, as last measured.
  let box = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  let inset = { left: 0, top: 0, bottom: 0 };
  const motion = new PlotMotion(() => paint());

  const tone = (s: number, emphasis: boolean) => {
    if (s === 0 && tint) return PLOT_TONES[tint] ?? PLOT_TONES.accent!;
    return `var(--chart-${((((first - 1 + s) % 9) + 9) % 9) + 1}${emphasis ? '-active' : ''})`;
  };
  const count = () => data.reduce((n, s) => Math.max(n, s.length), 0);
  const xAt = (i: number, n: number) =>
    n <= 1 ? (box.left + box.right) / 2 : box.left + (i * (box.right - box.left)) / (n - 1);
  const xOf = (f: number) => box.left + f * (box.right - box.left);
  const yAt = (f: number) => box.bottom - f * (box.bottom - box.top);
  const points = (s: PlotSeries): Pt[] => s.xs.map((x, i) => ({ x: xOf(x), y: yAt(s.ys[i]!) }));

  const measure = (): boolean => {
    if (!e.isConnected) return false;
    const css = getComputedStyle(e);
    const px = (v: string) => Number.parseFloat(v) || 0;
    inset = { left: px(css.paddingLeft), top: px(css.paddingTop), bottom: px(css.paddingBottom) };
    const width = Math.max(0, e.clientWidth - inset.left - px(css.paddingRight));
    const height = Math.max(0, e.clientHeight - inset.top - inset.bottom);
    box = { left: 0, top: 0, right: width, bottom: height, width, height };
    return width > 0 && height > 0;
  };

  /** The series, their bars and their look: the static layers (the grid, the gradients) and a frame. */
  const draw = () => {
    scheduled = false;
    if (!measure()) return;
    root.setAttribute('width', String(box.width));
    root.setAttribute('height', String(box.height));
    root.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    defs.replaceChildren(clip);
    gridLayer.replaceChildren();
    for (const f of grid) {
      const y = r3(yAt(f));
      gridLayer.appendChild(
        svg('line', {
          class: 'bl-chart-plot-grid',
          x1: String(box.left),
          x2: String(box.right),
          y1: String(y),
          y2: String(y),
        }),
      );
    }
    if (reference !== null && Number.isFinite(reference)) {
      const y = r3(yAt(reference));
      gridLayer.appendChild(
        svg('line', {
          class: 'bl-chart-plot-reference',
          x1: String(box.left),
          x2: String(box.right),
          y1: String(y),
          y2: String(y),
        }),
      );
    }
    const line = style === 'line';
    data.forEach((_, s) => {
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
    });
    const targets = data.map((values) => plotSeries(values));
    if (bars.length > 0) targets.push(plotSeries(bars));
    motion.set(targets, curved);
    paint();
  };

  /** One frame: the bands, lines and bars where the motion has them, revealed as far as it has, and the cursor on them. */
  const paint = () => {
    if (box.width <= 0 || box.height <= 0) return;
    const n = count();
    const line = style === 'line';
    const shown = motion.shown;
    drawn.replaceChildren();
    if (motion.reveal < 1) {
      reveal.setAttribute('x', String(-inset.left - 8));
      reveal.setAttribute('y', String(-inset.top - 8));
      reveal.setAttribute('width', String(r3(inset.left + 8 + motion.reveal * box.width)));
      reveal.setAttribute('height', String(box.height + inset.top + inset.bottom + 16));
      drawn.setAttribute('clip-path', `url(#${id}-reveal)`);
    } else {
      drawn.removeAttribute('clip-path');
    }
    const tops = data.map((_, s) => points(shown[s] ?? { xs: [], ys: [] }));
    data.forEach((values, s) => {
      const top = tops[s]!;
      const floorOf = style === 'stacked' && s > 0 ? shown[s - 1] : undefined;
      const floor = floorOf ? points(floorOf) : top.map((p) => ({ x: p.x, y: yAt(0) }));
      drawn.appendChild(
        svg('path', {
          class: 'bl-chart-plot-area',
          d: bandPath(top, floor, curved),
          fill: `url(#${id}-${s})`,
          'fill-opacity': line ? '1' : '0.6',
        }),
      );
      if (!line) {
        drawn.appendChild(
          svg('path', {
            class: 'bl-chart-plot-line',
            d: linePath(top, curved),
            stroke: tone(s, true),
          }),
        );
        return;
      }
      // A line's idle runs are the data's (a category's), read along the line as it is now: each run its points between its
      // ends' places across.
      const count = values.length;
      for (const run of chartIdleRuns(values)) {
        const from = count <= 1 ? 0.5 : run.from / (count - 1);
        const to = count <= 1 ? 0.5 : run.to / (count - 1);
        const part = (shown[s]?.xs ?? []).flatMap((x, i) =>
          x >= from - 1e-9 && x <= to + 1e-9 ? [top[i]!] : [],
        );
        drawn.appendChild(
          svg('path', {
            class: run.dashed ? 'bl-chart-plot-line bl-chart-plot-idle' : 'bl-chart-plot-line',
            d: linePath(part, curved),
            stroke: run.dashed ? 'var(--faint-foreground)' : tone(s, false),
          }),
        );
      }
    });
    const barLine = bars.length > 0 ? shown[data.length] : undefined;
    if (barLine) {
      const step = bars.length <= 1 ? box.width : box.width / (bars.length - 1);
      const width = Math.min(6, Math.max(1, step * 0.6));
      bars.forEach((_, i) => {
        const x = xAt(i, bars.length);
        const height = Math.max(
          0,
          seriesAt(barLine, bars.length <= 1 ? 0.5 : i / (bars.length - 1), false),
        );
        const h = r3(height * box.height);
        drawn.appendChild(
          svg('rect', {
            class: 'bl-chart-plot-bar',
            x: String(r3(x - width / 2)),
            y: String(r3(box.bottom - h)),
            width: String(r3(width)),
            height: String(h),
          }),
        );
      });
    }
    marks.replaceChildren();
    if (active !== null && active >= 0 && active < n) {
      const x = r3(xAt(active, n));
      marks.appendChild(
        svg('line', {
          class: 'bl-chart-plot-cursor',
          x1: String(x),
          x2: String(x),
          y1: String(box.top),
          y2: String(box.bottom),
        }),
      );
      data.forEach((values, s) => {
        const now = shown[s];
        if (!now || active! >= values.length) return;
        const y = yAt(seriesAt(now, n <= 1 ? 0.5 : active! / (n - 1), curved));
        const idle = line && values[active!] === 0;
        marks.appendChild(
          svg('circle', {
            class: 'bl-chart-plot-dot',
            cx: String(x),
            cy: String(r3(y)),
            r: '4',
            fill: idle ? 'var(--faint-foreground)' : tone(s, true),
          }),
        );
      });
    }
    place();
  };

  /** The hovered category's label over the plot's top, on the cursor, inside the plot; none at rest. */
  const place = () => {
    const words = active !== null ? labels[active] : undefined;
    if (!words) {
      label.remove();
    } else {
      label.textContent = words;
      if (label.parentNode !== e) e.appendChild(label);
      const x = xAt(active!, count());
      label.style.translate = `${r3(chartLabelOffset(x, label.offsetWidth, box.width))}px calc(-100% - 4px)`;
    }
    if (hovered) plotSliderState(e, count(), active, labels[active ?? labels.length - 1]);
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
  const set = (i: number | null) => {
    if (i === active) return;
    active = i;
    paint();
    hovered?.[1](i);
  };
  if (hovered) {
    bind(hovered[0], (i) => {
      const next = typeof i === 'number' && Number.isInteger(i) ? i : null;
      if (next === active) return;
      active = next;
      paint();
    });
    plotScrub(e, {
      count,
      current: () => active,
      choose: set,
      pick: (event) => {
        const r = e.getBoundingClientRect();
        const x = event.clientX - r.left - inset.left;
        const y = event.clientY - r.top - inset.top;
        const n = count();
        if (n === 0) return null;
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
          ? chartNearestIndex(x, n, box.left, box.right)
          : null;
      },
    });
  }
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
    tint: (v: Value<string | null | undefined>) =>
      bind(v, (t) => {
        tint = t ?? null;
        schedule();
      }),
    referenceLine: (v: Value<number | null | undefined>) =>
      bind(v, (f) => {
        reference = typeof f === 'number' ? f : null;
        schedule();
      }),
    bars: (v: Value<readonly number[] | null | undefined>) =>
      bind(v, (b) => {
        bars = b ?? [];
        schedule();
      }),
    labels: (v: Value<readonly string[] | null | undefined>) =>
      bind(v, (l) => {
        labels = l ?? [];
        place();
      }),
  });
}
