// `SVGIcon("M…", "0 0 24 24")` on the DOM: a vector mark (a brand, a logo) as the path data of a view box, filled with the foreground (`.foreground(…)` tints it: the fill
// is `currentColor`), as large as its frame. Its box is the view box's own shape, so `.frame(height: …)` gives it its width; with no frame it is one `em` high.
//
// A mark can be a pull to refresh's indicator, as a logo that draws itself is in a feed's toolbar (`.refreshable`'s `onPull`):
// - `.trace(progress)`: pulled, `progress` from 0 to 1 at the threshold. The mark gives way to its track (its stroke, `.traceStroke`, in the foreground
//   at `TRACK_ALPHA`) over the first `TRACE_FADE` of the pull, and a dash `TRACE_DASH` of the stroke's length runs along it from its start, leaving
//   its end exactly at the threshold; the mark grows with the pull (`TRACE_GROW`), and a toolbar it is in stretches (`refresh.ts`). `none`: the mark at rest.
// - `.traceLoop(on)`: refreshing. The dash runs back along the track and on again, `TRACE_LEG_MS` each way, easing in and out; turned off, the
//   stroke is drawn in whole (`TRACE_DRAW_MS`), the mark is back with a halo in `.traceAccent(colour)` around it, held and then faded.
// - `.traceStroke("M…", width)`: the stroke the track and the dash follow, in the mark's view box (a letter's centre line); the mark's own outline at
//   an 18th of its height without one.
// Under reduced motion nothing runs along the mark: it fades to the track's lightness with the pull, stays there while it refreshes, and is back
// with its halo fading. Nothing here is laid out: the mark's own box never changes (a transform moves it), and the first frame is the mark.

import { bind, doc } from './core';
import { color } from './modifiers';
import type { BloomElement } from './nodes';
import { $v, effect, untrack, type Value } from './reactive';

/** The track's ink: the foreground at this opacity (the light grey a refreshing logo runs over). */
export const TRACK_ALPHA = 0.28;
/** How much of the pull the mark takes to give way to its track. */
export const TRACE_FADE = 0.2;
/** The dash's length, as a share of the stroke's. */
export const TRACE_DASH = 0.16;
/** How far the mark comes down at the threshold, as a share of its height (none: in a toolbar, the toolbar's stretch carries it, `refresh.ts`), and how much it grows. */
export const TRACE_DROP = 0;
export const TRACE_GROW = 0.25;
/** One run of the dash along the track while refreshing, each way. */
export const TRACE_LEG_MS = 1000;
/** After a release, the mark back at its place and size. */
export const TRACE_RETURN_MS = 300;
/** The stroke drawn in whole when the refresh ends, then the halo held, then faded. */
export const TRACE_DRAW_MS = 450;
export const TRACE_HALO_MS = 900;
export const TRACE_HALO_FADE_MS = 400;
/** The stroke's width without `.traceStroke`'s, and the halo's (outside the mark), as shares of the view box's height. */
export const TRACE_WEIGHT = 1 / 18;
export const TRACE_HALO = 1 / 22;

const SVG_NS = 'http://www.w3.org/2000/svg';

function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const easeOut = (x: number) => 1 - (1 - x) ** 3;

/** What a traced mark draws in one frame: the mark's and the track's opacity, the dash (or the stroke drawn in) along the stroke, its move and the halo. */
export interface TraceFrame {
  readonly mark: number;
  readonly track: number;
  /** From and to, as shares of the stroke's length; none when nothing runs along it. */
  readonly dash: readonly [number, number] | null;
  readonly drop: number;
  readonly scale: number;
  readonly halo: number;
}

/** Where a traced mark stands: at rest, pulled, refreshing (since `at` ms, from a pull of `from`), or done refreshing (since `at` ms). */
export type TraceState =
  | { readonly kind: 'rest' }
  | { readonly kind: 'pull'; readonly progress: number }
  | { readonly kind: 'loop'; readonly at: number; readonly from: number }
  | { readonly kind: 'done'; readonly at: number };

const REST: TraceFrame = { mark: 1, track: 0, dash: null, drop: 0, scale: 1, halo: 0 };

/** The dash centred at `c` (a share of the stroke), cut to the stroke; none once it is wholly off it. */
function dashAt(c: number): readonly [number, number] | null {
  const a = Math.max(0, c - TRACE_DASH / 2);
  const b = Math.min(1, c + TRACE_DASH / 2);
  return b - a > 1e-6 ? [a, b] : null;
}

