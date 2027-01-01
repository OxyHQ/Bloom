// Distance is measured along the whole drawing, including disconnected strokes.
// This scalar model runs on the UI thread and is also used by the geometry tests.
export const TRACE_LEG_MS = 1000;
export const TRACE_DRAW_MS = 450;
export const TRACE_FINISH_MS = TRACE_DRAW_MS + 900 + 400;
const INK = 0.28;
const DASH = 0.16;

function clamp(value: number) {
  'worklet';
  return Math.max(0, Math.min(1, value));
}

export function traceFrame(pull: number, travel: number, finishMs: number, still: boolean) {
  'worklet';
  const settled = { scale: 1, mark: 1, track: 0, halo: 0, start: 0, end: 0 };
  if (finishMs >= 0 && finishMs < TRACE_FINISH_MS) {
    const elapsed = finishMs - TRACE_DRAW_MS;
    const halo = 1 - clamp((elapsed - 900) / 400);
    if (still) return { ...settled, halo };
    if (elapsed < 0) {
      return { ...settled, mark: 0, track: INK, end: 1 - (1 - finishMs / TRACE_DRAW_MS) ** 3 };
    }
    const pop = clamp(elapsed / 120);
    const settle = clamp((elapsed - 120) / 300);
    return {
      ...settled,
      mark: pop,
      track: INK * (1 - pop),
      halo,
      scale: 1 + 0.08 * pop * (1 - settle),
      end: pop < 1 ? 1 : 0,
    };
  }

  const loop = travel >= 0;
  const progress = clamp(pull);
  if (!loop && progress === 0) return settled;
  const fade = loop ? 1 : clamp(progress / 0.2);
  if (still) return { ...settled, mark: 1 - (1 - INK) * fade };
  const run = loop ? clamp(travel) : clamp((progress - 0.2) / 0.8);
  const end = run * (1 + DASH);
  return {
    mark: 1 - fade,
    track: INK * fade,
    halo: 0,
    scale: 1 + 0.25 * progress,
    start: clamp(end - DASH),
    end: clamp(end),
  };
}

/** Map the visible interval onto a single pen stroke without joining pen lifts. */
export function traceSegment(start: number, end: number, offset: number, length: number) {
  'worklet';
  const from = Math.max(0, start - offset);
  const to = Math.min(length, end - offset);
  return {
    strokeOpacity: to > from ? 1 : 0,
    strokeDashoffset: -from,
    strokeDasharray: [Math.max(0, to - from), 2 * length],
  };
}
