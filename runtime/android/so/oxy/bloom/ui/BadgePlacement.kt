package so.oxy.bloom.ui

/*
 * Where a destination's mark (a tab's badge, `.glyphBadge`) sits on its glyph, in dp. No Compose, so a JVM program holds it to the DOM's
 * (`nodes.css`' `.bl-glyph-badge`) and SwiftUI's (`GlyphBadgePlacement`) numbers: scripts/badge-placement-conformance.sh.
 *
 * One rule on every host: the mark's leading round is centred on the glyph's top end, [BADGE_ANCHOR] of the glyph in from its corner (0.86 of
 * the glyph's half out from its centre), and a tab's number grows toward the end. A standalone glyph keeps that end fixed to clear its label. The mark hangs past the
 * glyph's box, so nothing between the glyph and the item it marks may clip: the item's own room (a tab's, a row's) holds it.
 */

/** A dot's side. */
const val BADGE_DOT = 6.5f

/** A number's pill: its height, and the room each side of its digits (a single digit's pill is round). */
const val BADGE_PILL = 16f
const val BADGE_PAD = 4f

/** The anchor's inset from the glyph's top end corner, as a share of the glyph's side. */
const val BADGE_ANCHOR = 0.07f

/** A mark's box: from the glyph's top left (its top start in a left-to-right layout), its width and height. */
class BadgeFrame(val left: Float, val top: Float, val width: Float, val height: Float) {
  val right: Float get() = left + width
  val bottom: Float get() = top + height

  /** A row has its label beside the glyph. Keep the outer edge of the single digit even when the count grows. */
  fun besideLabel(): BadgeFrame = BadgeFrame(left + height - width, top, width, height)
}

/** What a count's pill says: its number, `99+` past 99; none for a dot. */
fun badgeLabel(count: Long): String? = when {
  count <= 0 -> null
  count > 99 -> "99+"
  else -> count.toString()
}

/** The mark on a [glyph] dp square: a dot when [textWidth] is none, else a pill as wide as its digits ([textWidth], measured) ask. */
fun badgeFrame(glyph: Float, textWidth: Float?): BadgeFrame {
  val height = if (textWidth == null) BADGE_DOT else BADGE_PILL
  val width = if (textWidth == null) BADGE_DOT else maxOf(BADGE_PILL, textWidth + 2 * BADGE_PAD)
  val inset = glyph * BADGE_ANCHOR
  return BadgeFrame(glyph - inset - height / 2, inset - height / 2, width, height)
}
