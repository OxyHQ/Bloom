// A sparkline on the DOM (ADR 0004): Bloom's `Sparkline` (`chart-cards/primitives/Sparkline.tsx`)
// without React. Its line is drawn through the same points and the same path text as Bloom's
// (`sparklinePoints`, d3's `curveMonotoneX` or `curveLinear`, three decimals), so it paints the same
// pixels: inset by the stroke plus one, a flat series on the middle line, nothing under two points.
// Under it, unless `.filled(false)`, the area to the floor in the line's colour from 24% to clear.
//
// Its line's colour: `.foreground(role)` (its own, over the tone), else `.tint`'s tone (`accent`,
// the chart palette's sixth hue; `positive`; `negative`; `neutral`). Named by `.label`, an image;
// else hidden from assistive technology.

import { doc, el } from './core';
import type { BloomElement } from './nodes';
import { $signal, $v, effect, type Value } from './reactive';
import { colors, space } from './tokens.generated';

/** `Sparkline(data, options)`'s options (the language's `SparklineOptions`). */
export interface SparklineOptions {
  /** A space rung or points; 72. */
  readonly width?: string | number;
  /** A space rung or points; 28. */
  readonly height?: string | number;
  /** The line's width; 1.5. */
  readonly strokeWidth?: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const sign = (x: number) => (x < 0 ? -1 : 1);

/** `sparklinePoints`: each value across the box, inset by `inset`. */
export function sparklinePoints(
  data: readonly number[],
  width: number,
  height: number,
  inset: number,
): Point[] {
  if (data.length < 2) return [];
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min;
  const usableW = Math.max(0, width - inset * 2);
  const usableH = Math.max(0, height - inset * 2);
  return data.map((v, i) => ({
    x: inset + (usableW * i) / (data.length - 1),
    y: span === 0 ? height / 2 : inset + usableH * (1 - (v - min) / span),
  }));
}

/** d3 `curveLinear`: straight segments. */
function linearPath(points: readonly Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${r3(p.x)},${r3(p.y)}`).join('');
}

/** d3 `curveMonotoneX` (`monotoneXPath`): a monotone cubic through every point. */
function monotonePath(points: readonly Point[]): string {
  const n = points.length;
  const first = points[0];
  if (!first) return '';
  if (n === 1) return `M${r3(first.x)},${r3(first.y)}Z`;
  if (n === 2) return linearPath(points);
  const at = (i: number) => points[i] as Point;
  const tangents: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const h0 = p1.x - p0.x;
    const h1 = p2.x - p1.x;
    const s0 = (p1.y - p0.y) / (h0 || (h1 < 0 ? -0 : 0));
    const s1 = (p2.y - p1.y) / (h1 || (h0 < 0 ? -0 : 0));
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    tangents[i] =
      (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
  }
  const slope2 = (a: Point, b: Point, t: number) => {
    const h = b.x - a.x;
    return h ? ((3 * (b.y - a.y)) / h - t) / 2 : t;
  };
  tangents[0] = slope2(at(0), at(1), tangents[1] ?? 0);
  tangents[n - 1] = slope2(at(n - 2), at(n - 1), tangents[n - 2] ?? 0);
  let d = `M${r3(first.x)},${r3(first.y)}`;
  for (let i = 1; i < n; i++) {
    const a = at(i - 1);
    const b = at(i);
    const dx = (b.x - a.x) / 3;
    d +=
      `C${r3(a.x + dx)},${r3(a.y + dx * (tangents[i - 1] ?? 0))},` +
      `${r3(b.x - dx)},${r3(b.y - dx * (tangents[i] ?? 0))},${r3(b.x)},${r3(b.y)}`;
  }
  return d;
}

/** `curvePath`: the line through `points`. */
export function curvePath(points: readonly Point[], sharp: boolean): string {
  if (points.length === 0) return '';
  return sharp ? linearPath(points) : monotonePath(points);
}

/** `areaBandPath`: the line, down to the base, the base back, closed. */
export function areaPath(top: readonly Point[], base: readonly Point[], sharp: boolean): string {
  if (top.length === 0) return '';
  const upper = curvePath(top, sharp);
  const reversed = [...base].reverse();
  const lower = curvePath(reversed, sharp)
    .replace(/^M[^A-Za-z]*/, '')
    .replace(/Z$/, '');
  const last = reversed[0];
  if (!last) return `${upper}Z`;
  return `${upper}L${r3(last.x)},${r3(last.y)}${lower}Z`;
}

/** A space rung or points, as the React path's `length` reads a sparkline's side. */
function side(v: string | number | undefined, fallback: number): number {
  if (v == null) return fallback;
  if (typeof v === 'number') return v;
  const rung = space[v];
  return rung === undefined ? Number(v) || fallback : Number(rung);
}

let gradients = 0;

/**
 * `Sparkline(data, options)`: a small line of values. Its own modifiers: `.tint` (a tone),
 * `.shape` (`curved`, `sharp`), `.filled`, `.foreground` (the line's colour role), `.label`.
 */
export function Sparkline(
  data: Value<readonly number[] | null | undefined>,
  options?: Value<SparklineOptions | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-v bl-sparkline');
  const [tone, setTone] = $signal('accent');
  const [sharp, setSharp] = $signal(false);
  const [filled, setFilled] = $signal(true);
  const [ink, setInk] = $signal<string | undefined>(undefined);
  const [label, setLabel] = $signal<string | undefined>(undefined);
  const id = `bl-spark-${++gradients}`;
  // Drawn in the flush after the chain: its own modifiers are in by then.
  const [ready, setReady] = $signal(false);
  effect(() => {
    if (!ready()) return;
    const o = $v(options) ?? {};
    const width = side(o.width, 72);
    const height = side(o.height, 28);
    const strokeWidth = o.strokeWidth ?? 1.5;
    e.style.width = `${width}px`;
    e.style.height = `${height}px`;
    const name = label();
    if (name) {
      e.setAttribute('role', 'img');
      e.setAttribute('aria-label', name);
      e.removeAttribute('aria-hidden');
    } else {
      e.removeAttribute('role');
      e.removeAttribute('aria-label');
      e.setAttribute('aria-hidden', 'true');
    }
    const points = sparklinePoints($v(data) ?? [], width, height, strokeWidth + 1);
    if (points.length < 2) {
      e.replaceChildren();
      return;
    }
    const role = ink();
    const stroke = role ? (colors[role] ?? role) : `var(--bl-spark-${tone()})`;
    const line = sharp();
    const svg = doc().createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    const path = (d: string) => {
      const p = doc().createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      return p;
    };
    if (filled()) {
      const defs = doc().createElementNS(SVG_NS, 'defs');
      const gradient = doc().createElementNS(SVG_NS, 'linearGradient');
      gradient.id = `${id}fill`;
      for (const [k, v] of [
        ['x1', '0'],
        ['y1', '0'],
        ['x2', '0'],
        ['y2', '1'],
      ] as const)
        gradient.setAttribute(k, v);
      for (const [offset, opacity] of [
        ['0', '0.24'],
        ['1', '0'],
      ] as const) {
        const stop = doc().createElementNS(SVG_NS, 'stop');
        stop.setAttribute('offset', offset);
        stop.style.stopColor = stroke;
        stop.setAttribute('stop-opacity', opacity);
        gradient.appendChild(stop);
      }
      defs.appendChild(gradient);
      const area = path(
        areaPath(
          points,
          points.map((p) => ({ x: p.x, y: height })),
          line,
        ),
      );
      area.setAttribute('fill', `url(#${id}fill)`);
      area.setAttribute('stroke', 'none');
      svg.append(defs, area);
    }
    const stroked = path(curvePath(points, line));
    stroked.setAttribute('fill', 'none');
    stroked.style.stroke = stroke;
    stroked.setAttribute('stroke-width', String(strokeWidth));
    stroked.setAttribute('stroke-linecap', 'round');
    stroked.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(stroked);
    e.replaceChildren(svg);
  });
  setReady(true);
  e.$own = {
    tint: (v: Value<string | null | undefined>) => effect(() => setTone($v(v) ?? 'accent')),
    shape: (v: Value<string | null | undefined>) => effect(() => setSharp($v(v) === 'sharp')),
    filled: (v: Value<boolean> = true) => effect(() => setFilled($v(v) !== false)),
    foreground: (v: Value<string | null | undefined>) =>
      effect(() => {
        const role = $v(v);
        setInk(role == null ? undefined : String(role));
      }),
    label: (v: Value<string | null | undefined>) => effect(() => setLabel($v(v) ?? undefined)),
  };
  return e;
}
