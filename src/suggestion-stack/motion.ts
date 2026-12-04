/** Scroll distance for the cards to unfold before the screen starts moving up. */
export function stackMotion(
  viewport: number,
  coverTop: number,
  clearance: number,
  reduced = false,
) {
  const unfold = Math.max(48, Math.min(112, viewport * 0.14));
  const drop = Math.min(70, unfold * 0.65);
  const offset = reduced ? 0 : unfold + drop;
  return { unfold, offset, stop: Math.max(unfold, coverTop + offset - clearance) };
}

export function unfoldAt(y: number, unfold: number, reduced: boolean) {
  'worklet';
  const t = Math.max(0, Math.min(1, y / unfold));
  return reduced ? (t >= 0.5 ? 1 : 0) : t;
}
