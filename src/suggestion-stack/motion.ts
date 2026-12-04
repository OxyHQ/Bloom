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

/** Preserve the resting composition, then center the collapsed deck between the
 * header and the moving footer. Its scroll destination stays in document space. */
export function keyboardDeckOffset(
  top: number,
  viewport: number,
  header: number,
  footer: number,
  deck: number,
  restingInset: number,
  keyboardHeight: number,
  keyboardProgress: number,
  unfolded: number,
) {
  'worklet';
  if (viewport <= 0 || keyboardProgress <= 0 || unfolded >= 1) return 0;
  const closedCenter = (header + viewport - restingInset - footer - deck) / 2;
  const occluded = Math.max(0, keyboardHeight - restingInset * keyboardProgress);
  const centered = top + (closedCenter - top) * keyboardProgress - occluded / 2;
  return (Math.max(header, Math.min(top, centered)) - top) * (1 - unfolded);
}
