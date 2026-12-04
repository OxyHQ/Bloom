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