/** The frame a traced mark draws at `now` (ms), in `state`; `still` under reduced motion. The whole indicator is this one function on every platform. */
export function traceFrame(state: TraceState, now: number, still = false): TraceFrame {
  switch (state.kind) {
    case 'rest':
      return REST;
    case 'pull': {
      const p = clamp(state.progress);
      const fade = clamp(p / TRACE_FADE);
      if (still) return { ...REST, mark: 1 - (1 - TRACK_ALPHA) * fade };
      // The dash enters at the stroke's start once the mark has given way, and its tail leaves the end at the threshold.
      const run = clamp((p - TRACE_FADE) / (1 - TRACE_FADE));
      const c = -TRACE_DASH / 2 + run * (1 + TRACE_DASH);
      return {
        mark: 1 - fade,
        track: fade,
        dash: run > 0 ? dashAt(c) : null,
        drop: TRACE_DROP * p,
        scale: 1 + TRACE_GROW * p,
        halo: 0,
      };
    }
    case 'loop': {
      if (still) return { ...REST, mark: TRACK_ALPHA };
      const t = Math.max(0, now - state.at);
      // Back to its place and size, eased out, from where the release left it.
      const back = 1 - easeOut(clamp(t / TRACE_RETURN_MS));
      const p = clamp(state.from) * back;
      // The first run is back from the end (the dash left there at the threshold), then on again, and so on.
      const leg = Math.floor(t / TRACE_LEG_MS);
      const u = easeInOut((t % TRACE_LEG_MS) / TRACE_LEG_MS);
      const span = 1 + TRACE_DASH;
      const c = leg % 2 === 0 ? 1 + TRACE_DASH / 2 - u * span : -TRACE_DASH / 2 + u * span;
      return {
        mark: 0,
        track: 1,
        dash: dashAt(c),
        drop: TRACE_DROP * p,
        scale: 1 + TRACE_GROW * p,
        halo: 0,
      };
    }
    case 'done': {
      const t = Math.max(0, now - state.at);
      const fadeHalo = 1 - clamp((t - TRACE_DRAW_MS - TRACE_HALO_MS) / TRACE_HALO_FADE_MS);
      if (still) return { ...REST, halo: 1 - clamp((t - TRACE_HALO_MS) / TRACE_HALO_FADE_MS) };
      if (t < TRACE_DRAW_MS)
        return {
          mark: 0,
          track: 1,
          dash: [0, easeOut(t / TRACE_DRAW_MS)],
          drop: 0,
          scale: 1,
          halo: 0,
        };
      // Drawn whole: the mark is back, a touch larger for a moment, with its halo.
      const pop = clamp((t - TRACE_DRAW_MS) / 120);
      const settle = clamp((t - TRACE_DRAW_MS - 120) / 300);
      return {
        mark: pop,
        track: 1 - pop,
        dash: pop < 1 ? [0, 1] : null,
        drop: 0,
        scale: 1 + 0.08 * pop * (1 - settle),
        halo: fadeHalo,
      };
    }
  }
}

/** Whether a frame of `state` still changes with time (a refresh's loop, the end's draw and halo). */
export function traceMoving(state: TraceState, now: number, still = false): boolean {
  if (state.kind === 'loop') return !still;
  if (state.kind === 'done')
    return now - state.at < (still ? 0 : TRACE_DRAW_MS) + TRACE_HALO_MS + TRACE_HALO_FADE_MS;
  return false;
}

