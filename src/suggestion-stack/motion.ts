/** The opening distance comes from the first card's actual change in height. */
export function stackMotion(
  coverTop: number,
  clearance: number,
  firstHeight: number,
  cover: number,
) {
  const stop = Math.max(1, coverTop - clearance);
  const unfold = Math.min(stop, Math.max(64, Math.min(224, (firstHeight - cover) * 0.85)));
  return { unfold, stop };
}

export function unfoldAt(y: number, unfold: number, reduced: boolean) {
  'worklet';
  const t = Math.max(0, Math.min(1, y / unfold));
  return reduced ? (t >= 0.5 ? 1 : 0) : t;
}

/** Only two edges are visible at rest. Every successive card fans out in the same gesture. */
export function restingTop(index: number, plateOffset: number) {
  'worklet';
  return Math.min(index, 2) * plateOffset;
}

/** Crossfade the two layers together. At no point is the card blank. */
export function detailAt(progress: number) {
  'worklet';
  const t = Math.max(0, Math.min(1, (progress - 0.22) / 0.26));
  return t * t * (3 - 2 * t);
}

/** The preceding surface is translucent. Only show the portion below its bottom edge. */
export function coveredTop(
  index: number,
  progress: number,
  cover: number,
  gap: number,
  edge: number,
) {
  'worklet';
  if (index === 0) return 0;
  const exposed = restingTop(index, edge) - restingTop(index - 1, edge);
  return Math.max(0, (1 - progress) * (cover - exposed) - progress * gap);
}

/** Wheel notches are too short to cross the browser's snap midpoint on their own. */
export function wheelTarget(at: number, delta: number, stop: number) {
  if (stop <= 0 || delta === 0) return null;
  if (delta > 0) return at < stop - 1 ? stop : null;
  return at > 0.5 && at <= stop + 1 ? 0 : null;
}

export function deckPhase(scroll: number, stop: number, progress: number) {
  'worklet';
  if (scroll <= Math.min(1, stop / 2)) return 0;
  if (scroll >= stop - 1) return 3;
  return progress >= 0.92 ? 2 : 1;
}
