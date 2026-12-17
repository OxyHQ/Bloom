// Where a destination's mark sits on its glyph on Android (BadgePlacement.kt), the numbers the DOM (`nodes.css`' `.bl-glyph-badge`) and
// SwiftUI (`GlyphBadgePlacement`, TabBarTests.swift) hold too: a dot, then a pill of 1, 2 and 3+ characters, and each inside a tab's own room.
// Run by scripts/badge-placement-conformance.sh.
import so.oxy.bloom.ui.badgeFrame
import so.oxy.bloom.ui.badgeLabel

fun check(name: String, actual: Float, expected: Float) {
  if (kotlin.math.abs(actual - expected) > 0.001f) error("$name: $actual, expected $expected")
  println("ok $name")
}

fun check(name: String, actual: String?, expected: String?) {
  if (actual != expected) error("$name: $actual, expected $expected")
  println("ok $name")
}

fun check(name: String, actual: Boolean) {
  if (!actual) error(name)
  println("ok $name")
}

fun main() {
  // What a count says.
  check("no count: a dot", badgeLabel(0), null)
  check("1 character", badgeLabel(7), "7")
  check("2 characters", badgeLabel(42), "42")
  check("3 characters", badgeLabel(100), "99+")
  check("past 99", badgeLabel(12345), "99+")
  // The glass tab's 21 glyph: the anchor 1.47 in from its top end corner.
  val dot = badgeFrame(21f, null)
  check("dot: centred on the anchor (x)", dot.left + dot.width / 2, 21f - 1.47f)
  check("dot: centred on the anchor (y)", dot.top + dot.height / 2, 1.47f)
  check("dot: 6.5 across", dot.width, 6.5f)
  // A pill's leading round on the anchor; it grows toward the end. Digits 6, 12 and 17 wide (10/700).
  val one = badgeFrame(21f, 6f)
  check("1 character: a round pill", one.width, 16f)
  check("1 character: its leading round on the anchor", one.left + 8f, 21f - 1.47f)
  check("1 character: its middle on the anchor's line", one.top + 8f, 1.47f)
  val two = badgeFrame(21f, 12f)
  check("2 characters: digits and 4 each side", two.width, 20f)
  check("2 characters: the same start", two.left, one.left)
  val three = badgeFrame(21f, 17f)
  check("3+ characters: digits and 4 each side", three.width, 25f)
  check("3+ characters: the same start", three.left, one.left)
  check("3+ characters: grows toward the end", three.right, one.left + 25f)
  // A row has an 8dp gap and a 1.5dp ring. Even 99+ must clear its label without moving the icon.
  for (digits in listOf(null, 6f, 13f, 20f)) {
    val row = badgeFrame(22f, digits).besideLabel()
    check("row $digits: leaves room for the label", row.right + 1.5f <= 22f + 8f)
    if (digits != null) check("row $digits: a fixed end", row.right, 22f - 1.54f + 8f)
  }
  // The glass tab (ChromeMetrics): 62 high, its 21 glyph over the 2 gap and the 13 label, centred; the 4-tab bar beside the FAB on a 360 dp
  // phone is 264 wide, so a tab is 64. Open and folded (44 high, the label gone), every mark stays inside the tab: nothing needs to clip it.
  for ((name, tabHeight, column) in listOf(Triple("open", 62f, 36f), Triple("folded", 44f, 21f))) {
    val glyphTop = (tabHeight - column) / 2
    val glyphLeft = (64f - 21f) / 2
    for ((chars, frame) in listOf("dot" to dot, "1" to one, "2" to two, "3+" to three)) {
      check("$name, $chars: inside the tab's top", glyphTop + frame.top >= 0f)
      check("$name, $chars: inside the tab's end", glyphLeft + frame.right <= 64f)
    }
  }
}
