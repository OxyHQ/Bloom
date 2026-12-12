// How Bloom's plots move and answer a pointer, on the web: the one implementation `ChartPlot` (the chart cards, BloomUI's
// `PriceChart`) and `Sparkline` share, as Android's `PlotMotion.kt` and SwiftUI's `PlotMotion` do.
//
//   series   a line as points, each `x` across the plot (0 its leading edge, 1 its trailing edge) and `y` up it (0 its floor,
//            1 its top): the values a node is handed, spread edge to edge (`plotSeries`)
//   draw-in  a plot's first data is revealed from its leading edge to its trailing edge over the motion token `restack`; the
//            frame before it plays draws none of it (`reveal` 0), so nothing shows and then hides
//   morph    new data (a range chosen, a price that moved) moves the line from where it is to where it goes over `roll`: each
//            series is read at every `x` either line has a point at (the union of both), and each `y` goes from the old line's
//            to the new line's there, so the first frame is the old line and the last the new one, whatever their counts
//   reduced  under `prefers-reduced-motion` (Android's animations off, iOS's Reduce Motion) neither plays: the plot is drawn
//            as it ends
//
// Each frame sets the plot's own attributes (`onFrame`): no view is built again. The scrub (`plotScrub`) is the pointer or a
// finger drawn across a plot, and its keys: the nearest category to it, none once it leaves or the finger lifts.

import * as tokens from './tokens.generated';

/** A line of a plot: `xs[i]` across it and `ys[i]` up it, both fractions, `xs` ascending. */
export interface PlotSeries {
  readonly xs: readonly number[];
  readonly ys: readonly number[];
}

const NO_SERIES: PlotSeries = { xs: [], ys: [] };

/** A sparkline's tones, a chart plot's `.tint`: the chart blue, a rise, a fall, nothing either way. */
export const PLOT_TONES: Readonly<Record<string, string>> = {
  accent: 'var(--chart-6-active, var(--primary))',
  positive: 'var(--success-text)',
  negative: 'var(--error-text)',
  neutral: 'var(--faint-foreground)',
};

/** `values` spread edge to edge: the first at 0, the last at 1 (one value in the middle). A value that is not a number is 0. */
export function plotSeries(values: readonly number[]): PlotSeries {
  const n = values.length;
  return {
    xs: values.map((_, i) => (n <= 1 ? 0.5 : i / (n - 1))),
    ys: values.map((v) => (Number.isFinite(v) ? v : 0)),
  };
}

/** The tangents of a monotone cubic through the points (Fritsch-Carlson, d3's `curveMonotoneX`), as slopes. */
export function monotoneTangents(xs: readonly number[], ys: readonly number[]): number[] {
  const n = xs.length;
  const t = new Array<number>(n).fill(0);
  if (n < 2) return t;
  const sign = (x: number) => (x < 0 ? -1 : 1);
  for (let i = 1; i < n - 1; i++) {
    const h0 = xs[i]! - xs[i - 1]!;
    const h1 = xs[i + 1]! - xs[i]!;
    const s0 = (ys[i]! - ys[i - 1]!) / (h0 || (h1 < 0 ? -0 : 0));
    const s1 = (ys[i + 1]! - ys[i]!) / (h1 || (h0 < 0 ? -0 : 0));
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    t[i] = (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
  }
  const end = (a: number, b: number, tangent: number) => {
    const h = xs[b]! - xs[a]!;
    return h ? ((3 * (ys[b]! - ys[a]!)) / h - tangent) / 2 : tangent;
  };
  t[0] = n === 2 ? (ys[1]! - ys[0]!) / (xs[1]! - xs[0]! || 1) : end(0, 1, t[1]!);
  t[n - 1] = n === 2 ? t[0]! : end(n - 2, n - 1, t[n - 2]!);
  return t;
}

/**
 * The line's height at `x`: straight between its points, or on the monotone cubic through them (the curve the plot draws: a
 * cubic Hermite in `x`, which is what its Bézier segments with their handles a third of the way along are). Flat past its ends;
 * 0 for a line with no points.
 */
export function seriesAt(
  s: PlotSeries,
  x: number,
  curved: boolean,
  tangents?: readonly number[],
): number {
  const n = s.xs.length;
  if (n === 0) return 0;
  if (n === 1 || x <= s.xs[0]!) return s.ys[0]!;
  if (x >= s.xs[n - 1]!) return s.ys[n - 1]!;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s.xs[mid]! <= x) lo = mid;
    else hi = mid;
  }
  const h = s.xs[hi]! - s.xs[lo]!;
  if (h <= 0) return s.ys[hi]!;
  const u = (x - s.xs[lo]!) / h;
  const y0 = s.ys[lo]!;
  const y1 = s.ys[hi]!;
  if (!curved || n === 2) return y0 + (y1 - y0) * u;
  const t = tangents ?? monotoneTangents(s.xs, s.ys);
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * y0 +
    (u3 - 2 * u2 + u) * h * t[lo]! +
    (-2 * u3 + 3 * u2) * y1 +
    (u3 - u2) * h * t[hi]!
  );
}

