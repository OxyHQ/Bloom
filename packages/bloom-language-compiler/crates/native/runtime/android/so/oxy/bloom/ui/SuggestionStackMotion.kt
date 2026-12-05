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

/** Smoothstep: 0 at or below 0, 1 at or above 1, with no jump in the slope at either end. */
fun smoothstep(x: Float): Float {
  val c = maxOf(0f, minOf(1f, x))
  return c * c * (3f - 2f * c)
}

/**
 * How much of a card is its open detail at `unfold` progress `t` (0 folded, 1 open); its cover is `1 - detailAt(t)`.
 * One ramp drives both layers, so the two alphas always add up to one: a card never loses its text half way, and the
 * crossfade is short (a quarter of the opening), so the two layers overlap for only a few frames.
 */
fun detailAt(t: Float): Float = smoothstep((t - 0.22f) / 0.26f)

/**
 * How much of the top of card `index` the card in front of it still covers at progress `t` (dp): the front card's lower edge
 * sits `cover * (1 - t) + height * t` below its top, this card's top `(height + gap) * t + (1 - t) * (resting edge of this card - the front's)`
 * below that, so the front card's own height cancels. What a card holds is not drawn above that line (it would show through the
 * front card's translucent fill), and from the point where the gap has opened there is nothing left to hide. The first card has
 * nothing in front of it.
 */
fun coveredTop(index: Int, t: Float, cover: Float, gap: Float, plateOffset: Float): Float {
  if (index == 0) return 0f
  val shelter = restingTop(index, plateOffset) - restingTop(index - 1, plateOffset)
  return maxOf(0f, (1f - t) * (cover - shelter) - t * gap)
}

/**
 * Where the opening comes to rest (0, folded, or `stop`, open) when a gesture ends at `at` with `velocity` (dp/s, positive
 * opens): a flick above [FLICK] decides the end it points to, a slower release goes where it is heading (`at` plus 150 ms of
 * its velocity) and rests on the nearer end.
 */
fun snapTarget(at: Float, velocity: Float, stop: Float): Float = when {
  stop <= 0f -> 0f
  velocity > FLICK -> stop
  velocity < -FLICK -> 0f
  (at + velocity * 0.15f) * 2f >= stop -> stop
  else -> 0f
}

/** The speed (dp/s) from which a release is a flick that picks its end whatever the position. */
const val FLICK = 120f

/**
 * Whether the page's own fling runs: only inside the open deck (at or past `stop`), and only if its decay lands there too
 * (`landing`, where the page would stop). Anything else belongs to the opening, which always ends on 0 or `stop`.
 */
fun flingIsFree(at: Float, landing: Float, stop: Float): Boolean = at >= stop && landing >= stop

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
