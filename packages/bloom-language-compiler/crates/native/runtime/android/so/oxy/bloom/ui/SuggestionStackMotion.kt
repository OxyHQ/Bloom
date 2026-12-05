package so.oxy.bloom.ui

/*
 * The deck's motion numbers, Bloom's `src/suggestion-stack/motion.ts` (no Compose, so a JVM program holds them to the
 * TypeScript's values: scripts/suggestion-stack-conformance.sh). Lengths are dp.
 */

/** How far the page scrolls before the first card has opened (`unfold`) and where the opening stops (`stop`). */
class StackMotion(val unfold: Float, val stop: Float)

/** The opening distance comes from the first card's actual change in height. */
fun stackMotion(coverTop: Float, clearance: Float, firstHeight: Float, cover: Float): StackMotion {
  val stop = maxOf(1f, coverTop - clearance)
  val unfold = minOf(stop, maxOf(64f, minOf(224f, (firstHeight - cover) * 0.85f)))
  return StackMotion(unfold, stop)
}

/** How open the deck is at scroll `y`: 0 to 1, or a step at the half when motion is reduced. */
fun unfoldAt(y: Float, unfold: Float, reduced: Boolean): Float {
  val t = maxOf(0f, minOf(1f, y / unfold))
  return if (reduced) (if (t >= 0.5f) 1f else 0f) else t
}

/** Only two edges are visible at rest: every card from the third on sits with the second. */
fun restingTop(index: Int, plateOffset: Float): Float = minOf(index, 2) * plateOffset

/** The deck's phase from the scroll: 0 at rest, 3 where the opening stops, 2 once the cards are open, 1 between. */
fun deckPhase(scroll: Float, stop: Float, progress: Float): Int = when {
  scroll <= 1f -> 0
  scroll >= stop - 1f -> 3
  progress >= 0.92f -> 2
  else -> 1
}

/**
 * Preserve the resting composition, then centre the collapsed deck between the header and the moving footer
 * (`keyboardDeckOffset`): `keyboardHeight` is what the keyboard covers, `keyboardProgress` how far it has risen, `unfolded`
 * how open the deck is (an open deck stays where it is).
 */
fun keyboardDeckOffset(
  top: Float,
  viewport: Float,
  header: Float,
  footer: Float,
  deck: Float,
  restingInset: Float,
  keyboardHeight: Float,
  keyboardProgress: Float,
  unfolded: Float,
): Float {
  if (viewport <= 0f || keyboardProgress <= 0f || unfolded >= 1f) return 0f
  val closedCenter = (header + viewport - restingInset - footer - deck) / 2f
  val occluded = maxOf(0f, keyboardHeight - restingInset * keyboardProgress)
  val centered = top + (closedCenter - top) * keyboardProgress - occluded / 2f
  return (maxOf(header, minOf(top, centered)) - top) * (1f - unfolded)
}