/** Every `x` of `a` and of `b`, ascending, the ones closer than a millionth kept once. */
function unionXs(a: readonly number[], b: readonly number[]): number[] {
  const out: number[] = [];
  let i = 0;
  let j = 0;
  const push = (x: number) => {
    if (out.length === 0 || x - out[out.length - 1]! > 1e-6) out.push(x);
  };
  while (i < a.length || j < b.length) {
    if (j >= b.length || (i < a.length && a[i]! <= b[j]!)) push(a[i++]!);
    else push(b[j++]!);
  }
  return out;
}

/**
 * The line `t` of the way from `from` to `to` (both read at every `x` either has a point at): `from` itself at 0, `to` itself
 * at 1. A line with no points is read as the floor, so a new series grows from it.
 */
export function morphSeries(
  from: PlotSeries,
  to: PlotSeries,
  t: number,
  curved: boolean,
): PlotSeries {
  if (t >= 1 || from === to) return to;
  if (t <= 0) return from;
  const xs = unionXs(from.xs, to.xs);
  const tf = curved ? monotoneTangents(from.xs, from.ys) : undefined;
  const tt = curved ? monotoneTangents(to.xs, to.ys) : undefined;
  return {
    xs,
    ys: xs.map((x) => {
      const a = seriesAt(from, x, curved, tf);
      return a + (seriesAt(to, x, curved, tt) - a) * t;
    }),
  };
}

/** The point of a line nearest to category `i` of `count`, read where the line is now (a morph moves it). */
export function seriesAtCategory(s: PlotSeries, i: number, count: number, curved: boolean): number {
  return seriesAt(s, count <= 1 ? 0.5 : i / (count - 1), curved);
}

// ---- Timing ---------------------------------------------------------------------------------------

/** A CSS `cubic-bezier(x1, y1, x2, y2)` as a function of time (Newton's method, then bisection). */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const xAt = (u: number) => ((ax * u + bx) * u + cx) * u;
  const yAt = (u: number) => ((ay * u + by) * u + cy) * u;
  const dxAt = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 8; i++) {
      const err = xAt(u) - t;
      if (Math.abs(err) < 1e-6) return yAt(u);
      const d = dxAt(u);
      if (Math.abs(d) < 1e-6) break;
      u -= err / d;
    }
    let lo = 0;
    let hi = 1;
    u = t;
    for (let i = 0; i < 30; i++) {
      const x = xAt(u);
      if (Math.abs(x - t) < 1e-6) break;
      if (x < t) lo = u;
      else hi = u;
      u = (lo + hi) / 2;
    }
    return yAt(u);
  };
}

/** A CSS easing (`cubic-bezier(…)`, a `linear(…)` of evenly spread stops, `linear`) as a function of time. */
export function easingOf(css: string): (t: number) => number {
  const bezier = /^cubic-bezier\(([^)]*)\)$/.exec(css.trim());
  if (bezier) {
    const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = bezier[1]!.split(',').map(Number);
    return cubicBezier(x1, y1, x2, y2);
  }
  const stops = /^linear\(([^)]*)\)$/.exec(css.trim());
  if (stops) {
    const ys = stops[1]!.split(',').map(Number);
    if (ys.length >= 2) {
      return (t) => {
        if (t <= 0) return ys[0]!;
        if (t >= 1) return ys[ys.length - 1]!;
        const at = t * (ys.length - 1);
        const i = Math.floor(at);
        return ys[i]! + (ys[i + 1]! - ys[i]!) * (at - i);
      };
    }
  }
  return (t) => Math.min(1, Math.max(0, t));
}