export function SVGIcon(path: Value<string>, viewBox: Value<string> = '0 0 24 24'): BloomElement {
  const svg = doc().createElementNS(SVG_NS, 'svg') as unknown as BloomElement;
  svg.setAttribute('class', 'bl-svg-icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.style.overflow = 'visible';
  const shape = doc().createElementNS(SVG_NS, 'path');
  shape.setAttribute('fill', 'currentColor');
  svg.appendChild(shape);
  let height = 24;
  // The indicator's layers, built at the first pull or refresh (the first frame is the mark alone): the halo behind the mark, the track and the dash
  // over it, each stroke one path per subpath so the dash runs along them in turn.
  let stroke: string | undefined;
  let strokeWidth: number | undefined;
  let accent = 'currentColor';
  let layers:
    | { halo: SVGPathElement; track: SVGGElement; dash: SVGGElement; lengths: number[] }
    | undefined;
  let state: TraceState = { kind: 'rest' };
  let pulled = 0;
  let frame = 0;
  bind(path, (d) => {
    shape.setAttribute('d', String(d));
    rebuild();
  });
  bind(viewBox, (box) => {
    const parts = String(box)
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const ok =
      parts.length === 4 &&
      parts.every(Number.isFinite) &&
      (parts[2] as number) > 0 &&
      (parts[3] as number) > 0;
    const text = ok ? parts.join(' ') : '0 0 24 24';
    svg.setAttribute('viewBox', text);
    const [, , w, h] = text.split(' ').map(Number) as [number, number, number, number];
    svg.style.aspectRatio = `${w} / ${h}`;
    height = h;
    rebuild();
  });

  function rebuild(): void {
    if (!layers) return;
    layers.halo.remove();
    layers.track.remove();
    layers.dash.remove();
    layers = undefined;
    paint();
  }
  const build = () => {
    const d = doc();
    const width = strokeWidth ?? height * TRACE_WEIGHT;
    const halo = d.createElementNS(SVG_NS, 'path');
    halo.setAttribute('d', shape.getAttribute('d') ?? '');
    halo.setAttribute('fill', 'none');
    halo.setAttribute('stroke-width', String(height * TRACE_HALO * 2));
    halo.setAttribute('stroke-linejoin', 'round');
    svg.insertBefore(halo, shape);
    const group = (cls: string) => {
      const g = d.createElementNS(SVG_NS, 'g') as SVGGElement;
      g.setAttribute('class', cls);
      g.setAttribute('fill', 'none');
      g.setAttribute('stroke', 'currentColor');
      g.setAttribute('stroke-width', String(width));
      g.setAttribute('stroke-linecap', 'round');
      g.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(g);
      return g;
    };
    const track = group('bl-svg-track');
    const dash = group('bl-svg-trace');
    const lengths: number[] = [];
    for (const part of subpaths(stroke ?? shape.getAttribute('d') ?? '')) {
      for (const g of [track, dash]) {
        const p = d.createElementNS(SVG_NS, 'path');
        p.setAttribute('d', part);
        g.appendChild(p);
      }
      const last = dash.lastElementChild as SVGPathElement;
      // The subpath's length in the view box (its geometry, nothing laid out); 1 where the DOM cannot say (a test's).
      const length = typeof last.getTotalLength === 'function' ? last.getTotalLength() : Number.NaN;
      lengths.push(Number.isFinite(length) && length > 0 ? length : 1);
    }
    layers = { halo, track, dash, lengths };
    return layers;
  };
  const paint = () => {
    const now = globalThis.performance?.now() ?? Date.now();
    const still = reducedMotion();
    const f = traceFrame(state, now, still);
    if (state.kind === 'rest' && !layers) {
      shape.style.opacity = '';
      svg.style.transform = '';
      return;
    }
    const l = layers ?? build();
    shape.style.opacity = f.mark === 1 ? '' : String(round(f.mark));
    l.track.style.opacity = String(round(f.track * TRACK_ALPHA));
    l.halo.setAttribute('stroke', accent);
    l.halo.style.opacity = String(round(f.halo));
    svg.style.transform = [
      f.drop === 0 ? '' : `translateY(${round(f.drop * 100)}%)`,
      f.scale === 1 ? '' : `scale(${round(f.scale)})`,
    ]
      .filter(Boolean)
      .join(' ');
    // The dash along the stroke's subpaths in turn: each its share of [from, to], in its own length.
    const total = l.lengths.reduce((a, b) => a + b, 0);
    let start = 0;
    l.lengths.forEach((length, i) => {
      const part = l.dash.children[i] as SVGPathElement;
      const from = f.dash ? Math.max(0, f.dash[0] * total - start) : 0;
      const to = f.dash ? Math.min(length, f.dash[1] * total - start) : 0;
      if (to - from <= 1e-6) {
        part.style.display = 'none';
      } else {
        part.style.display = '';
        part.setAttribute('stroke-dasharray', `${round(to - from)} ${round(total * 2)}`);
        part.setAttribute('stroke-dashoffset', String(round(-from)));
      }
      start += length;
    });
    if (state.kind === 'done' && !traceMoving(state, now, still)) {
      state = { kind: 'rest' };
      paint();
      return;
    }
    if (
      traceMoving(state, now, still) &&
      !frame &&
      typeof globalThis.requestAnimationFrame === 'function'
    )
      frame = globalThis.requestAnimationFrame(() => {
        frame = 0;
        if (svg.isConnected || state.kind !== 'rest') paint();
      });
  };
  svg.$own = {
    ...svg.$own,
    trace: (value: Value<number | null | undefined>) =>
      bind(value, (p) => {
        const progress = typeof p === 'number' && Number.isFinite(p) ? clamp(p) : undefined;
        if (progress !== undefined) pulled = progress;
        if (state.kind === 'loop') return;
        if (progress !== undefined) state = { kind: 'pull', progress };
        else if (state.kind === 'pull') state = { kind: 'rest' };
        paint();
      }),
    traceLoop: (value: Value<boolean | null | undefined> = true) =>
      bind(value, (on) => {
        const now = globalThis.performance?.now() ?? Date.now();
        const looping = on !== false && on != null;
        if (looping && state.kind !== 'loop') state = { kind: 'loop', at: now, from: pulled };
        else if (!looping && state.kind === 'loop') {
          state = { kind: 'done', at: now };
          pulled = 0;
        } else return;
        paint();
      }),
    traceStroke: (d: Value<string | null | undefined>, width?: Value<number | null | undefined>) =>
      effect(() => {
        const data = $v(d);
        const w = $v(width);
        stroke = typeof data === 'string' && data ? data : undefined;
        strokeWidth = typeof w === 'number' && w > 0 ? w : undefined;
        untrack(rebuild);
      }),
    traceAccent: (value: Value<string | null | undefined>) =>
      bind(value, (c) => {
        accent = color(c ?? undefined) ?? 'currentColor';
        if (layers) layers.halo.setAttribute('stroke', accent);
      }),
  };
  return svg;
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/** How many numbers each path command takes. */
const ARITY: Record<string, number> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0,
};

/**
 * Path data cut into its subpaths, each its own path data that starts with an absolute move (a relative `m` is made absolute from the point the
 * subpath before ends at), so each can be drawn, and traced, on its own. What is not path data is one subpath, as written.
 */
export function subpaths(d: string): string[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const out: string[] = [];
  let current = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let i = 0;
  let command = '';
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const token = tokens[i] as string;
    if (/[a-zA-Z]/.test(token)) {
      command = token;
      i++;
    } else if (!command) {
      return [d];
    }
    const lower = command.toLowerCase();
    const arity = ARITY[lower];
    if (arity === undefined) return [d];
    const relative = command !== command.toUpperCase();
    if (lower === 'z') {
      current += 'Z';
      x = startX;
      y = startY;
      command = '';
      continue;
    }
    // A command's numbers, its first set and each repeated set after it (a move's repeats are lines).
    do {
      if (i + arity > tokens.length) return [d];
      const args: number[] = [];
      for (let k = 0; k < arity; k++) args.push(num());
      if (args.some((n) => !Number.isFinite(n))) return [d];
      // An arc's flags run together with what follows (`a1 1 0 011 1`) are read as one number: such data is left whole.
      if (lower === 'a' && ![args[3], args[4]].every((flag) => flag === 0 || flag === 1))
        return [d];
      if (lower === 'm') {
        const nx = relative ? x + (args[0] as number) : (args[0] as number);
        const ny = relative ? y + (args[1] as number) : (args[1] as number);
        if (current) out.push(current);
        current = `M${nx},${ny}`;
        x = startX = nx;
        y = startY = ny;
        // The pairs after a move are lines, relative as the move was.
        command = relative ? 'l' : 'L';
        break;
      }
      current += `${command}${args.join(',')}`;
      if (lower === 'h') x = relative ? x + (args[0] as number) : (args[0] as number);
      else if (lower === 'v') y = relative ? y + (args[0] as number) : (args[0] as number);
      else {
        const ex = args[arity - 2] as number;
        const ey = args[arity - 1] as number;
        x = relative ? x + ex : ex;
        y = relative ? y + ey : ey;
      }
    } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i] as string));
  }
  if (current) out.push(current);
  return out.length > 0 ? out : [d];
}

/**
 * A 24-unit glyph as nodes, `size` pixels square, filled with the foreground and hidden from assistive technology: what a node draws for an
 * icon of its own (a tab's, a grip's). Built with the DOM, never as markup, so a page under Trusted Types (`require-trusted-types-for 'script'`)
 * draws it too.
 */
export function pathSvg(d: string, size: number): SVGSVGElement {
  const svg = doc().createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const shape = doc().createElementNS(SVG_NS, 'path');
  shape.setAttribute('d', d);
  svg.appendChild(shape);
  return svg;
}