/** A motion token's length and curve (`tokens.motion`), the plot's draw-in (`restack`) and its morph (`roll`). */
export function plotTiming(token: 'restack' | 'roll'): {
  duration: number;
  ease: (t: number) => number;
} {
  const play = tokens.motion[token]!;
  return { duration: play.duration, ease: easingOf(play.easing) };
}

/** Whether the reader asked for less motion. */
export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** The clock a plot plays on: the page's frames, or a test's. */
export interface PlotClock {
  now(): number;
  frame(run: (now: number) => void): () => void;
}

const pageClock: PlotClock = {
  now: () => globalThis.performance?.now() ?? Date.now(),
  frame: (run) => {
    if (typeof globalThis.requestAnimationFrame !== 'function') {
      const id = setTimeout(() => run(pageClock.now()), 16);
      return () => clearTimeout(id);
    }
    const id = globalThis.requestAnimationFrame(run);
    return () => globalThis.cancelAnimationFrame(id);
  },
};

let testClock: PlotClock | undefined;
let testReduced: boolean | undefined;

/** A test's clock and motion preference for the plots built after it (`undefined` for the page's). */
export function setPlotClockForTests(clock: PlotClock | undefined, reduced?: boolean): void {
  testClock = clock;
  testReduced = reduced;
}

/**
 * What a plot shows while it moves: its series where they are now (`shown`), and how much of it is drawn in from its leading
 * edge (`reveal`, 0 to 1). `set` hands it new data; each frame it changes runs `onFrame`, which redraws the plot's paths.
 */
export class PlotMotion {
  shown: PlotSeries[] = [];
  reveal = 1;
  private target: PlotSeries[] = [];
  private from: PlotSeries[] = [];
  private curved = true;
  private revealStart: number | null = null;
  private morphStart: number | null = null;
  private cancel: (() => void) | null = null;
  private readonly clock: PlotClock;
  private readonly reduced: () => boolean;
  private readonly drawIn = plotTiming('restack');
  private readonly morph = plotTiming('roll');

  private readonly onFrame: () => void;

  constructor(onFrame: () => void) {
    this.onFrame = onFrame;
    this.clock = testClock ?? pageClock;
    const reduced = testReduced;
    this.reduced = reduced === undefined ? prefersReducedMotion : () => reduced;
  }

  /** Whether a draw-in or a morph is playing. */
  get playing(): boolean {
    return this.cancel !== null;
  }

  /** The plot's data: drawn in when it is its first, moved to when it replaces some, at once under reduced motion. */
  set(target: readonly PlotSeries[], curved: boolean): void {
    const had = this.target.some((s) => s.xs.length > 0);
    const has = target.some((s) => s.xs.length > 0);
    const same =
      target.length === this.target.length &&
      target.every((s, i) => sameSeries(s, this.target[i]!)) &&
      curved === this.curved;
    if (same) return;
    const now = this.clock.now();
    // Where the lines are this instant: a morph that is playing hands over from there.
    const current = this.current(now);
    this.curved = curved;
    this.target = [...target];
    if (!has || this.reduced()) {
      this.stop();
      this.shown = this.target;
      this.reveal = 1;
      return;
    }
    if (!had) {
      this.shown = this.target;
      this.from = [];
      this.morphStart = null;
      this.revealStart = now;
      this.reveal = 0;
    } else {
      this.from = current;
      this.morphStart = now;
      this.shown = current;
    }
    this.play();
  }

  /** Stops what plays and shows the data as it ends. */
  finish(): void {
    this.stop();
    this.shown = this.target;
    this.reveal = 1;
  }

  private current(now: number): PlotSeries[] {
    if (this.morphStart === null) return this.target;
    const t = this.morph.ease(Math.min(1, (now - this.morphStart) / this.morph.duration));
    return this.target.map((to, s) => morphSeries(this.from[s] ?? NO_SERIES, to, t, this.curved));
  }

  private play(): void {
    if (this.cancel) return;
    const step = (now: number) => {
      this.cancel = null;
      let more = false;
      if (this.revealStart !== null) {
        const p = Math.min(1, Math.max(0, (now - this.revealStart) / this.drawIn.duration));
        this.reveal = this.drawIn.ease(p);
        if (p >= 1) this.revealStart = null;
        else more = true;
      }
      if (this.morphStart !== null) {
        const p = Math.min(1, Math.max(0, (now - this.morphStart) / this.morph.duration));
        this.shown = p >= 1 ? this.target : this.current(now);
        if (p >= 1) this.morphStart = null;
        else more = true;
      }
      this.onFrame();
      if (more) this.cancel = this.clock.frame(step);
    };
    this.cancel = this.clock.frame(step);
  }

  private stop(): void {
    this.cancel?.();
    this.cancel = null;
    this.revealStart = null;
    this.morphStart = null;
  }

  /** Stops for good (the plot left the page). */
  dispose(): void {
    this.stop();
  }
}

function sameSeries(a: PlotSeries, b: PlotSeries): boolean {
  if (a.xs.length !== b.xs.length) return false;
  for (let i = 0; i < a.xs.length; i++) {
    if (a.xs[i] !== b.xs[i] || a.ys[i] !== b.ys[i]) return false;
  }
  return true;
}

// ---- Scrub ----------------------------------------------------------------------------------------

/** The category nearest to `x` on a scale whose `count` categories run from `left` to `right`. */
export function chartNearestIndex(x: number, count: number, left: number, right: number): number {
  if (count <= 1) return 0;
  const step = (right - left) / (count - 1);
  return Math.min(count - 1, Math.max(0, Math.round((x - left) / step)));
}

/**
 * The category a key moves a scrub to, of `count`: ← and → one, Home and End the ends, Page Up and Page Down a tenth; from
 * none, ← and → start at the last (the latest value). `undefined` for a key that does not move it, `null` for Escape.
 */
export function plotKeyStep(
  key: string,
  current: number | null,
  count: number,
): number | null | undefined {
  if (count === 0) return undefined;
  const last = count - 1;
  const page = Math.max(1, Math.round(count / 10));
  const clamp = (i: number) => Math.min(last, Math.max(0, i));
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return current === null ? last : clamp(current - 1);
    case 'ArrowRight':
    case 'ArrowUp':
      return current === null ? last : clamp(current + 1);
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'PageUp':
      return clamp((current ?? last) + page);
    case 'PageDown':
      return clamp((current ?? last) - page);
    case 'Escape':
      return null;
    default:
      return undefined;
  }
}

/**
 * A plot's scrub on `e`: the pointer over it (a mouse as it passes, a finger while it is down and drawn sideways; up and down
 * still scrolls) and, focused, its keys (`plotKeyStep`), each choosing a category (`pick` maps a pointer to one, `null`
 * outside); a finger lifted, the pointer gone, Escape or the focus leaving choose none, so the plot returns to its latest
 * value. `e` is focusable and a slider to assistive tech: its value the category's words (`valueText`).
 */
export function plotScrub(
  e: HTMLElement,
  options: {
    count: () => number;
    current: () => number | null;
    choose: (index: number | null) => void;
    pick: (event: PointerEvent) => number | null;
  },
): void {
  let pressed = false;
  e.style.touchAction = 'pan-y';
  e.tabIndex = 0;
  e.addEventListener('pointerdown', (event) => {
    pressed = true;
    options.choose(options.pick(event));
  });
  e.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' && !pressed) return;
    options.choose(options.pick(event));
  });
  const release = (event: PointerEvent) => {
    pressed = false;
    if (event.pointerType !== 'mouse' || event.type !== 'pointerup') options.choose(null);
  };
  e.addEventListener('pointerup', release);
  e.addEventListener('pointercancel', release);
  e.addEventListener('pointerleave', release);
  e.addEventListener('keydown', (event) => {
    const next = plotKeyStep(event.key, options.current(), options.count());
    if (next === undefined) return;
    event.preventDefault();
    options.choose(next);
  });
  e.addEventListener('blur', () => options.choose(null));
}

/** The slider a scrubbed plot is to assistive tech: its categories, the one chosen and its words (or the latest's). */
export function plotSliderState(
  e: HTMLElement,
  count: number,
  current: number | null,
  valueText: string | undefined,
): void {
  e.setAttribute('role', 'slider');
  e.setAttribute('aria-valuemin', '0');
  e.setAttribute('aria-valuemax', String(Math.max(0, count - 1)));
  e.setAttribute('aria-valuenow', String(current ?? Math.max(0, count - 1)));
  if (valueText) e.setAttribute('aria-valuetext', valueText);
  else e.removeAttribute('aria-valuetext');
}
